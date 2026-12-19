import { useEffect, useMemo, useState } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { isValidBizNo, formatBizNo } from '@t47/core';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt, type Profile } from '../../lib/supabase';
import { won, day } from '../../lib/fmt';
import { useSession } from '../../lib/session';
import { latestMonth, thisMonth, stamp, Photo, STATUS_CLS, STATUS_TXT } from '../w/Records';

const ic = { size: 18, strokeWidth: 1.5 };
const lbl = { display: 'block', marginBottom: 4, fontSize: 13, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-3)' } as const;
type Cls = 's-ok' | 's-warn' | 's-bad' | 's-info' | 's-mute';
interface Check { name: string; cls: Cls; short: string; text: string }

const foreign = (r: MobileReceipt) => !!r.currency && r.currency !== 'KRW';

/** AI 분석 결과 4가지: 사업자번호 검증번호, 결제금액 검산, 과세/면세 구분, 부가세 10% */
export function analyze(r: MobileReceipt): Check[] {
  const supply = r.supply ?? 0, vat = r.vat ?? 0, exempt = r.exempt ?? 0, other = r.other ?? 0;
  const parts = supply + vat + exempt + other, diff = r.amount - parts;
  const biz: Check = !r.biz_no
    ? { name: '사업자번호', cls: foreign(r) ? 's-mute' : 's-warn', short: '없음', text: foreign(r) ? '해외 가맹점' : '영수증에 사업자번호 없음' }
    : isValidBizNo(r.biz_no) ? { name: '사업자번호', cls: 's-ok', short: '맞음', text: `${formatBizNo(r.biz_no)} 국세청 검증번호 맞음` }
    : { name: '사업자번호', cls: 's-bad', short: '틀림', text: `${formatBizNo(r.biz_no) ?? r.biz_no} 검증번호 틀림` };
  const sum: Check = foreign(r) ? { name: '금액 검산', cls: 's-mute', short: '해외', text: '해외 결제, 원화 결제액 전액 비용' }
    : diff === 0 ? { name: '금액 검산', cls: 's-ok', short: '맞음', text: `${won(supply)} + ${won(vat)} + ${won(exempt + other)} = ${won(r.amount)}` }
    : { name: '금액 검산', cls: 's-bad', short: `${won(Math.abs(diff))}원 차`, text: `구성 합 ${won(parts)}원, 결제금액 ${won(r.amount)}원 (${won(Math.abs(diff))}원 ${diff > 0 ? '모자람' : '넘침'})` };
  const split: Check = foreign(r) ? { name: '과세 구분', cls: 's-mute', short: '해외', text: '부가세 0' }
    : vat > 0 && exempt > 0 ? { name: '과세 구분', cls: 's-info', short: '과세+면세', text: `과세 ${won(supply)}원, 면세 ${won(exempt)}원` }
    : exempt > 0 ? { name: '과세 구분', cls: 's-info', short: '면세', text: `면세 ${won(exempt)}원` }
    : vat > 0 ? { name: '과세 구분', cls: 's-ok', short: '과세', text: `과세 공급가액 ${won(supply)}원` }
    : { name: '과세 구분', cls: 's-warn', short: '부가세 없음', text: '부가세가 적히지 않음 (간이과세자 또는 미표시)' };
  // 품목별 반올림 때문에 몇 원 차이는 맞음으로 본다
  const tol = Math.max(2, Math.round(supply * 0.002));
  const rate: Check = foreign(r) || vat === 0 || supply === 0 ? { name: '부가세 10%', cls: 's-mute', short: '해당 없음', text: '부가세 없음' }
    : Math.abs(vat - supply / 10) <= tol ? { name: '부가세 10%', cls: 's-ok', short: '맞음', text: `${won(vat)} ≈ ${won(supply)} × 10%` }
    : { name: '부가세 10%', cls: 's-bad', short: `${((vat / supply) * 100).toFixed(1)}%`, text: `${won(vat)}원은 공급가액의 ${((vat / supply) * 100).toFixed(1)}% (10%면 ${won(Math.round(supply / 10))}원)` };
  return [biz, sum, split, rate];
}

/** AI가 표시한 영수증: 서버 메모가 있거나 4가지 검사 중 틀린 것이 있다 */
export const isFlagged = (r: MobileReceipt) => (r.ai_checks?.length ?? 0) > 0 || analyze(r).some((c) => c.cls === 's-bad');

export default function Page() {
  const qs = new URLSearchParams(location.search);
  // month: 'YYYY-MM' 또는 '' (전체 기간). 링크에서는 month=all
  const [month, setMonth] = useState(qs.get('month') === 'all' ? '' : qs.get('month') || thisMonth());
  const [status, setStatus] = useState<'' | MobileReceipt['review_status']>((qs.get('status') as MobileReceipt['review_status']) || '');
  const [dept, setDept] = useState(qs.get('dept') ?? '');
  const [flagged, setFlagged] = useState(qs.get('flag') === 'ai');
  const [all, setAll] = useState<MobileReceipt[] | null>(null);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [open, setOpen] = useState<string | null>(null);

  const uid = useSession().session?.user.id; // 데모 링크는 로그인보다 화면이 먼저 뜬다: 로그인 뒤 읽어야 RLS를 통과한다
  useEffect(() => {
    if (!uid) return;
    supabase.from('profiles').select('*').then(({ data }) => setPeople(Object.fromEntries((data ?? []).map((p) => [p.id, p as Profile]))));
    supabase.from('mobile_receipts').select('*').order('used_at', { ascending: false }).order('used_time', { ascending: false })
      .then(({ data }) => setAll((data ?? []) as MobileReceipt[]));
  }, [uid]);
  // 이번 달 영수증이 없으면 (월초 정산 때) 영수증이 있는 가장 최근 달을 연다
  useEffect(() => { if (all && !qs.get('month')) setMonth(latestMonth(all)); }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => [...new Set([thisMonth(), ...(all ?? []).map((r) => r.used_at.slice(0, 7))])].sort().reverse(), [all]);
  const rows = useMemo(() => (all ? all.filter((r) => !month || r.used_at.startsWith(month)) : null), [all, month]);

  const depts = useMemo(() => [...new Set((rows ?? []).map((r) => r.dept))].sort(), [rows]);
  const base = useMemo(() => (rows ?? []).filter((r) => (!dept || r.dept === dept) && (!flagged || isFlagged(r))), [rows, dept, flagged]);
  const list = useMemo(() => base.filter((r) => !status || r.review_status === status), [base, status]);
  const idx = list.findIndex((r) => r.id === open);
  const count = (s: '' | MobileReceipt['review_status']) => (s ? base.filter((r) => r.review_status === s).length : base.length);
  const mlabel = month ? `${Number(month.slice(5))}월` : '전체 기간';

  // 등록된 영수증 전체(부서 필터만 적용)에 AI 분석 4가지와 지역 추출을 돌린 요약
  const ai = useMemo(() => {
    const rs = (rows ?? []).filter((r) => !dept || r.dept === dept);
    const cs = rs.map(analyze);
    const n = (i: number, cls: string) => cs.filter((c) => c[i].cls === cls).length;
    const has = (i: number, short: string) => cs.filter((c) => c[i].short === short).length;
    return {
      total: rs.length,
      cells: [
        { k: '사업자번호', bad: n(0, 's-bad'), sub: `맞음 ${n(0, 's-ok')}, 없음 ${n(0, 's-warn') + n(0, 's-mute')}` },
        { k: '금액 검산', bad: n(1, 's-bad'), sub: `맞음 ${n(1, 's-ok')}, 해외 ${n(1, 's-mute')}` },
        { k: '과세 구분', bad: n(2, 's-warn'), sub: `과세 ${has(2, '과세')}, 면세 ${has(2, '면세') + has(2, '과세+면세')}, 해외 ${n(2, 's-mute')}` },
        { k: '부가세 10%', bad: n(3, 's-bad'), sub: `공급가액 대비 맞음 ${n(3, 's-ok')}` },
      ],
      cities: new Set(rs.map((r) => r.city).filter(Boolean)).size,
      located: rs.filter((r) => r.city).length,
    };
  }, [rows, dept]);

  const reviewed = (r: MobileReceipt) => setAll((rs) => rs!.map((x) => (x.id === r.id ? r : x)));

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', minHeight: '100%' }}>
        <aside className="filters" aria-label="필터">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 24 }}>
            <span className="ttl" style={{ fontSize: 15, lineHeight: '22px' }}>필터</span>
            <button type="button" onClick={() => { setMonth(thisMonth()); setStatus(''); setDept(''); setFlagged(false); }} style={{ padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 13, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-3)', cursor: 'pointer' }}>초기화</button>
          </div>
          <div><label htmlFor="f-month" style={lbl}>결제 월</label>
            <select id="f-month" className="inp" value={month} onChange={(e) => { setMonth(e.target.value); setOpen(null); }} style={{ cursor: 'pointer' }}>
              <option value="">전체 기간</option>
              {months.map((m) => <option key={m} value={m}>{m.slice(0, 4)}년 {Number(m.slice(5))}월</option>)}
            </select>
          </div>
          <div><label htmlFor="f-dept" style={lbl}>부서</label>
            <select id="f-dept" className="inp" value={dept} onChange={(e) => setDept(e.target.value)} style={{ cursor: 'pointer' }}>
              <option value="">전체</option>
              {depts.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div><span style={lbl}>검토 상태</span>
            <div className="seg" role="tablist" aria-label="검토 상태" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
              {(['', '대기', '확인', '반려'] as const).map((s) => (
                <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)} style={{ justifyContent: 'space-between', padding: '0 10px' }}>{s || '전체'}<span style={{ fontWeight: 500, opacity: 0.8, fontVariantNumeric: 'tabular-nums' }}>{all ? count(s) : ''}</span></button>
              ))}
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px', color: 'var(--ink)', cursor: 'pointer' }}>
            <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} style={{ width: 16, height: 16, margin: 0, accentColor: 'var(--brand-ink)' }} />AI가 표시한 것만
          </label>
        </aside>

        <div style={{ minWidth: 0, padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>사원 영수증</h1>
            {all && <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{mlabel} {status ? STATUS_TXT[status] : '전체'} {list.length}건, {won(list.reduce((a, r) => a + r.amount, 0))}원</span>}
          </div>

          <section className="panel" aria-labelledby="h-ai" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <h2 id="h-ai" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>AI 분석</h2>
              <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{mlabel}{dept && ` ${dept}`} 영수증 {ai.total}장</span>
            </div>
            <dl style={{ margin: '12px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: '16px 20px' }}>
              {ai.cells.map((c) => (
                <div key={c.k}>
                  <dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{c.k}</dt>
                  <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: c.bad ? 'var(--bad-ink)' : 'var(--ink)' }}>{c.bad ? `이상 ${c.bad}` : '이상 없음'}</dd>
                  <dd className="muted" style={{ margin: 0, fontSize: 12, lineHeight: '18px' }}>{c.sub}</dd>
                </div>
              ))}
              <div>
                <dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>사용 지역</dt>
                <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)' }}>{ai.cities}개 시</dd>
                <dd className="muted" style={{ margin: 0, fontSize: 12, lineHeight: '18px' }}>주소에서 {ai.located}장</dd>
              </div>
            </dl>
          </section>

          <section className="panel" aria-label="영수증 목록" style={{ overflowX: 'auto' }}>
            <table className="tbl" style={{ fontSize: 14 }}>
              <thead><tr>
                <th scope="col">결제일</th>
                <th scope="col">사원</th>
                <th scope="col">거래처</th>
                <th scope="col" className="num">결제금액 (원)</th>
                <th scope="col">검토</th>
                <th scope="col">AI 검사</th>
              </tr></thead>
              <tbody>
                {!rows && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 40 }}>영수증을 불러오는 중</td></tr>}
                {rows && list.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 40 }}>조건에 맞는 영수증이 없습니다</td></tr>}
                {list.map((r) => {
                  const p = people[r.owner_id], notes = r.ai_checks?.length ?? 0, issues = analyze(r).filter((c) => c.cls === 's-bad' || c.cls === 's-warn');
                  return (
                    <tr key={r.id} aria-selected={r.id === open} onClick={() => setOpen(r.id)} style={{ cursor: 'pointer' }}>
                      <td>{day(r.used_at)}</td>
                      <td><span style={{ display: 'block', color: 'var(--ink)' }}>{p?.name ?? r.emp_no}</span><span className="muted" style={{ display: 'block', fontSize: 12, lineHeight: '16px' }}>{r.dept}</span></td>
                      <td style={{ minWidth: 140, whiteSpace: 'normal' }}>
                        <button type="button" onClick={() => setOpen(r.id)} style={{ padding: 0, border: 0, background: 'transparent', font: 'inherit', fontWeight: 500, color: 'var(--ink)', cursor: 'pointer' }}>{r.merchant}</button>
                        {foreign(r) && r.merchant_name_ko && <span className="muted" style={{ display: 'block', fontSize: 12, lineHeight: '16px' }}>{r.merchant_name_ko}</span>}
                        {notes > 0 && <span className="muted" style={{ display: 'block', fontSize: 12, lineHeight: '16px' }}>AI 메모 {notes}건</span>}
                      </td>
                      <td className="num" style={{ color: 'var(--ink)' }}>{won(r.amount)}</td>
                      <td><span className={`tag ${STATUS_CLS[r.review_status]}`}>{STATUS_TXT[r.review_status]}</span></td>
                      <td style={{ whiteSpace: 'normal', minWidth: 140, fontSize: 13, lineHeight: '18px' }}>{issues.length
                        ? issues.map((c, i) => <span key={c.name} style={{ fontWeight: 600, color: c.cls === 's-bad' ? 'var(--bad-ink)' : 'var(--warn-ink)' }}>{i ? ', ' : ''}{c.name} {c.short}</span>)
                        : <span className="muted">이상 없음</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      </div>
      {idx >= 0 && <Detail key={list[idx].id} r={list[idx]} who={people[list[idx].owner_id]} pos={`${idx + 1} / ${list.length}`}
        prev={idx > 0 ? () => setOpen(list[idx - 1].id) : undefined} next={idx < list.length - 1 ? () => setOpen(list[idx + 1].id) : undefined}
        close={() => setOpen(null)} onReview={reviewed} />}
    </WebShell>
  );
}

const navBtn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, padding: 0, border: 0, borderRadius: 9, background: 'transparent', cursor: 'pointer' } as const;
const Field = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
    <dt className="muted" style={{ flex: 'none', fontSize: 13, lineHeight: '20px' }}>{k}</dt>
    <dd style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: 'var(--ink)', textAlign: 'right' }}>{children}</dd>
  </div>
);

function Detail({ r, who, pos, prev, next, close, onReview }: { r: MobileReceipt; who?: Profile; pos: string; prev?: () => void; next?: () => void; close: () => void; onReview: (r: MobileReceipt) => void }) {
  const [note, setNote] = useState(r.review_note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [close]);

  async function review(p_status: MobileReceipt['review_status']) {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('review_receipt', { p_id: r.id, p_status, p_note: p_status === '반려' ? note.trim() || null : null });
    if (error) { setErr(error.message); setBusy(false); return; }
    const { data } = await supabase.from('mobile_receipts').select('*').eq('id', r.id).single();
    setBusy(false);
    if (data) onReview(data as MobileReceipt);
  }

  const cs = analyze(r);
  return (
    <>
      <div className="scrim" style={{ position: 'fixed', zIndex: 20 }} onClick={close} />
      <aside role="dialog" aria-modal="true" aria-labelledby="ad-h" style={{ position: 'fixed', zIndex: 21, top: 0, right: 0, bottom: 0, width: 680, padding: 24, overflowY: 'auto', background: 'var(--modal)', boxShadow: '-16px 0 48px var(--sh18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 36 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <h2 id="ad-h" className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.merchant}</h2>
            <span className={`tag ${STATUS_CLS[r.review_status]}`}>{STATUS_TXT[r.review_status]}</span>
          </div>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 2, marginRight: -8 }}>
            <button type="button" aria-label="이전 영수증" disabled={!prev} onClick={prev} style={{ ...navBtn, color: prev ? 'var(--ink-2)' : 'var(--ink-5)' }}><ChevronLeft {...ic} /></button>
            <span className="muted" style={{ padding: '0 2px', fontSize: 13, lineHeight: '20px' }}>{pos}</span>
            <button type="button" aria-label="다음 영수증" disabled={!next} onClick={next} style={{ ...navBtn, color: next ? 'var(--ink-2)' : 'var(--ink-5)' }}><ChevronRight {...ic} /></button>
            <button type="button" aria-label="닫기" onClick={close} style={{ ...navBtn, marginLeft: 4, color: 'var(--ink-2)' }}><X {...ic} /></button>
          </div>
        </div>
        <div className="muted" style={{ marginTop: 4, fontSize: 13, lineHeight: '20px' }}>{r.dept} {who?.name ?? ''} <span className="mono">{r.emp_no}</span></div>

        <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', gap: 24, alignItems: 'start', marginTop: 20 }}>
          <Photo path={r.image_path} width={240} />
          <div>
            <dl style={{ margin: 0, display: 'grid', gap: 8 }}>
              {foreign(r) && <Field k="상호 번역">{r.merchant_name_ko ?? '번역 없음'}<span className="muted"> {r.country ?? ''}</span></Field>}
              <Field k="결제일시">{day(r.used_at)}{r.used_time && ` ${r.used_time.slice(0, 5)}`}</Field>
              <Field k="사업자번호"><span className="mono">{r.biz_no ? formatBizNo(r.biz_no) ?? r.biz_no : '없음'}</span></Field>
              {r.approval_no && <Field k="승인번호"><span className="mono">{r.approval_no}</span></Field>}
              {r.merchant_address && <Field k="주소">{r.merchant_address}</Field>}
              <Field k="계정과목 › 세목">{r.account ?? '미분류'}{r.sub_account && ` › ${r.sub_account}`}</Field>
              {r.project_code && <Field k="프로젝트"><span className="mono">{r.project_code}</span></Field>}
              {r.purpose && <Field k="사용 목적">{r.purpose}</Field>}
              {r.companion_count > 0 && <Field k="동반 인원">{r.companions.map((c) => c.name).join(', ')}</Field>}
            </dl>
            <hr className="hr" style={{ margin: '12px 0' }} />
            <dl style={{ margin: 0, display: 'grid', gap: 8 }}>
              {foreign(r) && r.foreign_amount != null && <Field k="현지 금액">{r.foreign_amount.toLocaleString('ko-KR')} {r.currency}</Field>}
              <Field k="과세 공급가액">{won(r.supply ?? 0)}원</Field>
              <Field k="부가세">{won(r.vat ?? 0)}원</Field>
              <Field k="면세">{won(r.exempt ?? 0)}원</Field>
              {(r.other ?? 0) > 0 && <Field k="기타 (봉투 등)">{won(r.other)}원</Field>}
              <Field k="결제금액"><b>{won(r.amount)}원</b></Field>
              <Field k="비용처리"><b>{won(r.expense_amount)}원</b>{foreign(r) && <span className="muted"> 부가세 없이 전액</span>}</Field>
            </dl>
            {foreign(r) && !!r.items?.length && (
              <>
                <hr className="hr" style={{ margin: '12px 0' }} />
                <h4 className="muted" style={{ margin: '0 0 8px', fontSize: 13, lineHeight: '20px', fontWeight: 600 }}>구매 품목 번역</h4>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                  {r.items.map((it, i) => (
                    <li key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, fontSize: 14, lineHeight: '20px' }}>
                      <span><span style={{ color: 'var(--ink)' }}>{it.nameKo || it.name}</span>{it.nameKo && <span className="muted" style={{ display: 'block', fontSize: 12, lineHeight: '16px' }}>{it.name}</span>}</span>
                      {it.amount != null && <span className="mono">{it.amount.toLocaleString('ko-KR')} {r.currency}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        <hr className="hr" style={{ margin: '24px 0 20px' }} />
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <h3 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>AI 분석</h3>
          {r.ai_provider && <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>인식 {r.ai_provider}{r.confirmed_at && `, 사원 확인 ${stamp(r.confirmed_at)}`}</span>}
        </div>
        <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 10 }}>
          {cs.map((c) => (
            <li key={c.name} style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: 12, alignItems: 'baseline', fontSize: 14, lineHeight: '20px' }}>
              <span className="muted" style={{ fontSize: 13 }}>{c.name}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', minWidth: 0 }}><span className={`st ${c.cls}`}>{c.short}</span><span className="muted" style={{ fontSize: 13 }}>{c.text}</span></span>
            </li>
          ))}
          {(r.ai_checks ?? []).map((t, i) => (
            <li key={i} style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: 12, alignItems: 'baseline', fontSize: 14, lineHeight: '20px' }}>
              <span className="muted" style={{ fontSize: 13 }}>{i === 0 ? '서버 메모' : ''}</span>
              <span className="st s-warn" style={{ whiteSpace: 'normal' }}>{t}</span>
            </li>
          ))}
        </ul>

        <hr className="hr" style={{ margin: '24px 0 20px' }} />
        <h3 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>검증 확인</h3>
        {r.reviewed_at && (
          <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>
            <span className={`st ${STATUS_CLS[r.review_status]}`}>{r.review_status}</span> <span className="muted" style={{ fontSize: 13 }}>{stamp(r.reviewed_at)}</span>
            {r.review_note && <span style={{ display: 'block', marginTop: 4, color: 'var(--ink-2)' }}>{r.review_note}</span>}
          </p>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <input className="inp" aria-label="반려 사유" placeholder="반려 사유 (선택)" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="button" className="btn line" disabled={busy} onClick={() => review('반려')} style={{ color: 'var(--bad-ink)' }}>반려</button>
          <button type="button" className="btn pri" disabled={busy} onClick={() => review('확인')}>확인</button>
        </div>
        {r.review_status !== '대기' && <button type="button" disabled={busy} onClick={() => review('대기')} style={{ marginTop: 8, padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 13, fontWeight: 500, color: 'var(--ink-3)', cursor: 'pointer' }}>검토 대기로 되돌리기</button>}
        {err && <p className="s-bad" style={{ margin: '8px 0 0', fontSize: 13 }}>{err}</p>}
      </aside>
    </>
  );
}
