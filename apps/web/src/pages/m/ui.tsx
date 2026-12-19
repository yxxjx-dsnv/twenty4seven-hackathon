// 모바일 화면들이 같이 쓰는 조각 (캔버스 보드의 반복 마크업)
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as XLSX from 'xlsx';
import { EXPORT_HEADER, exportRow } from '@t47/core';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { day } from '../../lib/fmt';

export const I = { size: 18, strokeWidth: 1.5 } as const;

/** 비동기 로드. reload()로 다시 부른다 */
export function useLoad<T>(fn: () => PromiseLike<T>, deps: unknown[]): [T | null, () => void] {
  const [data, setData] = useState<T | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.resolve(fn()).then((d) => { if (live) setData(d); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [data, () => setN((x) => x + 1)];
}

/** 내 영수증 (관리자도 개인 화면은 본인 것만) */
export function useMine(build?: (q: any) => any, deps: unknown[] = []) {
  const { session } = useSession();
  const uid = session?.user.id;
  return useLoad<MobileReceipt[]>(async () => {
    if (!uid) return [];
    let q = supabase.from('mobile_receipts').select('*').eq('owner_id', uid);
    if (build) q = build(q);
    const { data } = await q.order('used_at', { ascending: false }).order('used_time', { ascending: false });
    return (data ?? []) as MobileReceipt[];
  }, [uid, ...deps]);
}

export const sum = (rows: { [k: string]: any }[], k: string) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);

export function status(r: MobileReceipt): { label: string; cls: string } {
  if (r.review_status === '확인') return { label: '확인됨', cls: 's-ok' };
  if (r.review_status === '반려') return { label: '반려', cls: 's-bad' };
  if (r.ai_checks?.length) return { label: '확인 필요', cls: 's-warn' };
  return { label: '등록됨', cls: 's-info' };
}

export const acct = (r: { account: string | null; sub_account: string | null }) => [r.account, r.sub_account].filter(Boolean).join(' › ');

/** 'YYYY-MM' 달의 첫날과 말일 */
export function monthRange(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}`, last, m };
}
export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
/** 로컬 날짜 'YYYY-MM-DD' */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** '서울특별시' → '서울', '안성시' → '안성' */
export const shortCity = (c: string) => c.replace(/(특별자치시|특별자치도|특별시|광역시|시|군)$/, '') || c;

export const period = (a: string, b: string) => (a === b ? day(a) : `${day(a)} – ${day(b)}`);

/** 모바일앱입력목록 26열 그대로 */
export function exportXlsx(rows: MobileReceipt[], name: string | ((r: MobileReceipt) => string), ym: string) {
  const sorted = [...rows].sort((a, b) => a.used_at.localeCompare(b.used_at));
  const who = typeof name === 'string' ? () => name : name;
  const ws = XLSX.utils.aoa_to_sheet([[...EXPORT_HEADER], ...sorted.map((r) => exportRow(r, who(r)))]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '모바일앱입력목록');
  XLSX.writeFile(wb, `모바일앱입력목록_${ym}.xlsx`);
}

export function Thumb({ size = 'm' }: { size?: 'm' | 's' }) {
  const s = size === 's' ? { width: 36, height: 48, padding: '9px 6px' } : { width: 40, height: 52, padding: '9px 7px' };
  return (
    <span aria-hidden="true" style={{ position: 'relative', flex: 'none', display: 'flex', flexDirection: 'column', gap: 5, ...s, borderRadius: 4, background: '#FFFEFA', boxShadow: 'inset 0 0 0 1px var(--line12)' }}>
      <span style={{ display: 'block', width: '40%', height: 2, margin: '0 auto', background: 'var(--track)' }} />
      <span style={{ display: 'block', height: 2, background: 'var(--track)' }} />
      <span style={{ display: 'block', height: 2, background: 'var(--track)' }} />
      <span style={{ display: 'block', width: '36%', height: 2, marginLeft: 'auto', background: 'var(--track)' }} />
    </span>
  );
}

/** 기록 한 줄 (보드 MobileHistory 행) */
export function RecRow({ r, sub, pad = 20, top }: { r: MobileReceipt; sub?: ReactNode; pad?: number; top?: boolean }) {
  const s = status(r);
  return (
    <li style={top ? { borderTop: '1px solid var(--line08)' } : undefined}>
      <Link to={`/m/r/${r.id}`} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 72, padding: `0 ${pad}px`, color: 'inherit' }}>
        <Thumb />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.merchant_name_ko || r.merchant}</span>
          <span className="muted" style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: '18px', whiteSpace: 'nowrap' }}>
            <span style={{ flex: 'none' }}>{day(r.used_at)}</span>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub ?? (r.ai_checks?.length && r.review_status === '대기' ? <span className="s-warn">{r.ai_checks[0]}</span> : acct(r))}</span>
          </span>
        </span>
        <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{r.expense_amount.toLocaleString('ko-KR')}원</span>
          <span className={`st ${s.cls}`} style={{ fontSize: 13, lineHeight: '18px' }}>{s.label}</span>
        </span>
      </Link>
    </li>
  );
}

export function RecList({ rows, label }: { rows: MobileReceipt[]; label: string }) {
  return (
    <ul aria-label={label} style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, background: 'var(--surface)', borderTop: '1px solid var(--line08)', borderBottom: '1px solid var(--line08)' }}>
      {rows.map((r, i) => <RecRow key={r.id} r={r} top={i > 0} />)}
      {!rows.length && <li className="muted" style={{ padding: '24px 20px', textAlign: 'center', fontSize: 14 }}>기록이 없습니다</li>}
    </ul>
  );
}

/** 뒤로 버튼 줄 */
export function Back({ to, label, children }: { to: string; label: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
      <Link to={to} aria-label={label} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: 12, marginLeft: -12, color: 'var(--ink)' }}><ChevronLeft {...I} /></Link>
      {children}
    </div>
  );
}

/** 2026년 12월 < > (다음 달은 이번 달 넘으면 막힘) */
export function MonthNav({ ym, set, big }: { ym: string; set: (v: string) => void; big?: boolean }) {
  const cur = localDay().slice(0, 7);
  const [y, m] = ym.split('-');
  const btn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: 9, border: 0, background: 'transparent', cursor: 'pointer' } as const;
  const title = `${y}년 ${Number(m)}월`;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: big ? 2 : 4 }}>
      <button type="button" aria-label={`${Number(shiftMonth(ym, -1).slice(5))}월`} onClick={() => set(shiftMonth(ym, -1))} style={{ ...btn, color: big ? 'var(--ink)' : 'var(--ink-2)' }}><ChevronLeft {...I} /></button>
      {big ? <h1 className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>{title}</h1> : <span style={{ fontSize: 15, lineHeight: '22px', fontWeight: 500, color: 'var(--ink)' }}>{title}</span>}
      <button type="button" aria-label="다음 달" disabled={ym >= cur} onClick={() => set(shiftMonth(ym, 1))} style={{ ...btn, color: ym >= cur ? 'var(--ink-5)' : 'var(--ink-2)', cursor: ym >= cur ? 'default' : 'pointer' }}><ChevronRight {...I} /></button>
    </div>
  );
}

export function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} style={{ flex: 'none', display: 'inline-flex', justifyContent: on ? 'flex-end' : 'flex-start', width: 44, height: 28, padding: 2, border: 0, borderRadius: 14, background: on ? 'var(--brand)' : 'var(--track)', cursor: 'pointer' }}>
      <span style={{ width: 24, height: 24, borderRadius: 12, background: 'var(--on-fill)', boxShadow: '0 1px 2px var(--sh18)' }} />
    </button>
  );
}

/** 이니셜 네모 (구독 목록) */
export const Initial = ({ s }: { s: string }) => (
  <span aria-hidden="true" style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: 9, background: 'var(--sel)', color: 'var(--brand-ink)', fontWeight: 600 }}>{s.trim()[0]?.toUpperCase()}</span>
);

/** 다음 결제: 등록한 구독의 next_billing, 없으면 감지 후보의 next_expected */
export interface NextPay { name: string; amount: number; date: string }
export async function nextPayment(uid: string): Promise<NextPay | null> {
  const t = localDay();
  const { data: s } = await supabase.from('subscriptions').select('name, amount, next_billing').eq('owner_id', uid).eq('active', true).gte('next_billing', t).order('next_billing').limit(1);
  if (s?.[0]) return { name: s[0].name, amount: s[0].amount, date: s[0].next_billing };
  const { data: c } = await supabase.from('subscription_candidates').select('merchant, amount, next_expected').eq('owner_id', uid).gte('next_expected', t).order('next_expected').limit(1);
  return c?.[0] ? { name: c[0].merchant, amount: c[0].amount, date: c[0].next_expected } : null;
}
export function whenLabel(date: string) {
  const diff = Math.round((Date.parse(date) - Date.parse(localDay())) / 86400000);
  return diff === 0 ? '오늘' : diff === 1 ? '내일' : day(date);
}
