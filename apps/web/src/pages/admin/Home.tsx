import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { won } from '../../lib/fmt';
import { monthRange, thisMonth, stamp } from '../w/Records';
import { analyze } from './Receipts';
import { useMatch } from '../../lib/match';

const ic = { size: 18, strokeWidth: 1.5 };
interface Spend { dept: string; account: string; receipt_count: number; total: number }
interface Run { id: string; stage: string; status: string; counts: Record<string, number> | null; model: string | null; created_at: string }
const RUN_STATUS: Record<string, string> = { uploaded: '올림', recognizing: '인식 중', done: '완료', failed: '실패' };

export default function Page() {
  const month = thisMonth(), mo = Number(month.slice(5));
  const [rows, setRows] = useState<MobileReceipt[] | null>(null);
  const [spend, setSpend] = useState<Spend[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const m = useMatch().out?.stats;

  useEffect(() => {
    const [from, to] = monthRange(month);
    supabase.from('mobile_receipts').select('*').gte('used_at', from).lt('used_at', to).then(({ data }) => setRows((data ?? []) as MobileReceipt[]));
    supabase.from('monthly_spending').select('dept, account, receipt_count, total').eq('month', from).then(({ data }) => setSpend((data ?? []) as Spend[]));
    supabase.from('verification_runs').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => setRun(data as Run | null));
  }, [month]);

  const rs = rows ?? [];
  const total = rs.reduce((a, r) => a + r.amount, 0), expense = rs.reduce((a, r) => a + r.expense_amount, 0);
  const by = { 확인: 0, 대기: 0, 반려: 0 };
  rs.forEach((r) => by[r.review_status]++);
  const flagged = rs.filter((r) => (r.ai_checks?.length ?? 0) > 0 || analyze(r).some((c) => c.cls === 's-bad')).length;
  const pct = (n: number) => (rs.length ? `${Math.round((n / rs.length) * 100)}%` : '0%');

  const group = (k: 'dept' | 'account') => {
    const m = new Map<string, number>();
    spend.forEach((s) => m.set(s[k], (m.get(s[k]) ?? 0) + Number(s.total)));
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const depts = group('dept'), accounts = group('account');

  const segs = [
    { n: by.확인, label: '확인', bg: 'var(--brand)', color: 'var(--on-fill)', key: 'var(--brand)' },
    { n: by.대기, label: '대기', bg: 'var(--sel)', color: 'var(--ink-2)', key: 'var(--sel)' },
    { n: by.반려, label: '반려', bg: 'var(--bad-bg)', color: 'var(--bad-ink)', key: 'var(--bad-bg)' },
  ];

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>{mo}월 현황</h1>
          <Link className="btn pri" to="/admin/receipts?status=대기">검토 대기 {by.대기}건 보기</Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 24 }}>
          <section className="panel" aria-labelledby="h-sum" style={{ gridColumn: 'span 8', padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 id="h-sum" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>사원 영수증</h2>
              <Link to="/admin/receipts" style={{ fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>전체 보기</Link>
            </div>
            <dl style={{ margin: 0, display: 'flex', alignItems: 'flex-end' }}>
              <div style={{ paddingRight: 32 }}>
                <dt className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>건수</dt>
                <dd style={{ margin: '2px 0 0', display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 28, lineHeight: '36px', fontWeight: 600, color: 'var(--ink)' }}>{rs.length}</span><span className="muted" style={{ fontSize: 14 }}>건</span></dd>
              </div>
              <div style={{ padding: '0 32px', borderLeft: '1px solid var(--line08)' }}>
                <dt className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>결제금액</dt>
                <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)' }}>{won(total)}원</dd>
              </div>
              <div style={{ paddingLeft: 32, borderLeft: '1px solid var(--line08)' }}>
                <dt className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>비용처리</dt>
                <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)' }}>{won(expense)}원</dd>
              </div>
            </dl>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div role="img" aria-label={`${rs.length}건 중 확인 ${by.확인}, 대기 ${by.대기}, 반려 ${by.반려}`} style={{ display: 'flex', gap: 2, height: 40, borderRadius: 4, background: rs.length ? undefined : 'var(--sel)' }}>
                {segs.filter((s) => s.n > 0).map((s, i) => (
                  <div key={s.label} style={{ flex: `${s.n} 1 0%`, display: 'flex', alignItems: 'center', justifyContent: i === 0 ? 'flex-start' : 'center', paddingLeft: i === 0 ? 12 : 0, borderRadius: 4, background: s.bg, color: s.color, fontSize: 14, lineHeight: '20px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden' }}>{i === 0 ? `${s.label} ${s.n}` : s.n}</div>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', gap: 24, fontSize: 13, lineHeight: '18px' }}>
                  {segs.map((s) => (
                    <li key={s.label}><Link to={`/admin/receipts?status=${s.label}`} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink-2)' }}>
                      <span style={{ width: 10, height: 10, borderRadius: 2, background: s.key, boxShadow: 'inset 0 0 0 1px var(--line12)' }} />{s.label} <span className="muted">{pct(s.n)}</span>
                    </Link></li>
                  ))}
                </ul>
              </div>
            </div>
            <hr className="hr" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
              <Bars title="부서별" to="/admin/region" items={depts} />
              <Bars title="계정별" to="/admin/receipts" items={accounts} />
            </div>
          </section>

          <section className="panel" aria-labelledby="h-todo" style={{ gridColumn: 'span 4', padding: 24, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 id="h-todo" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>할 일</h2>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              <Todo to="/admin/receipts?status=대기" cls="s-mute" label="검토 대기" sub="확인 또는 반려" n={by.대기} />
              <Todo to="/admin/receipts?flag=ai" cls="s-warn" label="AI 확인 표시" sub="사업자번호, 합계, 부가세" n={flagged} />
              <Todo to="/admin/receipts?status=반려" cls="s-bad" label="반려" sub="사원 수정 기다림" n={by.반려} last />
            </ul>
          </section>
        </div>

        <section className="panel" aria-labelledby="h-match" style={{ padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
            <h2 id="h-match" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>ERP 전표 대조</h2>
            <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{m ? `사원 영수증 ${m.receipts}건, 전표 결제 ${m.payments}건, 증빙률 ${Math.round(m.coverage * 1000) / 10}%` : 'ERP 전표를 불러오는 중'}</span>
          </div>
          {m && (
            <dl style={{ margin: 0, display: 'flex', flexShrink: 0 }}>
              {([['일치율', `${Math.round(m.rate * 1000) / 10}%`, 'var(--ink)'], ['불일치', m.bad, 'var(--bad-ink)'], ['확인 필요', m.check, 'var(--warn-ink)'], ['앱에만', m.appOnly, 'var(--ink)'], ['전표에만', m.erpOnly, 'var(--ink)']] as const).map(([k, v, c], i) => (
                <div key={k} style={{ whiteSpace: 'nowrap', ...(i ? { padding: '0 16px', borderLeft: '1px solid var(--line08)' } : { paddingRight: 16 }) }}>
                  <dt className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{k}</dt>
                  <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: c, fontVariantNumeric: 'tabular-nums' }}>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link className="btn line" to="/admin/match" style={{ flexShrink: 0 }}>전표 대조<ChevronRight {...ic} /></Link>
        </section>

        <section className="panel" aria-labelledby="h-run" style={{ padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 id="h-run" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>최근 전표 비교</h2>
            {run
              ? <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{stamp(run.created_at)} {run.stage} 단계 {RUN_STATUS[run.status] ?? run.status}{run.model && ` (${run.model})`}</span>
              : <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>아직 실행한 비교가 없습니다</span>}
          </div>
          {run?.counts && (
            <dl style={{ margin: 0, display: 'flex' }}>
              {([['일치', 'var(--ink)'], ['불일치', 'var(--bad-ink)'], ['확인 필요', 'var(--warn-ink)']] as const).map(([k, c], i) => (
                <div key={k} style={i ? { padding: '0 24px', borderLeft: '1px solid var(--line08)' } : { paddingRight: 24 }}>
                  <dt className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{k}</dt>
                  <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: c }}>{run.counts![k] ?? 0}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link className="btn line" to="/admin/verify">전표 비교<ChevronRight {...ic} /></Link>
        </section>
      </div>
    </WebShell>
  );
}

function Bars({ title, to, items }: { title: string; to: string; items: [string, number][] }) {
  const max = items[0]?.[1] || 1;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '0 0 12px' }}>
        <h3 className="ttl" style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}>{title}</h3>
        <Link to={to} style={{ fontSize: 13, lineHeight: '20px', fontWeight: 600 }}>자세히</Link>
      </div>
      {items.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>이번 달 기록 없음</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: '20px' }}>
        {items.map(([k, v]) => (
          <li key={k}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span><span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(v)}</span></div>
            <div style={{ height: 4, marginTop: 4, borderRadius: 1, background: 'var(--accent-2)', width: `${(v / max) * 100}%` }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Todo({ to, cls, label, sub, n, last }: { to: string; cls: string; label: string; sub: string; n: number; last?: boolean }) {
  return (
    <li style={last ? undefined : { borderBottom: '1px solid var(--line08)' }}>
      <Link to={to} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', color: 'var(--ink-2)' }}>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span className={`st ${cls}`}>{label}</span><span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{sub}</span></span>
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)' }}>{n}건</span>
        <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...ic} /></span>
      </Link>
    </li>
  );
}
