export const won = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('ko-KR'));
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** '2026-12-18' → '12.18 (금)' */
export const day = (iso: string) => { const d = new Date(iso + 'T00:00:00'); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')} (${DOW[d.getDay()]})`; };
export const ym = (iso: string) => iso.slice(0, 7);
export const today = () => new Date().toISOString().slice(0, 10);
