import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { supabase } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { won } from '../../lib/fmt';
import { Back, I, Initial, MonthNav, localDay, monthRange, nextPayment, shiftMonth, useLoad, useMine, whenLabel } from './ui';

type Daily = { day: string; total: number };
type ByAcct = { account: string; total: number; receipt_count: number };

/** 날짜별 누적 (1일부터 upto일까지) */
function cumulative(rows: Daily[], ym: string, upto: number) {
  const byDay = new Map(rows.filter((r) => r.day.startsWith(ym)).map((r) => [Number(r.day.slice(8)), Number(r.total)]));
  let acc = 0;
  return Array.from({ length: upto }, (_, i) => (acc += byDay.get(i + 1) ?? 0));
}

export default function Spend() {
  const { session } = useSession();
  const uid = session?.user.id;
  const today = localDay();
  const [ym, setYm] = useState(today.slice(0, 7));
  const prevYm = shiftMonth(ym, -1);
  const { last, m } = monthRange(ym);
  const isCur = ym === today.slice(0, 7);
  const upto = isCur ? Number(today.slice(8)) : last;

  const [daily] = useLoad(async () => {
    if (!uid) return [] as Daily[];
    const { data } = await supabase.from('daily_spending').select('day, total').eq('owner_id', uid).gte('day', `${prevYm}-01`).lte('day', monthRange(ym).to);
    return (data ?? []) as Daily[];
  }, [uid, ym]);
  const [accts] = useLoad(async () => {
    if (!uid) return [] as ByAcct[];
    const { data } = await supabase.from('monthly_spending').select('account, total, receipt_count').eq('owner_id', uid).eq('month', `${ym}-01`).order('total', { ascending: false });
    return (data ?? []) as ByAcct[];
  }, [uid, ym]);
  const [subs] = useLoad(async () => {
    if (!uid) return null;
    const { data } = await supabase.from('subscriptions').select('amount, cycle').eq('owner_id', uid).eq('active', true);
    const monthly = (data ?? []).reduce((s, r) => s + (r.cycle === 'yearly' ? Math.round(r.amount / 12) : r.amount), 0);
    return { monthly, next: await nextPayment(uid) };
  }, [uid]);
  const [rows] = useMine((q) => q.gte('used_at', `${shiftMonth(ym, -1)}-01`).lte('used_at', monthRange(ym).to), [ym]);

  const curLine = cumulative(daily ?? [], ym, upto);
  const prevDays = monthRange(prevYm).last;
  const prevLine = cumulative(daily ?? [], prevYm, Math.min(upto, prevDays));
  const total = curLine.at(-1) ?? 0, prevTotal = prevLine.at(-1) ?? 0;
  const diff = total - prevTotal;

  // 차트 좌표: x는 1일~말일, y는 두 선 중 큰 값 기준
  const W = 300, H = 132, x0 = 4, y0 = 140;
  const max = Math.max(total, prevTotal, 1);
  const px = (i: number) => x0 + (i * W) / Math.max(last - 1, 1);
  const py = (v: number) => y0 - (v / max) * H;
  const pts = (a: number[]) => a.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  const xEnd = px(upto - 1);

  const acctTotal = (accts ?? []).reduce((s, a) => s + Number(a.total), 0) || 1;

  // 자주 쓴 곳: 지난달~이번 달 가맹점별 횟수
  const places = [...(rows ?? []).reduce((mp, r) => {
    const k = r.merchant_name_ko || r.merchant, v = mp.get(k) ?? { n: 0, sum: 0 };
    return mp.set(k, { n: v.n + 1, sum: v.sum + r.amount });
  }, new Map<string, { n: number; sum: number }>())].sort((a, b) => b[1].n - a[1].n || b[1].sum - a[1].sum).slice(0, 3);

  return (
    <MobileShell>
      <div style={{ padding: '44px 20px 24px' }}>
        <Back to="/m" label="홈으로"><h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>{m}월 사용 금액</h1></Back>

        <div style={{ display: 'flex', alignItems: 'center', height: 36, margin: '12px 0 0 -10px' }}><MonthNav ym={ym} set={setYm} /></div>

        <section aria-label={`${m}월 결제 금액`} style={{ marginTop: 8 }}>
          <div className="ttl" style={{ fontSize: 32, lineHeight: '40px', letterSpacing: '-0.02em' }}>{daily ? `${won(total)}원` : ''}</div>
          {daily && (
            <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0 0', fontSize: 14, lineHeight: '20px' }}>
              {diff <= 0 ? <TrendingDown {...I} /> : <TrendingUp {...I} />}
              {diff === 0 ? `지난달 ${isCur ? '이맘때와' : '와'} 같습니다` : `지난달 ${isCur ? '이맘때' : ''}보다 ${won(Math.abs(diff))}원 ${diff < 0 ? '적게' : '더'} 사용했습니다`}
            </p>
          )}
        </section>

        <section className="panel" aria-label="날짜별 누적 사용 금액" style={{ marginTop: 20, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 13, lineHeight: '18px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-2)' }}><span aria-hidden="true" style={{ width: 16, height: 2, borderRadius: 2, background: 'var(--c1)' }} />{m}월</span>
            <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 16, height: 0, borderTop: '2px dashed var(--ink-5)' }} />{Number(prevYm.slice(5))}월 같은 기간</span>
          </div>
          <svg width="100%" height="168" viewBox="0 0 310 168" role="img" aria-label={`${m}월 ${upto}일까지 누적 ${won(total)}원, ${Number(prevYm.slice(5))}월 같은 기간 ${won(prevTotal)}원`} style={{ display: 'block', marginTop: 12, overflow: 'visible' }}>
            <line x1={x0} y1={y0} x2={x0 + W} y2={y0} style={{ stroke: 'var(--line12)', strokeWidth: 1 }} />
            {isCur && <line x1={xEnd} y1="8" x2={xEnd} y2={y0} style={{ stroke: 'var(--line16)', strokeWidth: 1, strokeDasharray: '2 3' }} />}
            <polyline points={pts(prevLine)} style={{ fill: 'none', stroke: 'var(--ink-5)', strokeWidth: 1.5, strokeDasharray: '4 4', strokeLinejoin: 'round', strokeLinecap: 'round' }} />
            <polygon points={`${x0},${y0} ${pts(curLine)} ${xEnd},${y0}`} style={{ fill: 'var(--c1)', fillOpacity: 0.08 }} />
            <polyline points={pts(curLine)} style={{ fill: 'none', stroke: 'var(--c1)', strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
            <circle cx={px(prevLine.length - 1)} cy={py(prevTotal)} r="3" style={{ fill: 'var(--ink-5)' }} />
            <circle cx={xEnd} cy={py(total)} r="4" style={{ fill: 'var(--c1)' }} />
            {(() => {
              // 두 라벨이 겹치지 않게, 오른쪽에 공간이 없으면 왼쪽으로
              const right = xEnd < 230, ax = right ? xEnd + 10 : xEnd - 10, anchor = right ? 'start' : 'end';
              let yc = py(total) + 5, yp = py(prevTotal) + 5;
              if (Math.abs(yc - yp) < 16) { if (yc <= yp) yp = yc + 16; else yc = yp + 16; }
              return (<>
                <text x={ax} y={yp} textAnchor={anchor} style={{ fill: 'var(--ink-3)', fontSize: 12, fontWeight: 500 }}>{won(prevTotal)}원</text>
                <text x={ax} y={yc} textAnchor={anchor} style={{ fill: 'var(--brand-ink)', fontSize: 13, fontWeight: 600 }}>{won(total)}원</text>
              </>);
            })()}
            <g className="mono" style={{ fontSize: 11 }}>
              <text x={x0} y="162" style={{ fill: 'var(--ink-3)' }}>{m}.1</text>
              {isCur && upto > 3 && upto < last - 3 && <text x={xEnd} y="162" textAnchor="middle" style={{ fill: 'var(--ink-2)' }}>{m}.{upto}</text>}
              <text x={x0 + W} y="162" textAnchor="end" style={{ fill: 'var(--ink-3)' }}>{m}.{last}</text>
            </g>
          </svg>
        </section>

        <section className="panel" aria-labelledby="cat-t" style={{ marginTop: 16, padding: 20 }}>
          <h2 id="cat-t" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>계정별</h2>
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 16, listStyle: 'none', margin: '16px 0 0', padding: 0 }}>
            {(accts ?? []).map((a) => {
              const p = (Number(a.total) / acctTotal) * 100;
              return (
                <li key={a.account}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 14, lineHeight: '20px' }}>
                    <span style={{ fontWeight: 500, color: 'var(--ink)' }}>{a.account}</span><span className="muted" style={{ fontSize: 13 }}>{a.receipt_count}건</span>
                    <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>{Math.round(p)}%</span>
                    <span style={{ width: 88, textAlign: 'right', fontWeight: 500, color: 'var(--ink)' }}>{won(Number(a.total))}원</span>
                  </div>
                  <div style={{ height: 4, marginTop: 8, borderRadius: 2, background: 'var(--sel)' }}><div style={{ width: `${p.toFixed(1)}%`, height: 4, borderRadius: 2, background: 'var(--c1)' }} /></div>
                </li>
              );
            })}
            {accts && !accts.length && <li className="muted" style={{ fontSize: 14 }}>이번 달 기록이 없습니다</li>}
          </ul>
        </section>

        <Link to="/m/subs" className="panel" aria-labelledby="sub-t" style={{ display: 'block', marginTop: 16, padding: '0 20px', color: 'inherit' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 56 }}>
            <h2 id="sub-t" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>매달 나가는 결제</h2>
            <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 14, lineHeight: '20px' }}>{subs?.monthly ? `월 ${won(subs.monthly)}원` : ''}<ChevronRight {...I} /></span>
          </div>
          {subs?.next && (<>
            <div className="hr" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 72 }}>
              <Initial s={subs.next.name} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subs.next.name}</span>
                <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{whenLabel(subs.next.date)} 결제 예정</span>
              </span>
              <span style={{ flex: 'none', fontWeight: 600, color: 'var(--ink)' }}>{won(subs.next.amount)}원</span>
            </div>
          </>)}
        </Link>

        {places.length > 0 && (
          <section className="panel" aria-labelledby="place-t" style={{ marginTop: 16, padding: '20px 20px 4px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <h2 id="place-t" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>자주 쓴 곳</h2>
              <span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{Number(prevYm.slice(5))}월~{m}월</span>
            </div>
            <ol style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
              {places.map(([name, v], i) => (
                <li key={name} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 60, borderTop: i ? '1px solid var(--line08)' : undefined }}>
                  <span className="mono muted" style={{ flex: 'none', width: 16, fontSize: 14, lineHeight: '20px' }}>{i + 1}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                    <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{v.n}번</span>
                  </span>
                  <span style={{ flex: 'none', fontWeight: 500, color: 'var(--ink)' }}>{won(v.sum)}원</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <Link to="/m/monthly" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2, height: 48, marginTop: 16, fontSize: 15, lineHeight: '22px', fontWeight: 600 }}>월말 정리로 가기<ChevronRight {...I} /></Link>
      </div>
    </MobileShell>
  );
}
