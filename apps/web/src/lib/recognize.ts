import { supabase, SUPABASE_URL } from './supabase';

export interface RecognizedReceipt {
  bbox?: [number, number, number, number];
  payDate: string | null; payTime: string | null;
  merchantName: string | null; merchantNameKo: string | null; merchantAddress: string | null; city: string | null;
  country: string | null; currency: string | null;
  bizNo: string | null; bizNoPrinted: boolean;
  total: number | null; foreignTotal: number | null;
  taxableSupply: number | null; vat: number | null; vatStatus: 'printed' | 'not_shown' | 'unreadable';
  exempt: number | null; other: number | null; otherNote: string | null;
  approvalNo: string | null; receiptType: string | null; cancelled: boolean;
  items: { name: string; nameKo?: string; amount?: number }[];
  readNotes: string[]; checks: string[]; provider: string;
}
export interface RecognizeResult { provider: string; width: number; height: number; receipts: RecognizedReceipt[]; cardBoxes?: number[][] } // cardBoxes: 노트북 서버가 찾은 카드번호 칸

const FALLBACK = `${SUPABASE_URL}/functions/v1/recognize`;
const PRIMARY = import.meta.env.VITE_RECOGNIZE_URL || FALLBACK;

/** 답한 AI를 사람이 읽는 이름으로. 'local:qwen3.5:27b' -> '사내 LLM qwen3.5:27b', 'claude:claude-opus-5-5' -> 'Claude Opus 5.5' */
export function aiLabel(provider?: string | null) {
  if (!provider) return '';
  const [kind, model = ''] = provider.split(/:(.*)/);
  if (kind === 'local') return `사내 LLM ${model}`;
  if (kind === 'claude') return model.replace(/^claude-/, 'Claude ').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/ (\w)/g, (m) => m.toUpperCase());
  return provider;
}
/** 읽기 시작할 때 먼저 부르는 AI (노트북 서버가 있으면 사내 LLM) */
// VITE_LOCAL_ONLY=1: 노트북 서버가 실패해도 Claude(Supabase)로 넘기지 않는다
const LOCAL_ONLY = PRIMARY !== FALLBACK && !!import.meta.env.VITE_LOCAL_ONLY;
export const firstAi = PRIMARY === FALLBACK ? 'Claude' : LOCAL_ONLY ? '사내 LLM' : '사내 LLM (안 되면 Claude)';

/** 긴 변을 maxSide로 줄인 JPEG */
export async function shrink(file: Blob, maxSide = 2200): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * s), height = Math.round(bmp.height * s);
  const c = new OffscreenCanvas(width, height);
  c.getContext('2d')!.drawImage(bmp, 0, 0, width, height);
  return { blob: await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 }), width, height };
}

const toBase64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });

async function call(url: string, body: string, token: string) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `인식 실패 (${res.status})`);
  return json as RecognizeResult;
}

/** 카드번호 칸을 검게 칠한 JPEG. 노트북 서버가 칸을 찾았을 때만 바꾼다 (좌표는 shrink한 사진 기준) */
export async function blackout(blob: Blob, boxes?: number[][]): Promise<Blob> {
  if (!boxes?.length) return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0); g.fillStyle = '#000';
  for (const [x, y, w, h] of boxes) g.fillRect(x, y, w, h);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('사진을 만들지 못했습니다'))), 'image/jpeg', 0.85));
}

/** 사진 한 장 인식. 사내 LLM 서버(VITE_RECOGNIZE_URL)가 안 되면 Supabase(Claude)로 넘어간다 */
export async function recognize(file: Blob, maxSide = 2200): Promise<RecognizeResult> {
  const { blob, width, height } = await shrink(file, maxSide);
  const body = JSON.stringify({ image_base64: await toBase64(blob), media_type: 'image/jpeg', width, height });
  const token = (await supabase.auth.getSession()).data.session?.access_token ?? '';
  try { return await call(PRIMARY, body, token); }
  catch (e) { if (PRIMARY === FALLBACK || LOCAL_ONLY) throw e; return call(FALLBACK, body, token); }
}
