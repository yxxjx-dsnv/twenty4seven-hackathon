// 홈·촬영 화면에서 고른 사진들을 등록 화면으로 넘긴다.
// 여러 장이면 (출장처럼 영수증이 많을 때) 뒤에서 미리 읽어 두고, 사람은 한 장씩 확인만 한다.
import { recognize, type RecognizeResult } from './recognize';

export type Queued = { file: File; res: Promise<RecognizeResult> };

// 노트북 인식 서버는 한 번에 한 장, 클라우드는 세 장까지 동시에 읽는다
const LIMIT = import.meta.env.VITE_RECOGNIZE_URL ? 1 : 3;
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  while (running >= LIMIT) await new Promise<void>((r) => waiting.push(r));
  running++;
  try { return await job(); } finally { running--; waiting.shift()?.(); }
}

let queue: Queued[] = [];
let total = 0;
export function handFiles(files: File[]) {
  if (!queue.length) total = 0;
  for (const file of files) {
    const res = slot(() => recognize(file));
    res.catch(() => {}); // 실패는 그 장을 열 때 보여 준다
    queue.push({ file, res });
  }
  total += files.length;
}
export const handFile = (f: File) => handFiles([f]);
export const takeHandFile = () => queue.shift() ?? null;
export const hasHandFile = () => queue.length > 0;
export const clearHand = () => { queue = []; total = 0; };
/** 여러 장 촬영 중 뺀 사진 (다시 찍으려고) */
export const dropHand = (f: File) => { const n = queue.length; queue = queue.filter((q) => q.file !== f); total -= n - queue.length; };
/** 여러 장 묶음에서 지금 위치 (남은 장수, 전체 장수) */
export const queueLeft = () => queue.length;
export const queueTotal = () => total;
