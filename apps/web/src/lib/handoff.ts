// 홈에서 고른 사진을 등록 화면으로 넘긴다 (화면 이동 사이 한 번만 쓰임)
let pending: File | null = null;
export const handFile = (f: File) => { pending = f; };
export const takeHandFile = () => { const f = pending; pending = null; return f; };
export const hasHandFile = () => pending !== null;
