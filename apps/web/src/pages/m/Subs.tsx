import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { supabase } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { day, won } from '../../lib/fmt';
import { Back, I, Initial, acct, localDay, monthRange, useLoad, whenLabel } from './ui';

type Sub = { id: string; name: string; merchant: string | null; amount: number; cycle: 'monthly' | 'yearly'; next_billing: string | null; account: string | null; sub_account: string | null };
type Cand = { merchant: string; amount: number; months: number; first_used: string; cycle: 'monthly' | 'yearly'; next_expected: string };

const key = (s: string) => s.toLowerCase().replace(/\s|\(주\)|㈜/g, '');
const cycleLabel = (cycle: string, d: string | null) => (d ? (cycle === 'yearly' ? `매년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일` : `매달 ${Number(d.slice(8))}일`) : cycle === 'yearly' ? '매년' : '매달');
const dot = { width: 6, height: 6, borderRadius: '50%' } as const;

export default function Subs() {
  const { session } = useSession();
  const uid = session?.user.id;
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const [subs, reload] = useLoad(async () => {
    if (!uid) return [] as Sub[];
    const { data } = await supabase.from('subscriptions').select('*').eq('owner_id', uid).eq('active', true).order('next_billing');
    return (data ?? []) as Sub[];
  }, [uid]);
  const [cands, reloadC] = useLoad(async () => {
    if (!uid) return [] as Cand[];
    const { data } = await supabase.from('subscription_candidates').select('*').eq('owner_id', uid);
    return (data ?? []) as Cand[];
  }, [uid]);

  const registered = new Set((subs ?? []).map((s) => key(s.merchant || s.name)));
  const fresh = (cands ?? []).filter((c) => !registered.has(key(c.merchant)) && !hidden.includes(c.merchant));
  const monthly = (subs ?? []).reduce((s, r) => s + (r.cycle === 'yearly' ? Math.round(r.amount / 12) : r.amount), 0);

  async function register(c: Cand) {
    setBusy(c.merchant); setErr('');
    // 계정은 같은 가맹점의 최근 기록에서 가져온다
    const { data: last } = await supabase.from('mobile_receipts').select('account, sub_account').eq('owner_id', uid!).eq('merchant', c.merchant).order('used_at', { ascending: false }).limit(1);
    const { error } = await supabase.from('subscriptions').insert({ name: c.merchant, merchant: c.merchant, amount: c.amount, cycle: c.cycle, next_billing: c.next_expected, account: last?.[0]?.account ?? null, sub_account: last?.[0]?.sub_account ?? null });
    setBusy('');
    if (error) return setErr(error.message);
    reload(); reloadC();
  }

  // 이번 달 결제 일정 달력
  const t = localDay(), ym = t.slice(0, 7), { last } = monthRange(ym);
  const [y, m] = ym.split('-').map(Number);
  const lead = new Date(y, m - 1, 1).getDay();
  const due = new Set((subs ?? []).map((s) => s.next_billing).filter((d): d is string => !!d && d.startsWith(ym)));
  const maybe = new Set(fresh.map((c) => c.next_expected).filter((d) => d.startsWith(ym)));

  return (
    <MobileShell>
      <div style={{ padding: '44px 20px 24px' }}>
        <Back to="/m/spend" label="사용 금액으로" />

        <div style={{ marginTop: 4 }}>
          <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>매달 나가는 결제</h1>
          <p style={{ margin: '4px 0 0', fontSize: 16, lineHeight: '24px' }}>월 <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(monthly)}원</span></p>
        </div>

        {fresh.map((c) => (
          <section key={c.merchant} className="panel" aria-label={`새로 찾은 결제 ${c.merchant}`} style={{ marginTop: 20, padding: 20 }}>
            <h2 style={{ margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 600, color: 'var(--brand-ink)' }}>새로 발견한 정기 결제</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <Initial s={c.merchant} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.merchant}</span>
                <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{c.months}개월 결제</span>
              </span>
              <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(c.amount)}원</span>
                <span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>다음 {day(c.next_expected)}</span>
              </span>
            </div>
            <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '12px 0 0', fontSize: 13, lineHeight: '18px' }}><CalendarClock {...I} />{Number(c.first_used.slice(5, 7))}월부터 {cycleLabel(c.cycle, c.next_expected)} 결제</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn sec" disabled={busy === c.merchant} onClick={() => register(c)} style={{ flex: 1, height: 44 }}>구독으로 등록</button>
              <button type="button" className="btn" onClick={() => setHidden((h) => [...h, c.merchant])} style={{ flex: 'none', height: 44, padding: '0 16px', background: 'transparent', color: 'var(--ink-3)' }}>아니에요</button>
            </div>
          </section>
        ))}
        {err && <p role="alert" className="s-bad" style={{ margin: '12px 0 0', fontSize: 14 }}>{err}</p>}

        <section aria-labelledby="list-t" style={{ marginTop: 24 }}>
          <h2 id="list-t" className="muted" style={{ margin: '0 0 8px 4px', fontSize: 13, lineHeight: '18px', fontWeight: 500 }}>등록한 구독</h2>
          <ul className="panel" style={{ margin: 0, padding: '0 16px', listStyle: 'none' }}>
            {(subs ?? []).map((s, i) => (
              <li key={s.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '16px 0', borderTop: i ? '1px solid var(--line08)' : undefined }}>
                <Initial s={s.name} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)' }}>{s.name}</span>
                  <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{cycleLabel(s.cycle, s.next_billing)}</span>
                  {acct(s) && <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{acct(s)}</span>}
                </span>
                <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                  <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(s.amount)}원</span>
                  {s.next_billing && (() => {
                    const w = whenLabel(s.next_billing), soon = w === '오늘' || w === '내일';
                    return <span className={soon ? '' : 'muted'} style={{ fontSize: 13, lineHeight: '18px', fontWeight: soon ? 600 : 400, color: soon ? 'var(--brand-ink)' : undefined }}>{w}</span>;
                  })()}
                </span>
              </li>
            ))}
            {subs && !subs.length && <li className="muted" style={{ padding: '16px 0', fontSize: 14 }}>등록한 정기 결제가 없습니다</li>}
          </ul>
        </section>

        <section aria-labelledby="cal-t" style={{ marginTop: 24 }}>
          <h2 id="cal-t" className="muted" style={{ margin: '0 0 8px 4px', fontSize: 13, lineHeight: '18px', fontWeight: 500 }}>결제 일정</h2>
          <div className="panel" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{y}년 {m}월</span>
              <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontSize: 13, lineHeight: '18px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ ...dot, background: 'var(--c1)' }} />결제 예정</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ ...dot, boxShadow: 'inset 0 0 0 1.5px var(--c1)' }} />확인 전</span>
              </span>
            </div>
            <div role="grid" aria-label={`${y}년 ${m}월 결제 일정`} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginTop: 12, textAlign: 'center', fontSize: 14, lineHeight: '20px' }}>
              {['일', '월', '화', '수', '목', '금', '토'].map((d) => <span key={d} className="muted" style={{ height: 28, fontSize: 12, lineHeight: '16px' }}>{d}</span>)}
              {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length: last }, (_, i) => {
                const d = `${ym}-${String(i + 1).padStart(2, '0')}`;
                if (d === t) return <span key={d} style={{ height: 44, display: 'flex', justifyContent: 'center' }}><span aria-label={`오늘 ${i + 1}일`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 28, marginTop: -4, borderRadius: 9, background: 'var(--sel)', color: 'var(--brand-ink)', fontWeight: 600 }}>{i + 1}</span></span>;
                const mark = due.has(d) ? 'due' : maybe.has(d) ? 'maybe' : '';
                return (
                  <span key={d} style={{ height: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: d < t ? 'var(--ink-5)' : 'var(--ink)' }}>
                    {i + 1}
                    {mark && <span aria-label={mark === 'due' ? '결제 예정' : '확인 전'} style={{ ...dot, ...(mark === 'due' ? { background: 'var(--c1)' } : { boxShadow: 'inset 0 0 0 1.5px var(--c1)' }) }} />}
                  </span>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </MobileShell>
  );
}
