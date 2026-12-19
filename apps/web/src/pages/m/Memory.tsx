import { Link, useSearchParams } from 'react-router';
import { Check, FileSpreadsheet, Users } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import type { MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { day, won } from '../../lib/fmt';
import { Back, I, Thumb, exportXlsx, period, shortCity, sum, useMine } from './ui';

const COLORS = ['var(--brand)', 'var(--accent-2)', 'var(--c8)', 'var(--c3)', 'var(--c4)', 'var(--c6)'];
const NONE = '지역 미상';

function Group({ city, rows, name, solo }: { city: string; rows: MobileReceipt[]; name: string; solo: boolean }) {
  const dates = [...new Set(rows.map((r) => r.used_at))].sort();
  const total = sum(rows, 'expense_amount');
  const cats = [...rows.reduce((m, r) => m.set(r.sub_account || r.account || '미분류', (m.get(r.sub_account || r.account || '미분류') ?? 0) + r.expense_amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const title = city === NONE ? '위치 없는 기록' : `${shortCity(city)}에서의 추억`;
  const H = solo ? 'h1' : 'h2';
  const id = `g-${city}`;

  return (
    <section aria-labelledby={id} style={{ marginTop: solo ? 8 : 40 }}>
      <header>
        <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}>{city} {dates.length}일</p>
        <H id={id} className="ttl" style={{ margin: '4px 0 0', fontSize: 28, lineHeight: '36px' }}>{title}</H>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 15, lineHeight: '22px' }}>{period(dates[0], dates.at(-1)!)}</p>
      </header>

      <div className="panel" style={{ marginTop: 20, padding: 20 }}>
        <div className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>합계</div>
        <div className="ttl" style={{ marginTop: 4, fontSize: 28, lineHeight: '36px' }}>{won(total)}원</div>
        <div aria-hidden="true" style={{ display: 'flex', gap: 2, marginTop: 16 }}>
          {cats.map(([k, v], i) => <span key={k} style={{ width: `${((v / (total || 1)) * 100).toFixed(1)}%`, height: 8, borderRadius: 2, background: COLORS[i % COLORS.length] }} />)}
        </div>
        <ul style={{ display: 'flex', flexDirection: 'column', gap: 8, listStyle: 'none', margin: '16px 0 0', padding: 0 }}>
          {cats.map(([k, v], i) => (
            <li key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px' }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 8, height: 8, borderRadius: 2, background: COLORS[i % COLORS.length] }} />
              <span style={{ color: 'var(--ink)' }}>{k}</span><span className="muted">{Math.round((v / (total || 1)) * 100)}%</span>
              <span style={{ marginLeft: 'auto', fontWeight: 500, color: 'var(--ink)' }}>{won(v)}원</span>
            </li>
          ))}
        </ul>
        {cats.length > 1 && <div className="calc" style={{ marginTop: 12 }}><span>{cats.map(([, v]) => won(v)).join(' + ')} = {won(total)}</span><span className="s-ok" style={{ display: 'inline-flex' }} aria-label="검산 맞음"><Check {...I} /></span></div>}
      </div>

      {dates.map((d) => {
        const dayRows = rows.filter((r) => r.used_at === d).sort((a, b) => (a.used_time ?? '').localeCompare(b.used_time ?? ''));
        return (
          <div key={d} style={{ margin: '16px -20px 0', background: 'var(--surface)', borderTop: '1px solid var(--line08)', borderBottom: '1px solid var(--line08)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, padding: '14px 20px 10px' }}>
              <h3 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>{day(d)}</h3>
              <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>{won(sum(dayRows, 'expense_amount'))}원</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {dayRows.map((r) => (
                <li key={r.id} style={{ borderTop: '1px solid var(--line08)' }}>
                  <Link to={`/m/r/${r.id}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 20px 12px 24px', color: 'inherit' }}>
                    <Thumb size="s" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 500, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.merchant_name_ko || r.merchant}</div>
                      <div className="muted" style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: '18px', whiteSpace: 'nowrap' }}>{r.used_time && <span style={{ flex: 'none' }}>{r.used_time.slice(0, 5)}</span>}<span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub_account || r.account || ''}</span></div>
                      {!!r.companions?.length && <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, padding: '6px 10px', borderRadius: 9, background: 'var(--sel)', fontSize: 13, lineHeight: '18px', color: 'var(--ink-2)' }}><Users {...I} />{r.companions.map((c) => c.name).join(', ')}{r.purpose ? `, ${r.purpose}` : ''}</span>}
                    </div>
                    <div style={{ flex: 'none', alignSelf: 'flex-start', paddingTop: 2, fontWeight: 600, color: 'var(--ink)' }}>{won(r.expense_amount)}원</div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <button type="button" className="btn btn-m sec" onClick={() => exportXlsx(rows, name, dates.at(-1)!.slice(0, 7))} style={{ marginTop: 24 }}><FileSpreadsheet size={20} strokeWidth={1.5} />이 기록 엑셀로</button>
    </section>
  );
}

export default function Memory() {
  const [sp] = useSearchParams();
  const only = sp.get('city');
  const { profile } = useSession();
  const [rows] = useMine();

  const groups = [...(rows ?? []).reduce((m, r) => { const k = r.city || NONE; return m.set(k, [...(m.get(k) ?? []), r]); }, new Map<string, MobileReceipt[]>())]
    .filter(([c]) => !only || c === only)
    .sort((a, b) => (a[0] === NONE ? 1 : b[0] === NONE ? -1 : b[1][0].used_at.localeCompare(a[1][0].used_at)));

  return (
    <MobileShell>
      <div style={{ padding: '44px 20px 32px' }}>
        <Back to={only ? '/m/history?view=map' : '/m/history'} label={only ? '지도로' : '기록으로'} />
        {groups.map(([c, g]) => <Group key={c} city={c} rows={g} name={profile?.name ?? ''} solo={!!only} />)}
        {rows && !groups.length && <p className="muted" style={{ marginTop: 24 }}>기록이 없어요</p>}
      </div>
    </MobileShell>
  );
}
