// 카메라 화면 가운데에 놓인 영수증 찾기 (흰 종이가 배경보다 밝다는 것만 이용)
// ponytail: 밝기 덩어리 추정이라 흰 책상이나 화면 속 영수증에는 약하다. 필요하면 OpenCV.js 윤곽 검출로 바꾼다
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
  // 너무 작거나 화면 전체(밝은 배경)면 영수증이 아니다. 종이는 테두리 상자를 꽤 채운다
  if (bw * bh < w * h * 0.04 || bw * bh > w * h * 0.85 || n < bw * bh * 0.45) return null;
  return { x: x0, y: y0, w: bw, h: bh };
}
