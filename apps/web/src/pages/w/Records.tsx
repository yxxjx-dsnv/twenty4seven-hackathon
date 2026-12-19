import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, X, Download, Search, ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { isValidBizNo, formatBizNo } from '@t47/core';
import { WebShell } from '../../layouts/WebShell';
import { EMPLOYEE_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { won, day } from '../../lib/fmt';

const ic = { size: 18, strokeWidth: 1.5 };
const lbl = { display: 'block', marginBottom: 4, fontSize: 13, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-3)' } as const;
const foot = { background: 'var(--surface-2)', borderTop: '1px solid var(--line08)', borderBottom: 0, fontWeight: 600, color: 'var(--ink)' } as const;

export const thisMonth = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);
/** 이번 달에 영수증이 없으면 영수증이 있는 가장 최근 달 (월초에 지난달을 정산할 때) */
// 관리자 화면은 3초마다, 창으로 돌아올 때마다 다시 읽는다 (사원이 방금 올린 영수증이 새로고침 없이 보이도록)
export function useTick(ms = 3000) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = () => setN((x) => x + 1), id = setInterval(t, ms);
    addEventListener('focus', t);
    return () => { clearInterval(id); removeEventListener('focus', t); };
  }, [ms]);
  return n;
}
export const latestMonth = (rows: { used_at: string }[] | null) => { const t = thisMonth(), ms = (rows ?? []).map((r) => r.used_at.slice(0, 7)).filter((m) => m <= t).sort(); return !ms.length || ms.includes(t) ? t : ms[ms.length - 1]; };
/** '2026-12' → ['2026-12-01', '2027-01-01'] */
export function monthRange(m: string): [string, string] {
  const [y, mo] = m.split('-').map(Number);
  return [`${m}-01`, new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10)];
}
const lastDay = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
/** timestamptz → '12.18 (금) 19:44' (현지 시각) */
export const stamp = (ts: string) => { const d = new Date(ts); return `${day(d.toLocaleDateString('sv-SE'))} ${d.toTimeString().slice(0, 5)}`; };

export const STATUS_CLS = { 대기: 's-mute', 확인: 's-ok', 반려: 's-bad' } as const;
export const STATUS_TXT = { 대기: '검토 대기', 확인: '확인됨', 반려: '반려' } as const;

export default function Page() {
  const { session } = useSession();
  const [month, setMonth] = useState(() => new URLSearchParams(location.search).get('month') || thisMonth());
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | MobileReceipt['review_status']>('');
  const [rows, setRows] = useState<MobileReceipt[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!session || !/^\d{4}-\d{2}$/.test(month)) return;
    const [from, to] = monthRange(month);
    supabase.from('mobile_receipts').select('*').eq('owner_id', session.user.id).gte('used_at', from).lt('used_at', to)
      .order('used_at', { ascending: false }).order('used_time', { ascending: false })
      .then(({ data }) => setRows((data ?? []) as MobileReceipt[]));
  }, [session, month]);

  const list = useMemo(() => {
    const k = q.trim().toLowerCase(), digits = k.replace(/\D/g, '');
    return (rows ?? []).filter((r) => (!status || r.review_status === status)
      && (!k || r.merchant.toLowerCase().includes(k) || (digits.length >= 3 && (r.biz_no ?? '').includes(digits))));
  }, [rows, q, status]);

  const sum = (f: (r: MobileReceipt) => number | null) => list.reduce((a, r) => a + (f(r) ?? 0), 0);
  const total = sum((r) => r.amount), vat = sum((r) => r.vat), expense = sum((r) => r.expense_amount);
  const mo = Number(month.slice(5, 7));
  const pending = list.filter((r) => r.review_status === '대기').length, rejected = list.filter((r) => r.review_status === '반려').length;
  const idx = list.findIndex((r) => r.id === open);

  return (
    <WebShell nav={EMPLOYEE_NAV}>
      <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', minHeight: '100%' }}>
        <aside className="filters" aria-label="필터">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 24 }}>
            <span className="ttl" style={{ fontSize: 15, lineHeight: '22px' }}>필터</span>
            <button type="button" onClick={() => { setMonth(thisMonth()); setQ(''); setStatus(''); }} style={{ padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 13, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-3)', cursor: 'pointer' }}>초기화</button>
          </div>
          <div><label htmlFor="f-month" style={lbl}>결제 월</label><input id="f-month" type="month" className="inp" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
          <div><label htmlFor="f-shop" style={lbl}>거래처</label>
            <div className="inp"><span className="muted" style={{ display: 'inline-flex' }}><Search {...ic} /></span>
              <input id="f-shop" type="search" placeholder="상호 또는 사업자번호" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 0, padding: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', outline: 'none' }} />
            </div>
          </div>
          <div><span style={lbl}>검토 상태</span>
            <div className="seg" role="tablist" aria-label="검토 상태" style={{ display: 'flex' }}>
              {(['', '대기', '확인', '반려'] as const).map((s) => (
                <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)} style={{ flex: 1, justifyContent: 'center', padding: '0 6px' }}>{s || '전체'}</button>
              ))}
            </div>
          </div>
        </aside>

        <div style={{ minWidth: 0, padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>{mo}월 사용 내역</h1>
              <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>마감 {day(lastDay(month))}</span>
            </div>
            <Link className="btn pri" to={`/w/export?month=${month}`}><Download {...ic} />엑셀 내보내기</Link>
          </div>

          <section className="panel" aria-label={`${mo}월 요약`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '20px 24px' }}>
            <dl style={{ display: 'flex', margin: 0 }}>
              <Stat first label="총 결제금액" value={`${won(total)}원`} />
              <Stat label="부가세" value={`${won(vat)}원`} />
              <Stat label="비용처리" value={`${won(expense)}원`} />
            </dl>
            <Calc text={`${won(total)} − ${won(vat)} = ${won(expense)}`} ok={total - vat === expense} />
          </section>

          <div className="toolbar">
            <Link className="btn line" to="/m/new?from=w"><Upload {...ic} />영수증 올리기</Link>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>총 {list.length}건</span>
            {pending > 0 && <span className="st s-mute">검토 대기 {pending}</span>}
            {rejected > 0 && <span className="st s-bad">반려 {rejected}</span>}
          </div>

          <section className="panel" aria-label={`${mo}월 영수증`} style={{ overflow: 'hidden' }}>
            <table className="tbl">
              <thead><tr>
                <th scope="col" style={{ width: '11%' }}>결제일자</th>
                <th scope="col" style={{ width: '20%' }}>거래처</th>
                <th scope="col" style={{ width: '24%' }}>계정과목 › 세목</th>
                <th scope="col" className="num" style={{ width: '12%' }}>총 결제금액 (원)</th>
                <th scope="col" className="num" style={{ width: '10%' }}>부가세 (원)</th>
                <th scope="col" className="num" style={{ width: '11%' }}>비용처리 (원)</th>
                <th scope="col" style={{ width: '12%' }}>검토 상태</th>
              </tr></thead>
              <tbody>
                {rows && list.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 40 }}>{rows.length ? '조건에 맞는 영수증이 없습니다' : `${mo}월에 올린 영수증이 없습니다`}</td></tr>}
                {list.map((r) => (
                  <tr key={r.id} aria-selected={r.id === open} onClick={() => setOpen(r.id)} style={{ cursor: 'pointer' }}>
                    <td>{day(r.used_at)}</td>
                    <td>
                      <button type="button" onClick={() => setOpen(r.id)} style={{ display: 'block', padding: 0, border: 0, background: 'transparent', font: 'inherit', fontWeight: 500, color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}>{r.merchant}</button>
                      {r.biz_no && <span className="muted mono" style={{ display: 'block', fontSize: 12, lineHeight: '18px' }}>{formatBizNo(r.biz_no)}</span>}
                    </td>
                    <td>
                      <span style={{ display: 'block', color: 'var(--ink)' }}>{r.account ?? '미분류'}{r.sub_account && ` › ${r.sub_account}`}</span>
                      <span className="muted" style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: '18px' }}>
                        <span className="mono">{r.project_code ?? '공통'}</span>
                        {r.companion_count > 0 && <span>동반 {r.companion_count}명</span>}
                      </span>
                    </td>
                    <td className="num">{won(r.amount)}</td>
                    <td className="num">{won(r.vat ?? 0)}</td>
                    <td className="num" style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(r.expense_amount)}</td>
                    <td>
                      <span className={`st ${STATUS_CLS[r.review_status]}`}>{STATUS_TXT[r.review_status]}</span>
                      {r.review_status === '반려' && r.review_note && <span className="muted" style={{ display: 'block', paddingLeft: 14, fontSize: 13, lineHeight: '18px', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.review_note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              {list.length > 0 && <tfoot><tr>
                <td colSpan={3} style={foot}>합계</td>
                <td className="num" style={foot}>{won(total)}</td>
                <td className="num" style={foot}>{won(vat)}</td>
                <td className="num" style={foot}>{won(expense)}</td>
                <td style={foot} />
              </tr></tfoot>}
            </table>
          </section>
        </div>
      </div>
      {idx >= 0 && <Drawer r={list[idx]} pos={`${idx + 1} / ${list.length}`} prev={idx > 0 ? () => setOpen(list[idx - 1].id) : undefined} next={idx < list.length - 1 ? () => setOpen(list[idx + 1].id) : undefined} close={() => setOpen(null)} />}
    </WebShell>
  );
}

function Stat({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <div style={first ? { paddingRight: 24 } : { padding: '0 24px', borderLeft: '1px solid var(--line08)' }}>
      <dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{label}</dt>
      <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)' }}>{value}</dd>
    </div>
  );
}

export function Calc({ text, ok, style }: { text: string; ok: boolean; style?: React.CSSProperties }) {
  return (
    <div className="calc" style={style}><span>{text}</span>
      <span className={ok ? 's-ok' : 's-bad'} style={{ display: 'inline-flex' }} aria-label={ok ? '검산 맞음' : '검산 안 맞음'}>{ok ? <Check {...ic} /> : <X {...ic} />}</span>
    </div>
  );
}

/** 비공개 버킷 사진 → 서명 URL. 사진이 없으면 빈 칸 */
export function Photo({ path, width }: { path: string | null; width: number | string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (path) supabase.storage.from('receipts').createSignedUrl(path, 3600).then(({ data }) => setUrl(data?.signedUrl ?? null));
  }, [path]);
  if (url) return <a href={url} target="_blank" rel="noreferrer" style={{ display: 'block', width }}><img src={url} alt="영수증 사진" style={{ display: 'block', width: '100%', borderRadius: 9, boxShadow: '0 0 0 1px var(--line12)' }} /></a>;
  return <div className="muted" style={{ width, aspectRatio: '3 / 4', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 9, background: 'var(--ph)', boxShadow: 'inset 0 0 0 1px var(--line12)', fontSize: 13 }}>{path ? '' : '사진 없음'}</div>;
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
    <dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{k}</dt>
    <dd style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>{v}</dd>
  </div>
);
const Field = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div><dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{k}</dt><dd style={{ margin: '2px 0 0', fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>{children}</dd></div>
);
const navBtn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, padding: 0, border: 0, borderRadius: 9, background: 'transparent', cursor: 'pointer' } as const;

function Drawer({ r, pos, prev, next, close }: { r: MobileReceipt; pos: string; prev?: () => void; next?: () => void; close: () => void }) {
  const [project, setProject] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [close]);
  useEffect(() => {
    setProject(null);
    if (r.project_code) supabase.from('projects').select('name').eq('code', r.project_code).maybeSingle().then(({ data }) => setProject(data?.name ?? null));
  }, [r.project_code]);
  const parts = (r.supply ?? 0) + (r.vat ?? 0) + (r.exempt ?? 0) + (r.other ?? 0);
  const people = r.companion_count + 1;
  return (
    <>
      <div className="scrim" style={{ position: 'fixed', zIndex: 20 }} onClick={close} />
      <aside role="dialog" aria-modal="true" aria-labelledby="dr-h" style={{ position: 'fixed', zIndex: 21, top: 0, right: 0, bottom: 0, width: 520, padding: 24, overflowY: 'auto', background: 'var(--modal)', boxShadow: '-16px 0 48px var(--sh18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 36 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <h2 id="dr-h" className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.merchant}</h2>
            <span className={`tag ${STATUS_CLS[r.review_status]}`}>{STATUS_TXT[r.review_status]}</span>
          </div>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 2, marginRight: -8 }}>
            <button type="button" aria-label="이전 영수증" disabled={!prev} onClick={prev} style={{ ...navBtn, color: prev ? 'var(--ink-2)' : 'var(--ink-5)' }}><ChevronLeft {...ic} /></button>
            <span className="muted" style={{ padding: '0 2px', fontSize: 13, lineHeight: '20px' }}>{pos}</span>
            <button type="button" aria-label="다음 영수증" disabled={!next} onClick={next} style={{ ...navBtn, color: next ? 'var(--ink-2)' : 'var(--ink-5)' }}><ChevronRight {...ic} /></button>
            <button type="button" aria-label="닫기" onClick={close} style={{ ...navBtn, marginLeft: 4, color: 'var(--ink-2)' }}><X {...ic} /></button>
          </div>
        </div>
        <div className="muted" style={{ marginTop: 4, fontSize: 13, lineHeight: '20px' }}>수정은 휴대폰에서 할 수 있습니다</div>
        <div style={{ display: 'grid', gridTemplateColumns: '200px minmax(0, 1fr)', gap: 24, alignItems: 'start', marginTop: 20 }}>
          <Photo path={r.image_path} width={200} />
          <div>
            <dl style={{ margin: 0, display: 'grid', gap: 8 }}>
              <Row k="총 결제금액" v={`${won(r.amount)}원`} />
              <Row k="과세 공급가액" v={`${won(r.supply ?? 0)}원`} />
              <Row k="면세 물품가액" v={`${won(r.exempt ?? 0)}원`} />
              {(r.other ?? 0) > 0 && <Row k="기타 (봉투 등)" v={`${won(r.other)}원`} />}
              <Row k="부가세" v={`${won(r.vat ?? 0)}원`} />
            </dl>
            <hr className="hr" style={{ margin: '12px 0' }} />
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink)' }}>비용처리</span>
              <span style={{ fontSize: 18, lineHeight: '26px', fontWeight: 600, color: 'var(--ink)' }}>{won(r.expense_amount)}원</span>
            </div>
            <Calc style={{ marginTop: 6, justifyContent: 'flex-end' }} ok={parts === r.amount}
              text={`${won(r.supply ?? 0)} + ${won(r.vat ?? 0)} + ${won((r.exempt ?? 0) + (r.other ?? 0))} = ${won(parts)}`} />
            <hr className="hr" style={{ margin: '16px 0' }} />
            <dl style={{ margin: 0, display: 'grid', gap: 12 }}>
              <Field k="결제일시">{day(r.used_at)}{r.used_time && ` ${r.used_time.slice(0, 5)}`}</Field>
              <Field k="사업자등록번호">{r.biz_no
                ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="mono">{formatBizNo(r.biz_no)}</span>
                    {isValidBizNo(r.biz_no) ? <span className="st s-ok" style={{ fontSize: 13 }}>국세청 형식 맞음</span> : <span className="st s-bad" style={{ fontSize: 13 }}>검증번호 틀림</span>}</span>
                : <span className="muted">없음</span>}</Field>
              {r.approval_no && <Field k="승인번호"><span className="mono">{r.approval_no}</span></Field>}
              <Field k="계정과목 › 세목">{r.account ?? '미분류'}{r.sub_account && ` › ${r.sub_account}`}</Field>
              <Field k="프로젝트">{r.project_code ? <><span className="mono">{r.project_code}</span> {project}</> : '공통'}</Field>
              {r.purpose && <Field k="사용 목적">{r.purpose}</Field>}
            </dl>
          </div>
        </div>
        <hr className="hr" style={{ margin: '24px 0 20px' }} />
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <h3 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>동반 인원</h3>
          {r.companion_count > 0 && <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>본인 포함 {people}명, 1인당 {won(Math.round(r.amount / people))}원</span>}
        </div>
        {r.companions.length === 0
          ? <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>혼자 사용</p>
          : <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              {r.companions.map((c, i) => (
                <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span aria-hidden="true" style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '50%', fontSize: 12, lineHeight: '16px', fontWeight: 600, ...(c.external ? { background: 'var(--surface)', boxShadow: 'inset 0 0 0 1px var(--line16)', color: 'var(--ink-3)' } : { background: 'var(--sel)', color: 'var(--brand-ink)' }) }}>{c.name.slice(-2)}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, lineHeight: '20px', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                    <span className="muted" style={{ display: 'block', fontSize: 12, lineHeight: '16px' }}>{c.external ? `외부 ${c.company ?? ''}` : c.dept}</span>
                  </span>
                </li>
              ))}
            </ul>}
        <hr className="hr" style={{ margin: '20px 0' }} />
        <h3 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>처리 기록</h3>
        <ol style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 10 }}>
          <Log text="휴대폰으로 등록" at={r.created_at} />
          {r.confirmed_at && <Log text="자동 인식 결과 확인" at={r.confirmed_at} />}
          {r.reviewed_at
            ? <Log text={r.review_status === '반려' ? `재무회계팀 반려${r.review_note ? `: ${r.review_note}` : ''}` : r.review_status === '확인' ? '재무회계팀 확인' : '재무회계팀 검토 대기로 되돌림'} at={r.reviewed_at} cls={STATUS_CLS[r.review_status]} />
            : <li style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, lineHeight: '20px' }}><span aria-hidden="true" style={{ flex: 'none', width: 8, height: 8, borderRadius: '50%', background: 'var(--surface)', boxShadow: 'inset 0 0 0 1.5px var(--line-strong)' }} /><span style={{ flex: 1, color: 'var(--ink-3)' }}>재무회계팀 검토 전</span></li>}
        </ol>
      </aside>
    </>
  );
}

const Log = ({ text, at, cls = 's-info' }: { text: string; at: string; cls?: string }) => (
  <li style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, lineHeight: '20px' }}>
    <span aria-hidden="true" className={cls} style={{ flex: 'none', width: 8, height: 8, borderRadius: '50%', background: 'currentColor' }} />
    <span style={{ flex: 1, color: 'var(--ink)' }}>{text}</span>
    <span className="muted" style={{ fontSize: 13 }}>{stamp(at)}</span>
  </li>
);
