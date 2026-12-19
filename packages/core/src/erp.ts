// ERP 전표 엑셀 파싱: 수정 전(원본) 시트만 읽고 전표번호별로 묶는다.
import * as XLSX from 'xlsx';
import type { ErpRow, Payment, RowKind, Voucher } from './types.ts';
import { normalizeBizNo, normalizeEmpNo, toIsoDate, toWon } from './util.ts';

/** 헤더 이름 → 기본 열 문자. 열 순서가 바뀌어도 헤더 이름으로 찾는다. */
const COLS = {
  accountingDate: ['회계일', 'A'],
  voucherNo: ['전표번호', 'B'],
  rowNo: ['전표행번호', 'D'],
  writerEmpNo: ['기표자사번', 'F'],
  writerDept: ['기표부서', 'G'],
  account: ['계정과목', 'O'],
  mgmt2: ['관리항목값2', 'P'],
  debit: ['차변금액', 'Q'],
  credit: ['대변금액', 'R'],
  summary: ['적요', 'V'],
  merchant: ['거래처', 'W'],
  bizNo: ['거래처사업자번호', 'X'],
  payDate: ['관리항목값3', 'AA'],
} as const;

/** 검증 입력 시트 선택. '수정 후' 시트는 절대 입력으로 쓰지 않는다. */
export function pickInputSheet(names: string[]): string {
  const usable = names.filter((n) => !/수정\s*후/.test(n));
  return usable.find((n) => /원본|수정\s*전/.test(n)) ?? usable.find((n) => /전표/.test(n)) ?? usable[0];
}

export function classify(account: string, debit: number): RowKind {
  if (account.includes('부가세대급금')) return 'vat';
  if (account.startsWith('미지급금')) return 'total';
  return debit !== 0 ? 'expense' : 'other';
}

export function parseErpWorkbook(data: ArrayBuffer | Uint8Array, sheetName?: string): ErpRow[] {
  const wb = XLSX.read(data, { type: 'array' });
  const name = sheetName ?? pickInputSheet(wb.SheetNames);
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`시트를 찾을 수 없습니다: ${name}`);
  const grid = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { header: 'A', raw: true, defval: null });
  const header = grid[0] ?? {};
  const letterOf = (title: string, fallback: string) =>
    Object.entries(header).find(([, v]) => String(v ?? '').trim() === title)?.[0] ?? fallback;
  const L = Object.fromEntries(Object.entries(COLS).map(([k, [t, f]]) => [k, letterOf(t, f)])) as Record<
    keyof typeof COLS,
    string
  >;
  const rows: ErpRow[] = [];
  grid.slice(1).forEach((r, i) => {
    const voucherNo = String(r[L.voucherNo] ?? '').trim();
    const rowNo = String(r[L.rowNo] ?? '').trim();
    if (!voucherNo || !rowNo) return;
    const account = String(r[L.account] ?? '').trim();
    const debit = toWon(r[L.debit]) ?? 0;
    const kind = classify(account, debit);
    const rawP = r[L.mgmt2];
    rows.push({
      rowNo,
      voucherNo,
      sheetRow: i + 2,
      kind,
      account,
      mgmt2: kind === 'vat' ? toWon(rawP) : rawP == null ? null : String(rawP),
      debit,
      credit: toWon(r[L.credit]) ?? 0,
      summary: String(r[L.summary] ?? ''),
      merchant: String(r[L.merchant] ?? '').trim(),
      bizNo: normalizeBizNo(r[L.bizNo]),
      payDate: toIsoDate(r[L.payDate]),
      accountingDate: toIsoDate(r[L.accountingDate]),
      writerEmpNo: normalizeEmpNo(r[L.writerEmpNo]),
      writerDept: r[L.writerDept] == null ? null : String(r[L.writerDept]),
    });
  });
  return rows;
}

const seq = (rowNo: string) => Number(rowNo.split('-').pop());

/** 비용행과 부가세행을 짝지어 결제 단위로 만든다. 면세 구매는 부가세행이 없다. */
export function buildVouchers(rows: ErpRow[]): Voucher[] {
  const byVoucher = new Map<string, ErpRow[]>();
  for (const r of rows) (byVoucher.get(r.voucherNo) ?? byVoucher.set(r.voucherNo, []).get(r.voucherNo)!).push(r);
  const out: Voucher[] = [];
  for (const [voucherNo, vrows] of byVoucher) {
    vrows.sort((a, b) => seq(a.rowNo) - seq(b.rowNo));
    const expenses = vrows.filter((r) => r.kind === 'expense');
    const taken = new Set<string>();
    const vatOf = new Map<string, ErpRow>();
    for (const v of vrows.filter((r) => r.kind === 'vat')) {
      // 1순위: 바로 앞 비용행이 같은 거래처. 2순위: 같은 거래처·적요의 짝 없는 비용행.
      const prev = vrows[vrows.indexOf(v) - 1];
      let e =
        prev && prev.kind === 'expense' && !taken.has(prev.rowNo) && prev.merchant === v.merchant ? prev : undefined;
      e ??= expenses.find((x) => !taken.has(x.rowNo) && x.merchant === v.merchant && x.summary === v.summary);
      e ??= expenses.find((x) => !taken.has(x.rowNo) && x.merchant === v.merchant && seq(x.rowNo) < seq(v.rowNo));
      if (e) {
        taken.add(e.rowNo);
        vatOf.set(e.rowNo, v);
      }
    }
    const payments: Payment[] = expenses.map((e) => {
      const v = vatOf.get(e.rowNo) ?? null;
      const supply = v && typeof v.mgmt2 === 'number' ? v.mgmt2 : null;
      return {
        id: e.rowNo,
        voucherNo,
        expense: e,
        vatRow: v,
        date: v?.payDate ?? toIsoDate(e.summary.slice(0, 12)),
        merchant: e.merchant,
        bizNo: e.bizNo ?? v?.bizNo ?? null,
        total: e.debit + (v?.debit ?? 0),
        supply,
        vat: v ? v.debit : null,
      };
    });
    out.push({
      voucherNo,
      rows: vrows,
      payments,
      totalRow: vrows.find((r) => r.kind === 'total') ?? null,
      writerEmpNo: vrows[0]?.writerEmpNo ?? null,
      writerDept: vrows[0]?.writerDept ?? null,
    });
  }
  return out;
}

/** 파일명 "[20261127-0015] 영수증.pptx" → "20261127-0015" */
export function voucherNoFromFileName(name: string): string | null {
  return name.match(/\[(\d{8}-\d{3,5})\]/)?.[1] ?? name.match(/(\d{8}-\d{4})/)?.[1] ?? null;
}
