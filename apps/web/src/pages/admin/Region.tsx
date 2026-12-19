import { useEffect, useMemo, useState } from 'react';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { supabase } from '../../lib/supabase';
import { won } from '../../lib/fmt';
import { useSession } from '../../lib/session';
import { monthRange, thisMonth } from '../w/Records';

interface Cell { dept: string; city: string; receipt_count: number; total: number }
const UNKNOWN = '지역 미상';
const grid4 = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 48px 104px 52px', gap: 12 } as const;

/** [key, 건수, 합계] 를 합계 큰 순으로 */
function roll(cells: Cell[], key: 'dept' | 'city') {
  const m = new Map<string, [number, number]>();
  cells.forEach((c) => { const v = m.get(c[key]) ?? [0, 0]; m.set(c[key], [v[0] + Number(c.receipt_count), v[1] + Number(c.total)]); });
  return [...m].map(([k, [n, t]]) => ({ k, n, t })).sort((a, b) => b.t - a.t);
}

export default function Page() {
  const [month, setMonth] = useState(thisMonth());
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [dept, setDept] = useState('');

  const uid = useSession().session?.user.id; // 데모 링크는 로그인보다 화면이 먼저 뜬다
  useEffect(() => {
    if (!uid || !/^\d{4}-\d{2}$/.test(month)) return;
    supabase.from('spending_by_city').select('dept, city, receipt_count, total').eq('month', monthRange(month)[0])
      .then(({ data }) => setCells((data ?? []) as Cell[]));
  }, [month, uid]);

  const all = cells ?? [];
  const depts = useMemo(() => roll(all, 'dept'), [all]);
  const cityCols = useMemo(() => roll(all, 'city').filter((c) => c.k !== UNKNOWN).slice(0, 6).map((c) => c.k), [all]);
  const scoped = dept ? all.filter((c) => c.dept === dept) : all;
  const cities = roll(scoped, 'city');
  const known = cities.filter((c) => c.k !== UNKNOWN), unknown = cities.find((c) => c.k === UNKNOWN);
  const sumT = cities.reduce((a, c) => a + c.t, 0), sumN = cities.reduce((a, c) => a + c.n, 0);
  const max = known[0]?.t || 1;
  const share = (t: number) => (sumT ? `${((t / sumT) * 100).toFixed(1)}%` : '0%');
  const cell = (d: string, city: string) => all.filter((c) => c.dept === d && c.city === city).reduce((a, c) => a + Number(c.total), 0);
  const rest = (d: string) => all.filter((c) => c.dept === d && !cityCols.includes(c.city)).reduce((a, c) => a + Number(c.total), 0);
  const mo = Number(month.slice(5));

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <h1 style={{ margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 600, color: 'var(--ink)' }}>사용 지역</h1>
          <input type="month" className="inp" aria-label="결제 월" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 180 }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 424px', gap: 24, alignItems: 'start' }}>
          <section className="panel" aria-labelledby="dept-t" style={{ overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '18px 24px' }}>
              <h2 id="dept-t" style={{ margin: 0, fontSize: 16, lineHeight: '24px', fontWeight: 600, color: 'var(--ink)' }}>부서별 사용 지역</h2>
              {dept && <button type="button" className="btn line" onClick={() => setDept('')}>전체 부서 보기</button>}
            </div>
            <div style={{ overflowX: 'auto', borderTop: '1px solid var(--line08)' }}>
              <table className="tbl" style={{ fontSize: 14 }}>
                <thead><tr>
                  <th scope="col">부서</th>
                  <th scope="col" className="num">건수</th>
                  {cityCols.map((c) => <th key={c} scope="col" className="num">{c}</th>)}
                  <th scope="col" className="num">그 밖</th>
                  <th scope="col" className="num">합계 (원)</th>
                </tr></thead>
                <tbody>
                  {cells && depts.length === 0 && <tr><td colSpan={cityCols.length + 4} className="muted" style={{ textAlign: 'center', padding: 40 }}>{mo}월 기록이 없습니다</td></tr>}
                  {depts.map((d) => (
                    <tr key={d.k} aria-selected={dept === d.k} onClick={() => setDept(dept === d.k ? '' : d.k)} style={{ cursor: 'pointer' }}>
                      <td style={{ fontWeight: 500, color: 'var(--ink)' }}>{d.k}</td>
                      <td className="num">{d.n}</td>
                      {cityCols.map((c) => { const v = cell(d.k, c); return <td key={c} className={v ? 'num' : 'num muted'}>{v ? won(v) : '0'}</td>; })}
                      <td className={rest(d.k) ? 'num' : 'num muted'}>{won(rest(d.k))}</td>
                      <td className="num" style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(d.t)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel" aria-labelledby="rank-t" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 id="rank-t" style={{ margin: 0, fontSize: 16, lineHeight: '24px', fontWeight: 600, color: 'var(--ink)' }}>시별 결제{dept && <span className="muted" style={{ fontWeight: 400 }}> {dept}</span>}</h2>
            <div className="muted" style={{ ...grid4, paddingBottom: 8, borderBottom: '1px solid var(--line08)', fontSize: 12, lineHeight: '16px' }}>
              <span>시</span><span style={{ textAlign: 'right' }}>건</span><span style={{ textAlign: 'right' }}>결제금액 (원)</span><span style={{ textAlign: 'right' }}>비중</span>
            </div>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14, lineHeight: '20px' }}>
              {known.map((c, i) => (
                <li key={c.k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={grid4}>
                    <span style={{ fontWeight: i ? 400 : 600, color: 'var(--ink)' }}>{c.k}</span>
                    <span style={{ textAlign: 'right' }}>{c.n}</span>
                    <span style={{ textAlign: 'right', fontWeight: i ? 400 : 600, color: 'var(--ink)' }}>{won(c.t)}</span>
                    <span className={i ? 'muted' : undefined} style={{ textAlign: 'right', color: i ? undefined : 'var(--ink)' }}>{share(c.t)}</span>
                  </div>
                  <span style={{ display: 'block', width: `${(c.t / max) * 100}%`, height: 6, borderRadius: 2, background: i ? 'var(--ink-5)' : 'var(--brand)' }} />
                </li>
              ))}
              {unknown && (
                <li style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: known.length ? 14 : 0, borderTop: known.length ? '1px solid var(--line08)' : 0 }}>
                  <div style={grid4}><span className="muted">{UNKNOWN}</span><span style={{ textAlign: 'right' }}>{unknown.n}</span><span style={{ textAlign: 'right', color: 'var(--ink)' }}>{won(unknown.t)}</span><span className="muted" style={{ textAlign: 'right' }}>{share(unknown.t)}</span></div>
                  <span style={{ display: 'block', width: `${(unknown.t / max) * 100}%`, height: 6, borderRadius: 2, background: 'var(--track)' }} />
                </li>
              )}
            </ol>
            {cities.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 12, borderTop: '1px solid var(--line08)' }}>
                <span style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>합계 {sumN}건, {won(sumT)}원</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </WebShell>
  );
}
