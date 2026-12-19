// 영수증 ↔ 전표 결제 매칭과 판정. 같은 전표번호 안에서만 후보를 찾는다.
import { locationLabel } from './files.ts';
import {
  COLUMN_NAME,
  type Correction,
  type ErpColumn,
  type ErpRow,
  type FieldCompare,
  type Finding,
  type Payment,
  type Receipt,
  type Verdict,
  type VerifyResult,
  type Voucher,
} from './types.ts';
import { dayDiff, isValidBizNo, merchantSimilarity, normalizeMerchant, signedWon, won } from './util.ts';

const MERCHANT_OK = 0.5;

/** 해외(외화) 영수증: 국내 부가세 공제 대상이 아니라 전액 비용으로 처리한다. */
export const isForeign = (r: Receipt) => r.currency !== 'KRW';
const foreignLabel = (r: Receipt) => `외화 영수증(${r.currency} ${r.foreignTotal ?? '금액 미상'})`;

/** 원문 상호와 한국어 표기 중 더 비슷한 쪽. */
const msim = (r: Receipt, p: Payment) => Math.max(merchantSimilarity(r.merchantName, p.merchant), merchantSimilarity(r.merchantNameKo, p.merchant));

/** 부가세를 공제받을 수 없는 이유 (공제 가능하면 null). */
export function noDeductReason(r: Receipt): string | null {
  if (isForeign(r)) return `${foreignLabel(r)}이라 부가세 공제 대상 아님`;
  if (r.vatStatus === 'not_shown') return '영수증에 부가세 구분이 없어(간이과세나 면세 등) 공제 대상 아님';
  if (r.vatStatus === 'printed' && !r.bizNoPrinted) return '영수증에 공급자 사업자등록번호가 없어(카드 승인내역 화면 등) 매입세액 공제 대상 아님';
  return null;
}

/** 공제받을 부가세: 인쇄값, 공제 불가면 0, 판독 불가면 null. */
export function effectiveVat(r: Receipt): number | null {
  if (noDeductReason(r)) return 0;
  if (r.vatStatus === 'printed') return r.vat;
  return null;
}

/** 영수증의 과세 공급가액. 인쇄값 우선, 없으면 합계에서 역산(면세·기타를 알 때만). */
export function effectiveSupply(r: Receipt): { value: number | null; derived: boolean } {
  if (noDeductReason(r)) return { value: 0, derived: false };
  if (r.vatStatus !== 'printed' || r.vat == null) return { value: null, derived: false };
  if (r.taxableSupply != null) return { value: r.taxableSupply, derived: false };
  if (r.total == null) return { value: null, derived: false };
  return { value: r.total - r.vat - (r.exempt ?? 0) - (r.other ?? 0), derived: true };
}

/** 분할결제 영수증은 이 결제(카드) 금액에 해당하는 부분만 본다. */
function part(r: Receipt, p: Payment): Receipt {
  const s = r.total === p.total ? null : r.splitPayments.find((x) => x.amount === p.total);
  return s ? { ...r, total: s.amount, taxableSupply: s.taxableSupply, vat: s.vat, exempt: null, other: null, otherNote: null } : r;
}

function score(r: Receipt, p: Payment): number {
  r = part(r, p);
  const amt = r.total != null && r.total === p.total;
  const date = r.payDate != null && p.date != null && r.payDate === p.date;
  const biz = !!r.bizNo && !!p.bizNo && r.bizNo === p.bizNo;
  const ms = biz ? 1 : msim(r, p);
  const ok = (amt && (date || ms >= MERCHANT_OK)) || (date && ms >= MERCHANT_OK);
  return ok ? (amt ? 4 : 0) + (date ? 3 : 0) + ms * 2 + (biz ? 1 : 0) : -1;
}

/** 후보 안내용 느슨한 점수 (금액·날짜·상호 중 하나라도 맞으면 후보). */
function looseScore(r: Receipt, p: Payment): number {
  r = part(r, p);
  return (r.total === p.total ? 2 : 0) + (r.payDate && r.payDate === p.date ? 2 : 0) + msim(r, p);
}

const cell = (col: ErpColumn, row: ErpRow) => `${col}${row.sheetRow}`;

function correction(row: ErpRow, column: ErpColumn, current: number | null, recommended: number, reason: string): Correction {
  return { rowNo: row.rowNo, column, columnName: COLUMN_NAME[column], cell: cell(column, row), current, recommended, reason };
}

function cmpAmount(field: FieldCompare['field'], erp: number | null, rec: number | null, note?: string): FieldCompare {
  if (erp == null) return { field, erp, receipt: rec, result: '해당 없음', note };
  if (rec == null) return { field, erp, receipt: rec, result: '확인 필요', note: note ?? '영수증 값 판독 불가' };
  return erp === rec
    ? { field, erp, receipt: rec, result: '일치', note }
    : { field, erp, receipt: rec, result: '불일치', diff: erp - rec, note };
}

function compare(r: Receipt, p: Payment): FieldCompare[] {
  const out: FieldCompare[] = [];
  // 결제일
  if (!r.payDate) out.push({ field: '결제일', erp: p.date, receipt: null, result: '확인 필요', note: '영수증 날짜 판독 불가' });
  else if (!p.date || r.payDate === p.date) out.push({ field: '결제일', erp: p.date, receipt: r.payDate, result: '일치' });
  else out.push({ field: '결제일', erp: p.date, receipt: r.payDate, result: '불일치', note: `${Math.abs(dayDiff(p.date, r.payDate))}일 차이` });
  // 거래처: 상호 표기가 달라도 같은 가맹점일 수 있어 불일치 대신 확인 필요로 둔다.
  const bizBoth = isValidBizNo(r.bizNo) && isValidBizNo(p.bizNo);
  const ms = msim(r, p);
  if (bizBoth && r.bizNo === p.bizNo) out.push({ field: '거래처', erp: p.merchant, receipt: r.merchantName, result: '일치', note: '사업자번호 일치' });
  else if (bizBoth) out.push({ field: '거래처', erp: p.merchant, receipt: r.merchantName, result: ms >= MERCHANT_OK ? '일치' : '확인 필요', note: `사업자번호 다름 (전표 ${p.bizNo} / 영수증 ${r.bizNo})` });
  else if (!r.merchantName) out.push({ field: '거래처', erp: p.merchant, receipt: null, result: '확인 필요', note: '영수증 상호 판독 불가' });
  else out.push({ field: '거래처', erp: p.merchant, receipt: r.merchantName, result: ms >= MERCHANT_OK ? '일치' : '확인 필요', note: ms >= MERCHANT_OK ? undefined : '상호 표기가 달라 확인 필요' });
  // 금액
  out.push(cmpAmount('결제금액', p.total, r.total, isForeign(r) && r.total == null ? `${foreignLabel(r)}: 원화 결제금액은 카드 승인 내역으로 확인` : undefined));
  const vat = effectiveVat(r);
  const sup = effectiveSupply(r);
  if (p.vatRow) {
    const nd = noDeductReason(r) ?? undefined;
    out.push(cmpAmount('과세 공급가액', p.supply, sup.value, sup.derived ? '영수증 합계에서 역산' : nd));
    out.push(cmpAmount('부가세', p.vat, vat, nd));
  } else {
    const note = vat ? `전표에 부가세 행 없음 (영수증 부가세 ${won(vat)}, 불공제 처리로 보임)` : '면세 또는 불공제 결제 (전표에 부가세 행 없음)';
    out.push({ field: '과세 공급가액', erp: null, receipt: sup.value, result: '해당 없음', note });
    out.push({ field: '부가세', erp: null, receipt: vat, result: '해당 없음', note });
  }
  return out;
}

/** 영수증 값으로 전표 행 권장값을 계산한다. 비용 = 합계 - 부가세, 부가세행 P = 과세 공급가액. */
function recommend(r: Receipt, p: Payment, where: string): Correction[] {
  // 외화 영수증에 원화 금액이 없으면 카드 결제 원화 금액(전표 합계)을 전액 비용으로 본다.
  const total = r.total ?? (isForeign(r) ? p.total : null);
  if (total == null) return [];
  const out: Correction[] = [];
  const vat = effectiveVat(r);
  const sup = effectiveSupply(r).value;
  if (p.vatRow) {
    if (vat == null) return []; // 부가세를 읽지 못하면 금액 배분을 권장하지 않는다
    const expQ = total - vat;
    const nd = noDeductReason(r);
    if (expQ !== p.expense.debit) out.push(correction(p.expense, 'Q', p.expense.debit, expQ, nd ? `${where}: ${nd}, 전액 비용 처리` : `${where}의 합계 ${won(total)} - 부가세 ${won(vat)}`));
    if (vat !== p.vatRow.debit) out.push(correction(p.vatRow, 'Q', p.vatRow.debit, vat, nd ? `${where}: ${nd}` : `${where}의 부가세`));
    if (sup != null && sup !== p.supply) {
      const label = r.taxableSupply != null ? '과세물품가액' : '합계에서 역산한 과세 공급가액';
      out.push(correction(p.vatRow, 'P', p.supply, sup, nd ? `${where}: ${nd}` : `${where}의 ${label}`));
    }
  } else if (total !== p.expense.debit) {
    out.push(correction(p.expense, 'Q', p.expense.debit, total, `${where}의 합계`));
  }
  return out;
}

function explain(r: Receipt, p: Payment, cmp: FieldCompare[], fixes: Correction[], where: string): string {
  const parts: string[] = [];
  const by = (f: string) => cmp.find((c) => c.field === f)!;
  const amounts = ['결제금액', '과세 공급가액', '부가세'].map(by).filter((c) => c.result !== '해당 없음');
  parts.push(amounts.map((c) => (c.result === '불일치' ? `${c.field} 불일치(${signedWon(c.diff!)})` : `${c.field} ${c.result}`)).join(', ') + '.');
  const total = by('결제금액');
  if (total.result === '불일치') parts.push(`전표 금액이 영수증보다 ${won(Math.abs(total.diff!))} ${total.diff! > 0 ? '큽니다' : '작습니다'}.`);
  if (r.other) parts.push(`영수증의 ${r.otherNote ?? '기타 금액'}(${won(r.other)})은 비용에는 포함되지만 과세 공급가액에는 들어가지 않습니다.`);
  if (r.exempt) parts.push(`면세물품 ${won(r.exempt)}은 과세 공급가액에서 제외됩니다.`);
  const nd = noDeductReason(r);
  if (isForeign(r)) parts.push(`${foreignLabel(r)}이라 국내 부가세 공제 대상이 아니며 전액을 비용으로 처리합니다.`);
  else if (nd && p.vatRow && p.vat) parts.push(`${nd}이라 전액을 비용으로 처리합니다.`);
  for (const c of cmp) if (c.field !== '결제금액' && c.result !== '일치' && c.result !== '해당 없음' && !amounts.includes(c)) parts.push(`${c.field}: ${c.note ?? c.result}.`);
  if (fixes.length) {
    parts.push(`${where}을 근거로 ` + fixes.map((f) => `전표행번호 ${f.rowNo}의 ${f.columnName}를 ${won(f.recommended)}으로`).join(', ') + ' 권장합니다.');
  }
  return parts.join(' ');
}

function dupKey(r: Receipt): string | null {
  if (r.approvalNo && r.approvalNo.length >= 6 && r.total != null) return `a:${r.approvalNo}:${r.total}`;
  if (r.payDate && r.payTime && r.total != null) return `t:${r.payDate}:${r.payTime}:${r.total}:${normalizeMerchant(r.merchantName)}`;
  return null;
}

export function verify(vouchers: Voucher[], receipts: Receipt[]): VerifyResult {
  const findings: Finding[] = [];
  const byNo = new Map(vouchers.map((v) => [v.voucherNo, v]));
  const scoped = new Map<string, Receipt[]>();
  for (const r of receipts) {
    if (!r.voucherNo || !byNo.has(r.voucherNo)) {
      findings.push({
        id: `unscoped:${r.id}`, kind: 'unscoped', verdict: '확인 필요', voucherNo: r.voucherNo, receiptId: r.id, paymentId: null,
        rowNos: [], compares: [], corrections: [], candidates: [], location: r.location,
        reason: r.voucherNo ? `파일명의 전표번호 ${r.voucherNo}가 전표 엑셀에 없습니다.` : '파일명에서 전표번호를 찾지 못했습니다. 파일명을 "[전표번호] 영수증" 형식으로 맞춰 주세요.',
      });
      continue;
    }
    (scoped.get(r.voucherNo) ?? scoped.set(r.voucherNo, []).get(r.voucherNo)!).push(r);
  }

  for (const v of vouchers) {
    const list = scoped.get(v.voucherNo) ?? [];
    // 1) 중복·취소 영수증 제외
    const seen = new Map<string, Receipt>();
    const active: Receipt[] = [];
    for (const r of list) {
      if (r.cancelled) {
        findings.push({ id: `receipt:${r.id}`, kind: 'receipt', verdict: '확인 필요', voucherNo: v.voucherNo, receiptId: r.id, paymentId: null, rowNos: [], compares: [], corrections: [], candidates: [], location: r.location, reason: '승인취소(반품) 영수증입니다. 원거래와 함께 확인해 주세요.' });
        continue;
      }
      const k = dupKey(r);
      const first = k ? seen.get(k) : undefined;
      if (first) {
        findings.push({
          id: `duplicate:${r.id}`, kind: 'duplicate', verdict: '확인 필요', voucherNo: v.voucherNo, receiptId: r.id, paymentId: null, rowNos: [], compares: [], corrections: [], candidates: [], location: r.location,
          reason: `같은 영수증이 두 번 들어 있습니다(${r.approvalNo ? `승인번호 ${r.approvalNo}` : '같은 일시와 금액'}, ${won(r.total)}). 먼저 나온 ${locationLabel(first.location)}만 매칭에 쓰고 이 사진은 중복으로 집계하지 않습니다.`,
        });
        continue;
      }
      if (k) seen.set(k, r);
      active.push(r);
    }

    // 2) 점수 기반 탐욕 매칭
    const pairs: Array<{ r: Receipt; p: Payment; s: number }> = [];
    for (const r of active) for (const p of v.payments) {
      const s = score(r, p);
      if (s >= 0) pairs.push({ r, p, s });
    }
    pairs.sort((a, b) => b.s - a.s);
    const usedR = new Set<string>();
    const usedP = new Set<string>();
    for (const { r, p, s } of pairs) {
      if (usedR.has(r.id) || usedP.has(p.id)) continue;
      const rivals = pairs.filter((x) => x.r === r && x.p !== p && x.s === s && !usedP.has(x.p.id));
      // 같은 점수 후보가 값까지 같으면 어느 쪽을 골라도 결과가 같다. 값이 다르면 확인 필요.
      const ambiguous = rivals.some((x) => x.p.supply !== p.supply || x.p.vat !== p.vat || x.p.total !== p.total || x.p.date !== p.date);
      usedR.add(r.id);
      usedP.add(p.id);
      const where = `${locationLabel(r.location)}`;
      const rp = part(r, p);
      const cmp = compare(rp, p);
      const fixes = ambiguous ? [] : recommend(rp, p, where);
      const hasMismatch = cmp.some((c) => c.result === '불일치');
      const needsCheck = cmp.some((c) => c.result === '확인 필요') || r.checks.length > 0;
      const verdict: Verdict = ambiguous ? '확인 필요' : hasMismatch ? '불일치' : needsCheck ? '확인 필요' : '일치';
      let reason = verdict === '일치' ? '결제일, 거래처, 결제금액, 과세 공급가액, 부가세가 모두 일치합니다.' : explain(rp, p, cmp, fixes, where);
      if (ambiguous) reason = `금액과 날짜가 같은 후보가 여러 건이라 거래를 특정하기 어렵습니다(${[p, ...rivals.map((x) => x.p)].map((x) => x.id).join(', ')}). ` + reason;
      if (r.checks.length) reason += ` 판독 검증: ${r.checks.join('; ')}.`;
      if (r.readNotes.length) reason += ` 판독 메모: ${r.readNotes.join('; ')}.`;
      findings.push({
        id: `receipt:${r.id}`, kind: 'receipt', verdict, voucherNo: v.voucherNo, receiptId: r.id, paymentId: p.id,
        rowNos: [p.expense.rowNo, ...(p.vatRow ? [p.vatRow.rowNo] : [])], compares: cmp, corrections: fixes,
        candidates: [p, ...rivals.map((x) => x.p)].map((x) => x.id), location: r.location, reason,
      });
    }

    // 3) 연결되지 않은 영수증
    for (const r of active.filter((x) => !usedR.has(x.id))) {
      const cands = v.payments.filter((p) => !usedP.has(p.id)).map((p) => ({ p, s: looseScore(r, p) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, 3);
      const unreadable = r.total == null || !r.payDate;
      findings.push({
        id: `receipt:${r.id}`, kind: 'receipt', verdict: '확인 필요', voucherNo: v.voucherNo, receiptId: r.id, paymentId: null, rowNos: [], compares: [], corrections: [],
        candidates: cands.map((x) => x.p.id), location: r.location,
        reason: (unreadable ? '영수증의 날짜나 금액을 읽지 못해 전표 행과 연결하지 못했습니다. ' : '이 영수증에 대응하는 전표 행을 찾지 못했습니다(대응 자료 누락 의심). ') +
          `영수증: ${r.payDate ?? '날짜 미상'} ${r.merchantName ?? '상호 미상'} ${won(r.total)}.` +
          (cands.length ? ` 후보: ${cands.map((x) => `${x.p.id}(${x.p.date} ${x.p.merchant} ${won(x.p.total)})`).join(', ')}.` : '') +
          (r.readNotes.length ? ` 판독 메모: ${r.readNotes.join('; ')}.` : ''),
      });
    }

    // 4) 영수증이 없는 결제
    for (const p of v.payments.filter((x) => !usedP.has(x.id))) {
      findings.push({
        id: `missing:${p.id}`, kind: 'missing_receipt', verdict: '확인 필요', voucherNo: v.voucherNo, receiptId: null, paymentId: p.id,
        rowNos: [p.expense.rowNo, ...(p.vatRow ? [p.vatRow.rowNo] : [])], compares: [], corrections: [], candidates: [], location: null,
        reason: `이 결제(${p.date ?? '날짜 미상'} ${p.merchant} ${won(p.total)})에 대응하는 영수증을 찾지 못했습니다(영수증 누락 의심).`,
      });
    }

    // 5) 전표 합계행: 개별 수정을 반영한 합계를 권장
    if (v.totalRow) {
      const rowsQ = v.rows.filter((r) => r.kind !== 'total').reduce((s, r) => s + r.debit, 0);
      const delta = findings
        .filter((f) => f.voucherNo === v.voucherNo)
        .flatMap((f) => f.corrections)
        .filter((c) => c.column === 'Q')
        .reduce((s, c) => s + (c.recommended - (c.current ?? 0)), 0);
      const recommended = rowsQ + delta;
      if (recommended !== v.totalRow.credit) {
        const fix = correction(v.totalRow, 'R', v.totalRow.credit, recommended, delta ? `개별 행 수정(${signedWon(delta)})을 반영한 전표 합계` : '차변 합계와 전표 합계가 다름');
        findings.push({
          id: `total:${v.voucherNo}`, kind: 'voucher_total', verdict: '불일치', voucherNo: v.voucherNo, receiptId: null, paymentId: null,
          rowNos: [v.totalRow.rowNo], compares: [], corrections: [fix], candidates: [], location: null,
          reason: `전표 합계행(${v.totalRow.rowNo}) ${won(v.totalRow.credit)}을 ${won(recommended)}으로 권장합니다. ${fix.reason}.`,
        });
      }
    }
  }

  const counted = findings.filter((f) => f.kind !== 'voucher_total');
  const counts: Record<Verdict, number> = { 일치: 0, 불일치: 0, '확인 필요': 0 };
  for (const f of counted) counts[f.verdict]++;
  return { findings, counts, corrections: findings.flatMap((f) => f.corrections) };
}
