import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpDown, Calendar, Check, ChevronLeft, ChevronRight, List, Map as MapIcon, MapPin, Search, X } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import type { MobileReceipt } from '../../lib/supabase';
import { won } from '../../lib/fmt';
import { I, MonthNav, RecList, localDay, monthRange, period, shiftMonth, shortCity, status, sum, useMine } from './ui';

type Mode = 'list' | 'map';
const dotted = (d: string) => d.replaceAll('-', '.');

export default function History() {
  const today = localDay();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [sp] = useSearchParams();
  const [mode, setMode] = useState<Mode>(sp.get('view') === 'map' ? 'map' : 'list');
  const [searching, setSearching] = useState(sp.has('q'));
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [city, setCity] = useState('');
  const [from, setFrom] = useState(`${shiftMonth(today.slice(0, 7), -1)}-01`);
  const [to, setTo] = useState(today);
  const [showDates, setShowDates] = useState(false);
  const [tab, setTab] = useState<'all' | 'ok' | 'warn'>('all');
  const [asc, setAsc] = useState(false);

  const range = searching ? { from, to } : monthRange(ym);
  const term = q.replace(/[,()%*\\]/g, '').trim();
  const [rows] = useMine((x) => {
    x = x.gte('used_at', range.from).lte('used_at', range.to);
    if (searching && city) x = x.eq('city', city);
    if (searching && term) x = x.or(['merchant', 'merchant_name_ko', 'merchant_address', 'place_name', 'city'].map((c) => `${c}.ilike.%${term}%`).join(','));
    return x;
  }, [range.from, range.to, searching, city, term]);
  const [cityRows] = useMine((x) => x.not('city', 'is', null), []);
  const cities = [...new Set((cityRows ?? []).map((r) => r.city!))];

  const all = rows ?? [];
  const warn = (r: MobileReceipt) => status(r).cls === 's-warn' || status(r).cls === 's-bad';
  const shown = all.filter((r) => (tab === 'all' ? true : tab === 'warn' ? warn(r) : !warn(r)));
  if (asc) shown.reverse();
  const { last, m } = monthRange(ym);
  const amount = sum(all, 'amount'), vat = sum(all, 'vat'), expense = sum(all, 'expense_amount');

  function exitSearch() { setSearching(false); setQ(''); setCity(''); setShowDates(false); }

  const seg = (
    <div className="seg" role="tablist" aria-label="보기" style={{ flex: 'none', ...(mode === 'map' ? { background: 'var(--modal)', boxShadow: '0 4px 12px var(--sh12)' } : {}) }}>
      <button type="button" role="tab" aria-selected={mode === 'list'} onClick={() => setMode('list')} style={{ height: mode === 'map' ? 30 : 38 }}>{mode === 'map' && <List {...I} />}목록</button>
      <button type="button" role="tab" aria-selected={mode === 'map'} onClick={() => setMode('map')} style={{ height: mode === 'map' ? 30 : 38 }}>{mode === 'map' && <MapIcon {...I} />}지도</button>
    </div>
  );

  if (mode === 'map') return <MapView rows={all} seg={seg} onSearch={() => { setSearching(true); setMode('list'); }} label={searching ? '검색 결과' : `${m}월`} />;

  return (
    <MobileShell>
      <div style={{ paddingTop: 44 }}>
        {!searching ? (<>
          <div style={{ display: 'flex', alignItems: 'center', height: 44, padding: '0 8px 0 12px' }}><MonthNav ym={ym} set={setYm} big /></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 20px 0' }}>
            <button type="button" className="inp" role="search" onClick={() => setSearching(true)} style={{ flex: 1, minWidth: 0, height: 44, padding: '0 12px', color: 'var(--ink-3)', cursor: 'text' }}><Search {...I} /><span>가게, 지역, 주소</span></button>
            {seg}
          </div>

          <section className="panel" aria-label={`${m}월 요약`} style={{ margin: '16px 20px 0', padding: 20 }}>
            <div className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>{m}월 비용처리</div>
            <div className="ttl" style={{ marginTop: 4, fontSize: 28, lineHeight: '36px' }}>{rows ? `${won(expense)}원` : ''}</div>
            <div className="calc" style={{ marginTop: 8 }}><span>{won(amount)} − {won(vat)} = {won(expense)}</span><span className="s-ok" style={{ display: 'inline-flex' }} aria-label="검산 맞음"><Check {...I} /></span></div>
            <hr className="hr" style={{ margin: '16px 0 0' }} />
            <Link to="/m/monthly" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14 }}>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 15, lineHeight: '22px', fontWeight: 500, color: 'var(--ink)' }}>월말 정리{ym === today.slice(0, 7) && <span className="muted" style={{ fontSize: 14, lineHeight: '20px', fontWeight: 400 }}>마감 D-{last - Number(today.slice(8))}</span>}</span>
              <span style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
            </Link>
          </section>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '24px 20px 0' }}>
            <div className="seg" role="tablist" aria-label="상태">
              <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>전체 {all.length}</button>
              <button type="button" role="tab" aria-selected={tab === 'ok'} onClick={() => setTab('ok')}>등록됨 {all.filter((r) => !warn(r)).length}</button>
              <button type="button" role="tab" aria-selected={tab === 'warn'} onClick={() => setTab('warn')}>확인 필요 {all.filter(warn).length}</button>
            </div>
            <button type="button" onClick={() => setAsc(!asc)} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 36, padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-2)', cursor: 'pointer' }}>{asc ? '오래된순' : '최신순'}<ArrowUpDown {...I} /></button>
          </div>
          <RecList rows={shown} label={`${m}월 영수증`} />
        </>) : (<>
          <div role="search" style={{ display: 'flex', alignItems: 'center', gap: 4, height: 56, padding: '0 20px 0 8px' }}>
            <button type="button" aria-label="기록으로" onClick={exitSearch} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, border: 0, borderRadius: 12, background: 'transparent', color: 'var(--ink)', cursor: 'pointer' }}><ChevronLeft {...I} /></button>
            <div className="inp" style={{ flex: 1, height: 44, padding: '0 6px 0 12px', borderColor: 'var(--brand-line)' }}>
              <span style={{ display: 'inline-flex', color: 'var(--ink-3)' }}><Search {...I} /></span>
              <input autoFocus aria-label="기록 검색" placeholder="가게, 지역, 주소" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 0, padding: 0, border: 0, outline: 'none', background: 'transparent', font: 'inherit', color: 'var(--ink)' }} />
              {q && <button type="button" aria-label="검색어 지우기" onClick={() => setQ('')} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, border: 0, borderRadius: 9, background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer' }}><X {...I} /></button>}
            </div>
          </div>

          <div role="group" aria-label="검색 조건" style={{ display: 'flex', gap: 8, marginTop: 8, padding: '0 20px', overflowX: 'auto' }}>
            <button type="button" className="chip" aria-pressed={showDates} onClick={() => setShowDates(!showDates)} style={{ flex: 'none' }}><Calendar {...I} />{dotted(from)} – {dotted(to)}</button>
            {cities.map((c) => (
              <button key={c} type="button" className="chip" aria-pressed={city === c} onClick={() => setCity(city === c ? '' : c)} style={{ flex: 'none' }}><MapPin {...I} />{shortCity(c)}</button>
            ))}
          </div>
          {showDates && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 20px 0' }}>
              <input type="date" className="inp" aria-label="시작일" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} style={{ flex: 1, minWidth: 0, height: 44 }} />
              <span className="muted">–</span>
              <input type="date" className="inp" aria-label="종료일" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} style={{ flex: 1, minWidth: 0, height: 44 }} />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '24px 20px 0' }}>
            <h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>{all.length}건 합계 {won(expense)}원</h1>
            <button type="button" onClick={() => setMode('map')} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 14, lineHeight: '20px', fontWeight: 600, color: 'var(--brand-ink)', cursor: 'pointer' }}><MapIcon {...I} />지도에서 보기</button>
          </div>
          <RecList rows={all} label="검색 결과" />
        </>)}
      </div>
    </MobileShell>
  );
}

/* 지도 API 키 없이 위도와 경도를 평면에 그대로 찍는다.
   ponytail: 단순 등장방형 투영, 지도 API 키가 생기면 카카오 지도로 바꾼다. */
function MapView({ rows, seg, onSearch, label }: { rows: MobileReceipt[]; seg: React.ReactNode; onSearch: () => void; label: string }) {
  // 약 1km 단위로 같은 곳을 묶는다
  const groups = [...rows.filter((r) => r.lat != null && r.lng != null).reduce((mp, r) => {
    const k = `${r.lat!.toFixed(2)},${r.lng!.toFixed(2)}`;
    const g = mp.get(k) ?? { k, lat: 0, lng: 0, rows: [] as MobileReceipt[] };
    g.rows.push(r); g.lat += r.lat!; g.lng += r.lng!;
    return mp.set(k, g);
  }, new Map<string, { k: string; lat: number; lng: number; rows: MobileReceipt[] }>()).values()].map((g) => ({ ...g, lat: g.lat / g.rows.length, lng: g.lng / g.rows.length, total: sum(g.rows, 'expense_amount') }));
  const [sel, setSel] = useState<string | null>(null);
  const cur = groups.find((g) => g.k === sel) ?? [...groups].sort((a, b) => b.total - a.total)[0];

  // 화면 영역: 가로 40~350, 세로 160~470
  const lats = groups.map((g) => g.lat), lngs = groups.map((g) => g.lng);
  const [la0, la1, ln0, ln1] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const span = Math.max(la1 - la0, (ln1 - ln0) * 0.8, 0.02);
  const cx = (ln0 + ln1) / 2, cy = (la0 + la1) / 2;
  const X = (lng: number) => 195 + ((lng - cx) / span) * 0.8 * 290;
  const Y = (lat: number) => 315 - ((lat - cy) / span) * 290;

  const cityRows = cur ? rows.filter((r) => r.city && r.city === cur.rows[0].city) : [];
  const days = cityRows.length ? new Set(cityRows.map((r) => r.used_at)).size : 0;
  const placeName = (r: MobileReceipt) => r.place_name || r.merchant_name_ko || r.merchant;

  return (
    <MobileShell>
      <div style={{ position: 'relative', height: 'calc(100vh - 84px)', minHeight: 640, overflow: 'hidden' }}>
        <svg aria-hidden="true" width="100%" height="100%" style={{ position: 'absolute', inset: 0, display: 'block' }}>
          <defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" style={{ fill: 'none', stroke: 'var(--line08)', strokeWidth: 1 }} /></pattern></defs>
          <rect width="100%" height="100%" style={{ fill: 'var(--modal)' }} />
          <rect width="100%" height="100%" style={{ fill: 'url(#grid)' }} />
        </svg>

        {groups.map((g) => {
          const on = g.k === cur?.k, x = X(g.lng), y = Y(g.lat), r = on ? 16 : 14;
          return (
            <div key={g.k}>
              <button type="button" aria-current={on || undefined} aria-label={`${placeName(g.rows[0])} ${won(g.total)}원 ${g.rows.length}건`} onClick={() => setSel(g.k)} style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 0, borderRadius: '50%', cursor: 'pointer', fontSize: 14, lineHeight: '20px', fontWeight: 600, ...(on ? { background: 'var(--brand)', color: '#FFFFFF', boxShadow: '0 0 0 3px var(--modal), 0 4px 12px var(--sh24)', zIndex: 2 } : { background: 'var(--modal)', color: 'var(--brand-ink)', boxShadow: 'inset 0 0 0 2px var(--brand-line), 0 2px 6px var(--sh16)' }) }}>{g.rows.length}</button>
              <span aria-hidden="true" style={{ position: 'absolute', top: y - 14, ...(x > 230 ? { right: `calc(100% - ${x - r - 6}px)` } : { left: x + r + 6 }), display: 'inline-flex', alignItems: 'center', gap: 8, height: 28, padding: '0 10px', borderRadius: 9, whiteSpace: 'nowrap', fontSize: 13, lineHeight: '18px', zIndex: on ? 2 : 1, ...(on ? { background: 'var(--brand)', color: '#FFFFFF', fontWeight: 600, boxShadow: '0 4px 12px var(--sh24)' } : { background: 'var(--modal)', color: 'var(--ink)', fontWeight: 500, boxShadow: '0 2px 6px var(--sh16)' }) }}><span>{placeName(g.rows[0])}</span><span>{won(g.total)}원</span></span>
            </div>
          );
        })}

        <div style={{ position: 'absolute', left: 0, right: 0, top: 44, display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 20px 0', zIndex: 3 }}>
          <button type="button" className="inp" role="search" onClick={onSearch} style={{ height: 48, background: 'var(--modal)', borderColor: 'var(--line08)', boxShadow: '0 4px 12px var(--sh12)', color: 'var(--ink-3)', cursor: 'text' }}><Search {...I} /><span>지역이나 가게 검색</span></button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {seg}
            <span className="chip" style={{ height: 36, background: 'var(--modal)', boxShadow: 'inset 0 0 0 1px var(--line08), 0 4px 12px var(--sh12)' }}>{label}</span>
          </div>
        </div>

        {cur ? (
          <section className="sheet" aria-labelledby="mem-t" style={{ padding: '8px 20px 20px', zIndex: 3 }}>
            <div className="grab" />
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: '18px' }}>{cur.rows[0].city ?? '지역 미상'}</p>
            <h2 id="mem-t" className="ttl" style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px' }}>{cur.rows[0].city ? `${shortCity(cur.rows[0].city)}에서의 ${days}일` : placeName(cur.rows[0])}</h2>
            <p style={{ display: 'flex', gap: 12, margin: '8px 0 0', fontSize: 14, lineHeight: '20px' }}>
              <span>{period(cityRows.at(-1)?.used_at ?? cur.rows[0].used_at, cityRows[0]?.used_at ?? cur.rows[0].used_at)}</span>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(sum(cityRows.length ? cityRows : cur.rows, 'expense_amount'))}원</span>
            </p>
            <Link to={`/m/memory${cur.rows[0].city ? `?city=${encodeURIComponent(cur.rows[0].city)}` : ''}`} className="btn btn-m pri" style={{ marginTop: 16 }}>모아보기</Link>
          </section>
        ) : (
          <section className="sheet" style={{ padding: '8px 20px 24px', zIndex: 3 }}><div className="grab" /><p className="muted" style={{ margin: 0, textAlign: 'center' }}>위치가 저장된 기록이 없어요</p></section>
        )}
      </div>
    </MobileShell>
  );
}
