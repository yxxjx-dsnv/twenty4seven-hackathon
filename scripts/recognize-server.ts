// 현장 노트북용 인식 서버. Supabase edge function `recognize`와 같은 요청·응답 형식.
// 사내 LLM(192.168.x)은 사내 Wi-Fi에서만 닿아서 클라우드 함수가 부를 수 없다. 이 서버를 노트북에서 띄우고
// 프런트의 VITE_RECOGNIZE_URL을 http://localhost:8787/recognize 로 바꾸면 된다.
//   LLM_KEY=... pnpm recognize:local   (기본 RECEIPT_AI=local,claude)
import Anthropic from '@anthropic-ai/sdk';
import http from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callerFromEnv, extractReceipts, imageSize, type ImageInput } from '../packages/core/src/index.ts';

// 기본 순서: 사내 LLM 먼저, 실패하면 Claude (LLM_KEY가 없으면 바로 Claude).
const caller = callerFromEnv({ RECEIPT_AI: 'local,claude', ...process.env }, () => new Anthropic({ baseURL: 'https://api.anthropic.com' }) as never);
const PORT = Number(process.env.PORT ?? 8787);

// 카드번호 위치: macOS Vision으로 노트북 안에서 찾는다 (과제안내: 카드번호는 결과 화면에 표시하지 않음). 화면이 그 칸을 검게 칠한다.
const MASK = path.resolve(import.meta.dirname, '../.cache/cardmask');
if (process.platform === 'darwin' && !fs.existsSync(MASK)) {
  try { fs.mkdirSync(path.dirname(MASK), { recursive: true }); execFileSync('swiftc', ['-O', path.resolve(import.meta.dirname, 'cardmask.swift'), '-o', MASK], { stdio: 'ignore' }); }
  catch { console.warn('cardmask 컴파일 실패: 카드번호 가리기 없이 동작합니다'); }
}
function cardBoxes(b64: string, mediaType: string): Promise<number[][]> {
  if (!fs.existsSync(MASK)) return Promise.resolve([]);
  const file = path.join(os.tmpdir(), `t47-${process.pid}-${Date.now()}.${mediaType.split('/')[1]}`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return new Promise((ok) => execFile(MASK, [file], { timeout: 20_000 }, (err, out) => {
    fs.rm(file, () => {});
    try { ok(err ? [] : JSON.parse(out)); } catch { ok([]); }
  }));
}
const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

http
  .createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(200, {});
    if (req.method !== 'POST' || !req.url?.startsWith('/recognize')) return send(404, { error: 'POST /recognize' });
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const b64 = String(body.image_base64 ?? '').replace(/^data:[^,]+,/, '');
      if (!b64 || !TYPES.has(body.media_type)) return send(400, { error: 'image_base64와 media_type(png·jpeg·gif·webp)이 필요합니다' });
      const size = body.width && body.height ? { width: body.width, height: body.height } : imageSize(Buffer.from(b64.slice(0, 200_000), 'base64'));
      const img: ImageInput = { mediaType: body.media_type, base64: b64, width: size?.width, height: size?.height };
      const t = Date.now();
      const [{ receipts, provider }, cards] = await Promise.all([extractReceipts(img, caller), cardBoxes(b64, body.media_type)]);
      console.log(`${new Date().toISOString()} 영수증 ${receipts.length}장 ${provider} ${Date.now() - t}ms`);
      send(200, { receipts, provider, width: img.width, height: img.height, cardBoxes: cards });
    } catch (e) {
      console.error(e);
      send(502, { error: `인식 실패: ${(e as Error).message}` });
    }
  })
  .listen(PORT, () => console.log(`recognize 서버 http://localhost:${PORT}/recognize (${caller.name})`));
