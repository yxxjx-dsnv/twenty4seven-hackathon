// ERP 전표와 사원이 앱으로 올린 영수증 대조. 비교 규칙은 @t47/core verify()를 그대로 쓴다
import { useEffect, useMemo, useState } from 'react';
import { buildVouchers, parseErpWorkbook, verify, type Receipt, type Voucher, type VerifyResult, type FieldName, type Finding } from '@t47/core';
import { supabase, type MobileReceipt } from './supabase';
import { useSession } from './session';

/** 앱 영수증 → 검증 엔진의 영수증 형식 */
export function toReceipt(m: MobileReceipt, voucherNo: string | null): Receipt {
  return {
    id: m.id, voucherNo, checks: [],
    location: { fileName: `앱 영수증 ${m.used_at} ${m.merchant}`, fileType: 'image', page: 1, imageIndex: 1, imageKey: m.image_path ?? m.id },
    payDate: m.used_at, payTime: m.used_time?.slice(0, 5) ?? null, merchantName: m.merchant, merchantNameKo: m.merchant_name_ko,
    merchantAddress: m.merchant_address, city: m.city, country: m.country ?? 'KR', currency: m.currency ?? 'KRW',
    bizNo: m.biz_no, bizNoPrinted: !!m.biz_no, splitPayments: [], total: m.amount, foreignTotal: m.foreign_amount,
    taxableSupply: m.supply, vat: m.vat, vatStatus: m.vat == null ? 'not_shown' : 'printed', exempt: m.exempt, other: m.other, otherNote: null,
    approvalNo: m.approval_no, receiptType: null, cancelled: false,
    items: (m.items ?? []).map((i) => ({ name: i.name, nameKo: i.nameKo ?? null, amount: i.amount ?? null })), readNotes: [],
  };
}

const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').replace(/^0+/, '');
const norm = (s: string | null | undefined) => (s ?? '').replace(/\(주\)|주식회사|\s/g, '').toLowerCase();
/** 전표 안에서 이 영수증과 가장 닮은 결제의 점수 (금액, 날짜, 사업자번호, 상호) */
function fit(v: Voucher, m: MobileReceipt): number {
  let best = 0;
  for (const p of v.payments) {
    const s = (p.total === m.amount ? 4 : 0) + (p.date === m.used_at ? 3 : 0) + (m.biz_no && p.bizNo === m.biz_no ? 2 : 0)
      + (norm(p.merchant) && (norm(p.merchant).includes(norm(m.merchant)) || norm(m.merchant).includes(norm(p.merchant))) ? 1 : 0);
    if (s > best) best = s;
  }
  return best;
}

/** 영수증이 들어갈 전표: 기표자 사번이 같은 전표를 먼저 보고, 결제가 가장 닮은 전표를 고른다. 닮은 결제가 전혀 없으면 전표 없음 */
export function assignVoucher(vouchers: Voucher[], m: MobileReceipt): string | null {
  const mine = vouchers.filter((v) => digits(v.writerEmpNo) && digits(v.writerEmpNo) === digits(m.emp_no));
  const pick = (vs: Voucher[]) => vs.map((v) => ({ v, s: fit(v, m) })).filter((x) => x.s >= 4).sort((a, b) => b.s - a.s)[0]?.v;
  return (pick(mine) ?? pick(vouchers))?.voucherNo ?? null;
}

export interface MatchStats {
  receipts: number; // 대조한 앱 영수증
  ok: number; bad: number; check: number;
  appOnly: number; // 전표에 없는 앱 영수증
  erpOnly: number; // 영수증이 올라오지 않은 전표 결제
  payments: number; // 전표 결제 건수
  rate: number; // 일치율 (일치 / 대조한 앱 영수증)
  coverage: number; // 증빙률 (영수증이 연결된 전표 결제 / 전표 결제)
  byField: Record<FieldName, number>; // 항목별 불일치 건수
}

export function runMatch(vouchers: Voucher[], rows: MobileReceipt[]): { result: VerifyResult; stats: MatchStats } {
  const result = verify(vouchers, rows.map((m) => toReceipt(m, assignVoucher(vouchers, m))));
  const app = result.findings.filter((f) => f.kind === 'receipt' || f.kind === 'unscoped' || f.kind === 'duplicate');
  const n = (v: Finding['verdict']) => app.filter((f) => f.kind === 'receipt' && !!f.paymentId && f.verdict === v).length;
  const payments = vouchers.reduce((s, v) => s + v.payments.length, 0);
  const linked = new Set(result.findings.filter((f) => f.kind === 'receipt' && f.paymentId).map((f) => f.paymentId)).size;
  const byField = { 결제일: 0, 거래처: 0, 결제금액: 0, '과세 공급가액': 0, 부가세: 0 } as Record<FieldName, number>;
  for (const f of result.findings) for (const c of f.compares) if (c.result === '불일치') byField[c.field]++;
  const ok = n('일치');
  return {
    result,
    stats: {
      receipts: rows.length, ok, bad: n('불일치'), check: n('확인 필요'),
      appOnly: result.findings.filter((f) => f.kind === 'unscoped' || (f.kind === 'receipt' && !f.paymentId)).length,
      erpOnly: result.findings.filter((f) => f.kind === 'missing_receipt').length,
      payments, rate: rows.length ? ok / rows.length : 0, coverage: payments ? linked / payments : 0, byField,
    },
  };
}

/* 전표 출처. 실제 운영에서는 ERP 전표 조회 API가 실시간으로 채운다.
   지금 받은 API 키로는 전표가 조회되지 않아 엑셀로 대신한다: 기본은 시연용 가상 전표, 관리자가 올린 엑셀은 이 탭 메모리에만 둔다 */
export interface VoucherSource { name: string; vouchers: Voucher[]; at: Date; uploaded: boolean }
let source: VoucherSource | null = null;
let pending: Promise<VoucherSource> | null = null;
const listeners = new Set<(s: VoucherSource) => void>();
const publish = (s: VoucherSource) => { source = s; listeners.forEach((f) => f(s)); return s; };

function parse(data: ArrayBuffer, name: string, uploaded: boolean): VoucherSource {
  const vouchers = buildVouchers(parseErpWorkbook(data));
  if (!vouchers.length) throw new Error('전표 행을 찾지 못했습니다. ERP에서 내려받은 전표 엑셀인지 확인해 주세요');
  return { name, vouchers, at: new Date(), uploaded };
}
export function loadVouchers(): Promise<VoucherSource> {
  if (source) return Promise.resolve(source);
  // 가상 전표 + 개발용 전표(작성자는 가상 사원으로 바꾼 것). 개발용 파일은 저장소에 올리지 않아 없을 수 있다
  const get = (u: string) => fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  return (pending ??= Promise.all([get('/demo/vouchers-demo.xlsx'), get('/demo/vouchers-dev.xlsx')])
    .then((bs) => {
      const vouchers = bs.flatMap((b) => (b ? buildVouchers(parseErpWorkbook(b)) : []));
      if (!vouchers.length) throw new Error('전표를 불러오지 못했습니다');
      return publish({ name: 'ERP 전표', vouchers, at: new Date(), uploaded: false });
    })
    .finally(() => { pending = null; }));
}
export const uploadVouchers = async (f: File) => publish(parse(await f.arrayBuffer(), f.name, true));

/** 전표와 그 기간(앞뒤 7일)의 사원 영수증을 불러와 대조한다 */
export function useMatch() {
  const [src, setSrc] = useState(source);
  const [rows, setRows] = useState<MobileReceipt[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    listeners.add(setSrc);
    loadVouchers().then(setSrc, (e) => setErr((e as Error).message));
    return () => { listeners.delete(setSrc); };
  }, []);
  const range = useMemo(() => {
    const ds = src?.vouchers.flatMap((v) => v.payments.map((p) => p.date)).filter((d): d is string => !!d).sort() ?? [];
    return ds.length ? ([shift(ds[0], -7), shift(ds[ds.length - 1], 7)] as const) : null;
  }, [src]);
  const uid = useSession().session?.user.id; // 데모 링크는 로그인보다 화면이 먼저 뜬다: 로그인 뒤 다시 읽는다
  useEffect(() => {
    if (!range || !uid) return;
    setRows(null);
    supabase.from('mobile_receipts').select('*').gte('used_at', range[0]).lte('used_at', range[1]).order('used_at')
      .then(({ data }) => setRows((data ?? []) as MobileReceipt[]));
  }, [range, uid]);
  const out = useMemo(() => (src && rows ? runMatch(src.vouchers, rows) : null), [src, rows]);
  const upload = (f: File) => { setErr(''); uploadVouchers(f).catch((e) => setErr((e as Error).message)); };
  return { src, rows, range, out, err, upload };
}
const shift = (iso: string, d: number) => new Date(Date.parse(iso + 'T00:00:00Z') + d * 864e5).toISOString().slice(0, 10);
