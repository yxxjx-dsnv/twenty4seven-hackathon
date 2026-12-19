export async function sha256Hex(file: Blob) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 9x8 흑백 dHash. 다시 찍은 같은 영수증도 가깝게 나온다 */
export async function dHash(file: Blob) {
  const c = new OffscreenCanvas(9, 8), g = c.getContext('2d')!;
  g.drawImage(await createImageBitmap(file), 0, 0, 9, 8);
  const d = g.getImageData(0, 0, 9, 8).data, lum = (i: number) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += lum((y * 9 + x) * 4) > lum((y * 9 + x + 1) * 4) ? '1' : '0';
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}
