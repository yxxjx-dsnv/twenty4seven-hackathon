// 카메라 화면 가운데에 놓인 영수증 찾기 (흰 종이가 배경보다 밝다는 것만 이용)
// ponytail: 밝기 덩어리 추정, 배경도 희면 글자 묶음으로 좁힌다. 더 정확해야 하면 OpenCV.js 윤곽 검출로 바꾼다
export interface Box { x: number; y: number; w: number; h: number }

/** 회색조 픽셀(0..255, 가로 w × 세로 h)에서 가운데와 이어진 밝은 덩어리의 테두리. 없으면 null */
export function findReceipt(g: Uint8Array, w: number, h: number): Box | null {
  // Otsu 임계값: 종이와 배경을 가르는 밝기
  const hist = new Array(256).fill(0);
  for (const v of g) hist[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sb = 0, wb = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) {
    wb += hist[i]; if (!wb) continue;
    const wf = g.length - wb; if (!wf) break;
    sb += i * hist[i];
    const d = wb * wf * (sb / wb - (sum - sb) / wf) ** 2;
    if (d > best) { best = d; th = i; }
  }
  const bright = (i: number) => g[i] > th;
  // 가운데에서 가장 가까운 밝은 점부터 (영수증 글자 위에 가운데가 걸릴 수 있다)
  const cx = w >> 1, cy = h >> 1;
  let seed = -1;
  for (let r = 0; r < Math.min(w, h) / 6 && seed < 0; r++)
    for (let dy = -r; dy <= r && seed < 0; dy++) for (let dx = -r; dx <= r; dx++) {
      const i = (cy + dy) * w + cx + dx;
      if (bright(i)) { seed = i; break; }
    }
  if (seed < 0) return null;
  // 4방향 채우기. 글자 사이 틈은 이웃 2칸까지 건너 이어 붙인다
  const seen = new Uint8Array(g.length), stack = [seed];
  seen[seed] = 1;
  let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
  while (stack.length) {
    const i = stack.pop()!, x = i % w, y = (i / w) | 0;
    n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!seen[j] && bright(j)) { seen[j] = 1; stack.push(j); }
    }
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const blob = { x: x0, y: y0, w: bw, h: bh };
  // 밝은 덩어리가 화면 가장자리에 닿으면 종이 경계를 못 믿는다(흰 책상, 모니터 속 영수증): 글자가 몰린 곳으로 좁힌다
  const edges = +(x0 === 0) + +(y0 === 0) + +(x1 === w - 1) + +(y1 === h - 1);
  if (edges >= 1 || bw * bh > w * h * 0.85) return inkBox(g, w, h, blob, seen);
  // 너무 작으면 영수증이 아니다. 종이는 테두리 상자를 꽤 채운다
  if (bw * bh < w * h * 0.04 || n < bw * bh * 0.45) return null;
  return blob;
}

/** 밝은 덩어리 안에서 가운데와 이어진 글자 묶음(바탕보다 확실히 어두운 점)의 테두리 */
function inkBox(g: Uint8Array, w: number, h: number, b: Box, inBlob: Uint8Array): Box | null {
  let s = 0, c = 0;
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (inBlob[y * w + x]) { s += g[y * w + x]; c++; }
  const cap = s / c + 10; // 반사광처럼 바탕보다 밝은 점은 바탕 밝기로 본다
  // 글자 = 좌우 3칸 안의 가장 밝은 점보다 확실히 어두운 점. 렌즈 가장자리 어두워짐은 완만해서 안 걸리고, 종이 테두리 근처는 뺀다
  const dark = (x: number, y: number) => {
    let m = 0;
    for (let k = x - 3; k <= x + 3; k++) {
      if (k < 0 || k >= w || !inBlob[y * w + k]) return false;
      m = Math.max(m, Math.min(cap, g[y * w + k]));
    }
    return m - g[y * w + x] > 22;
  };
  // 가운데에서 위아래(빈 줄 8%까지), 좌우(빈 칸 5%까지)로 넓힌다
  const grow = (from: number, lo: number, hi: number, has: (k: number) => boolean, gap: number) => {
    let a = from, z = from;
    for (let k = from - 1, e = 0; k >= lo && e <= gap; k--) has(k) ? ((a = k), (e = 0)) : e++;
    for (let k = from + 1, e = 0; k <= hi && e <= gap; k++) has(k) ? ((z = k), (e = 0)) : e++;
    return [a, z];
  };
  const X0 = b.x + 1, X1 = b.x + b.w - 2;
  // 글자 줄은 어두운 점이 여럿 모여 있다. 모니터 무늬 같은 잡티 몇 점은 줄로 치지 않는다
  const row = (y: number) => { let k = 0; for (let x = X0; x <= X1; x++) if (dark(x, y)) k++; return k >= Math.max(3, Math.round((X1 - X0) * 0.025)); };
  const [ty, by] = grow(Math.min(Math.max(h >> 1, b.y), b.y + b.h - 1), b.y + 1, b.y + b.h - 2, row, Math.ceil(h * 0.08));
  const col = (x: number) => { let k = 0; for (let y = ty; y <= by; y++) if (dark(x, y)) k++; return k >= Math.max(2, (by - ty) * 0.03); };
  const [lx, rx] = grow(Math.min(Math.max(w >> 1, X0), X1), X0, X1, col, Math.ceil(w * 0.05));
  if (rx - lx < w * 0.1 || by - ty < h * 0.15) return null;
  const px = Math.round(w * 0.03); // 글자 바깥 여백만큼 띄운다
  const x = Math.max(0, lx - px), y = Math.max(0, ty - px);
  return { x, y, w: Math.min(w - 1, rx + px) - x + 1, h: Math.min(h - 1, by + px) - y + 1 };
}
