import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { won } from '../../lib/fmt';
import { latestMonth, stamp, useTick } from '../w/Records';
import { isFlagged } from './Receipts';
import { useMatch } from '../../lib/match';

const ic = { size: 18, strokeWidth: 1.5 };
interface Run { id: string; stage: string; status: string; counts: Record<string, number> | null; model: string | null; created_at: string }
const RUN_STATUS: Record<string, string> = { uploaded: '올림', recognizing: '인식 중', done: '완료', failed: '실패' };
const sum = (rs: MobileReceipt[]) => rs.reduce((a, r) => a + r.amount, 0);
const dtS = { fontSize: 13, lineHeight: '18px' } as const;
const ddS = { margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap' } as const;

export default function Page() {
  const uid = useSession().session?.user.id; // 데모 링크는 로그인보다 화면이 먼저 뜬다: 로그인 뒤 읽어야 RLS를 통과한다
  const [all, setAll] = useState<MobileReceipt[] | null>(null);
  const month = latestMonth(all), mo = Number(month.slice(5));
  const [run, setRun] = useState<Run | null>(null);
  const match = useMatch();
  const m = match.out?.stats;

  const tick = useTick();
  useEffect(() => {
    if (!uid) return;
    supabase.from('mobile_receipts').select('*').then(({ data }) => setAll((data ?? []) as MobileReceipt[]));
    supabase.from('verification_runs').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => setRun(data as Run | null));
  }, [uid, tick]);

  const as = all ?? [];
  const pending = as.filter((r) => r.review_status === '대기'), rejected = as.filter((r) => r.review_status === '반려');
  const flagged = pending.filter(isFlagged);
  // 전표 불일치: 금액이나 날짜가 전표와 다른 앱 영수증
  const byId = new Map((match.rows ?? []).map((r) => [r.id, r]));
  const badRows = (match.out?.result.findings ?? []).filter((f) => f.kind === 'receipt' && f.paymentId && f.verdict === '불일치').map((f) => byId.get(f.receiptId!)).filter((r): r is MobileReceipt => !!r);
  const badOpen = badRows.filter((r) => r.review_status === '대기').length;

  const rs = as.filter((r) => r.used_at.startsWith(month));
  const total = sum(rs), expense = rs.reduce((a, r) => a + r.expense_amount, 0);
  const by = { 확인: 0, 대기: 0, 반려: 0 };
  rs.forEach((r) => by[r.review_status]++);
  const pct = (n: number) => (rs.length ? `${Math.round((n / rs.length) * 100)}%` : '0%');
  const group = (k: 'dept' | 'account') => {
    const g = new Map<string, number>();
    rs.forEach((r) => { const key = r[k] ?? '미분류'; g.set(key, (g.get(key) ?? 0) + r.amount); });
    return [...g].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };

  const segs = [
    { n: by.확인, label: '확인', bg: 'var(--brand)', color: 'var(--on-fill)' },
    { n: by.대기, label: '대기', bg: 'var(--sel)', color: 'var(--ink-2)' },
    { n: by.반려, label: '반려', bg: 'var(--bad-bg)', color: 'var(--bad-ink)' },
  ];
  const kpis = [
    { k: '확인 대기', to: '/admin/receipts?month=all&status=대기', n: all && pending.length, amt: all && sum(pending), sub: '확인 또는 반려', c: 'var(--ink)' },
    { k: '전표 불일치', to: '/admin/match?tab=불일치', n: match.out && badRows.length, amt: match.out && sum(badRows), sub: match.out ? `그중 검토 대기 ${badOpen}건` : '', c: 'var(--bad-ink)' },
    { k: '반려', to: '/admin/receipts?month=all&status=반려', n: all && rejected.length, amt: all && sum(rejected), sub: '사원 수정 기다림', c: 'var(--bad-ink)' },
    { k: 'AI 확인 표시', to: '/admin/receipts?month=all&status=대기&flag=ai', n: all && flagged.length, amt: all && sum(flagged), sub: '사업자번호, 금액, 부가세 이상', c: 'var(--warn-ink)' },
  ];

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>현황</h1>

        <section aria-label="처리할 일" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16 }}>
          {kpis.map((x) => (
            <Link key={x.k} to={x.to} className="panel" aria-busy={x.n == null} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--ink-2)' }}>
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 14, lineHeight: '20px', fontWeight: 600, color: 'var(--ink)' }}>{x.k}<span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...ic} /></span></span>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 32, lineHeight: '40px', fontWeight: 650, color: x.n ? x.c : 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{x.n ?? ''}</span>
                {x.n != null ? <span className="muted" style={{ fontSize: 14 }}>건</span> : <span className="muted" style={{ fontSize: 14 }}>불러오는 중</span>}
              </span>
              <span style={{ fontSize: 15, lineHeight: '22px', fontWeight: 600, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{x.amt != null ? `${won(x.amt)}원` : ''}</span>
              <span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{x.sub}</span>
            </Link>
          ))}
        </section>

        <section className="panel" aria-labelledby="h-match" style={{ padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
            <h2 id="h-match" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>ERP 전표 대조</h2>
            <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{m ? `앱 영수증 ${m.receipts}건, 전표 결제 ${m.payments}건, 증빙률 ${Math.round(m.coverage * 1000) / 10}%` : match.err || 'ERP 전표를 불러오는 중'}</span>
          </div>
          {m && (
            <dl style={{ margin: 0, display: 'flex', flexShrink: 0 }}>
              {([['일치율', `${Math.round(m.rate * 1000) / 10}%`, 'var(--ink)', '일치'], ['불일치', m.bad, 'var(--bad-ink)', '불일치'], ['확인 필요', m.check, 'var(--warn-ink)', '확인 필요'], ['앱에만', m.appOnly, 'var(--ink)', '앱에만'], ['전표에만', m.erpOnly, 'var(--ink)', '전표에만']] as const).map(([k, v, c, tab], i) => (
                <Link key={k} to={`/admin/match?tab=${tab}`} style={{ display: 'block', whiteSpace: 'nowrap', ...(i ? { padding: '0 16px', borderLeft: '1px solid var(--line08)' } : { paddingRight: 16 }) }}>
                  <dt className="muted" style={dtS}>{k}</dt>
                  <dd style={{ ...ddS, color: c, fontVariantNumeric: 'tabular-nums' }}>{v}</dd>
                </Link>
              ))}
            </dl>
          )}
          <Link className="btn line" to="/admin/match" style={{ flexShrink: 0 }}>전표 대조<ChevronRight {...ic} /></Link>
        </section>

        <section className="panel" aria-labelledby="h-sum" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 id="h-sum" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>{mo}월 사원 영수증</h2>
            <Link to={`/admin/receipts?month=${month}`} style={{ fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>목록 보기</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <dl style={{ margin: 0, display: 'flex', alignItems: 'flex-end' }}>
              <div style={{ paddingRight: 32 }}>
                <dt className="muted" style={dtS}>건수</dt>
                <dd style={ddS}>{all ? `${rs.length}건` : ''}</dd>
              </div>
              <div style={{ padding: '0 32px', borderLeft: '1px solid var(--line08)' }}>
                <dt className="muted" style={dtS}>결제금액</dt>
                <dd style={ddS}>{all ? `${won(total)}원` : ''}</dd>
              </div>
              <div style={{ paddingLeft: 32, borderLeft: '1px solid var(--line08)' }}>
                <dt className="muted" style={dtS}>비용처리</dt>
                <dd style={ddS}>{all ? `${won(expense)}원` : ''}</dd>
              </div>
            </dl>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div role="img" aria-label={`${rs.length}건 중 확인 ${by.확인}, 대기 ${by.대기}, 반려 ${by.반려}`} style={{ display: 'flex', gap: 2, height: 32, borderRadius: 4, background: rs.length ? undefined : 'var(--sel)' }}>
                {segs.filter((s) => s.n > 0).map((s) => (
                  <div key={s.label} style={{ flex: `${s.n} 1 0%`, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4, background: s.bg, color: s.color, fontSize: 13, lineHeight: '18px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden' }}>{s.n}</div>
                ))}
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', gap: 24, fontSize: 13, lineHeight: '18px' }}>
                {segs.map((s) => (
                  <li key={s.label}><Link to={`/admin/receipts?month=${month}&status=${s.label}`} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink-2)' }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: s.bg, boxShadow: 'inset 0 0 0 1px var(--line12)' }} />{s.label} {s.n}건 <span className="muted">{pct(s.n)}</span>
                  </Link></li>
                ))}
              </ul>
            </div>
          </div>
          <hr className="hr" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
            <Bars title="부서별" more="/admin/region" items={group('dept')} to={(k) => `/admin/receipts?month=${month}&dept=${encodeURIComponent(k)}`} />
            <Bars title="계정별" more={`/admin/receipts?month=${month}`} items={group('account')} />
          </div>
        </section>

        <section className="panel" aria-labelledby="h-run" style={{ padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 id="h-run" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>최근 전표 비교</h2>
            <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{run ? `${stamp(run.created_at)} ${run.stage} 단계 ${RUN_STATUS[run.status] ?? run.status}${run.model ? ` (${run.model})` : ''}` : '실행한 비교 없음'}</span>
          </div>
          {run?.counts && (
            <dl style={{ margin: 0, display: 'flex' }}>
              {([['일치', 'var(--ink)'], ['불일치', 'var(--bad-ink)'], ['확인 필요', 'var(--warn-ink)']] as const).map(([k, c], i) => (
                <div key={k} style={i ? { padding: '0 24px', borderLeft: '1px solid var(--line08)' } : { paddingRight: 24 }}>
                  <dt className="muted" style={dtS}>{k}</dt>
                  <dd style={{ ...ddS, color: c }}>{run.counts![k] ?? 0}</dd>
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

function Bars({ title, more, items, to }: { title: string; more: string; items: [string, number][]; to?: (k: string) => string }) {
  const max = items[0]?.[1] || 1;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '0 0 12px' }}>
        <h3 className="ttl" style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}>{title}</h3>
        <Link to={more} style={{ fontSize: 13, lineHeight: '20px', fontWeight: 600 }}>자세히</Link>
      </div>
      {items.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>이번 달 기록 없음</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: '20px' }}>
        {items.map(([k, v]) => {
          const body = (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ink-2)' }}>{k}</span><span style={{ fontWeight: 600, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{won(v)}원</span></div>
              <div style={{ height: 4, marginTop: 4, borderRadius: 1, background: 'var(--accent-2)', width: `${(v / max) * 100}%` }} />
            </>
          );
          return <li key={k}>{to ? <Link to={to(k)} style={{ display: 'block' }}>{body}</Link> : body}</li>;
        })}
      </ul>
    </div>
  );
}
