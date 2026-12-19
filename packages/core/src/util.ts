// 금액·날짜·사업자번호·상호 비교 유틸. 외부 의존성 없음 (브라우저·Node·Deno 공용).

/** 사업자등록번호 10자리 검증번호 확인. 형식만 다른 값(하이픈·공백)은 정규화한다. */
export function normalizeBizNo(v: unknown): string | null {
  if (v == null) return null;
  const d = String(v).replace(/\D/g, '');
  return d.length === 10 ? d : null;
}

export function isValidBizNo(v: unknown): boolean {
  const d = normalizeBizNo(v);
  if (!d) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i];
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}

export function formatBizNo(v: unknown): string | null {
  const d = normalizeBizNo(v);
  return d ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : null;
}

/** 숫자·"7,464"·"7464원" → 정수 원. 읽을 수 없으면 null (0으로 채우지 않는다). */
export function toWon(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const s = String(v).replace(/[,\s원₩]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s));
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** 엑셀 일련번호·"2026-10-12"·"2026.10.12"·"20261012" → "YYYY-MM-DD". 형식만 다른 값은 같은 값이 된다. */
export function toIsoDate(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    return new Date(EXCEL_EPOCH + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/(20\d{2})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
  if (!m) m = s.match(/^(20\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
}

/** 사번은 숫자·문자 어느 쪽으로 저장돼도 같은 문자열로 비교한다. */
export function normalizeEmpNo(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = typeof v === 'number' ? String(Math.trunc(v)) : String(v).trim();
  return s.replace(/\.0+$/, '');
}

/** 상호 비교용 정규화: 법인 표기·공백·기호 제거, 영문 소문자. */
export function normalizeMerchant(v: unknown): string {
  return String(v ?? '')
    .toLowerCase()
    .replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|\(재\)|\(사\)/g, '')
    .replace(/[\s()[\]{}.,·\-_'"&/]/g, '');
}

function bigrams(s: string): string[] {
  if (s.length < 2) return s ? [s] : [];
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** 상호 유사도 0~1. 한쪽이 다른 쪽을 포함하면 0.9 이상. */
export function merchantSimilarity(a: unknown, b: unknown): number {
  const x = normalizeMerchant(a);
  const y = normalizeMerchant(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.9;
  const bx = bigrams(x);
  const by = bigrams(y);
  const pool = [...by];
  let hit = 0;
  for (const g of bx) {
    const i = pool.indexOf(g);
    if (i >= 0) {
      hit++;
      pool.splice(i, 1);
    }
  }
  return (2 * hit) / (bx.length + by.length);
}

export function won(n: number | null | undefined): string {
  return n == null ? '판독 불가' : `${n.toLocaleString('ko-KR')}원`;
}

export function signedWon(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toLocaleString('ko-KR')}원`;
}
