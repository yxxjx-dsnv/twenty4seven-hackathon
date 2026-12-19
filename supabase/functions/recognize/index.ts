// POST /functions/v1/recognize — 이미지 1장 → 영수증 판독 결과 (모바일 단건 촬영, 웹 검증의 쪽 이미지 공용)
// core/ 는 packages/core/src 심볼릭 링크다. AI 호출은 core/ai.ts 한곳에 있다.
// 순서는 secret RECEIPT_AI (기본 claude,openai): 앞 AI가 실패하면 다음 AI로 넘어간다. 사내 LLM은 클라우드에서 닿지 않는다.
import Anthropic from 'npm:@anthropic-ai/sdk@1.23.0';
import { callerFromEnv, type Caller } from './core/ai.ts';
import { extractReceipts, imageSize, type ImageInput } from './core/extract.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_B64 = 7_000_000; // Claude 이미지 한도 5MB

let caller: Caller | null = null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST만 지원합니다' }, 405);
  let body: { image_base64?: string; media_type?: string; width?: number; height?: number };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON 본문이 필요합니다' }, 400);
  }
  const b64 = body.image_base64?.replace(/^data:[^,]+,/, '');
  if (!b64 || !body.media_type || !TYPES.has(body.media_type)) return json({ error: 'image_base64와 media_type(png·jpeg·gif·webp)이 필요합니다' }, 400);
  if (b64.length > MAX_B64) return json({ error: '이미지가 너무 큽니다 (5MB 이하로 줄여 주세요)' }, 413);
  let { width, height } = body;
  if (!width || !height) {
    const head = Uint8Array.from(atob(b64.slice(0, 200_000)), (c) => c.charCodeAt(0)); // 헤더(최대 150KB)만 디코드
    const size = imageSize(head);
    width = size?.width;
    height = size?.height;
  }
  try {
    caller ??= callerFromEnv({ RECEIPT_AI: 'claude,openai', ...Deno.env.toObject() }, () => new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') }) as never);
    const img: ImageInput = { mediaType: body.media_type as ImageInput['mediaType'], base64: b64, width, height };
    const { receipts, provider } = await extractReceipts(img, caller);
    return json({ receipts, provider, width, height });
  } catch (e) {
    console.error(e);
    return json({ error: `인식 실패: ${(e as Error).message}` }, 502);
  }
});
