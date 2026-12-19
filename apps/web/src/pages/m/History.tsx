import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowUpDown, Calendar, Check, ChevronLeft, ChevronRight, List, Map as MapIcon, MapPin, Search, X } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import type { MobileReceipt } from '../../lib/supabase';
import { won } from '../../lib/fmt';
import { I, MonthNav, RecList, localDay, monthRange, period, shiftMonth, shortCity, status, sum, useMine } from './ui';

type Mode = 'list' | 'map';
const dotted = (d: string) => d.replaceAll('-', '.');

export default function History() {
  const today = localDay();
  const [sp] = useSearchParams();
  const [ym, setYm] = useState(sp.get('ym') || today.slice(0, 7)); // 등록 직후에는 ?ym=결제 달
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
  const [everyRow] = useMine(); // 지도와 지역 목록은 달과 상관없이 전체 기록으로
  // 이번 달 기록이 없으면 결제가 있는 가장 최근 달을 연다 (지난달 영수증을 월초에 올리는 경우)
  const picked = useRef(!!sp.get('ym'));
  useEffect(() => {
    if (picked.current || !everyRow) return;
    picked.current = true;
    const t = today.slice(0, 7), ms = everyRow.map((r) => r.used_at.slice(0, 7)).filter((m) => m <= t).sort();
    if (ms.length && !ms.includes(t)) setYm(ms[ms.length - 1]);
  }, [everyRow, today]);
  const cities = [...new Set((everyRow ?? []).filter((r) => r.city).map((r) => r.city!))];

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

  if (mode === 'map') return <MapView rows={searching ? all : everyRow ?? []} seg={seg} onSearch={() => { setSearching(true); setMode('list'); }} label={searching ? '검색 결과' : '전체 기간'} />;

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

          <Link to="/m/memory" className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 20px 0', padding: '14px 16px', color: 'inherit' }}>
            <span className="t-ic" style={{ width: 40, height: 40 }}><MapPin {...I} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, color: 'var(--ink)' }}>지역별 사용 내역</span>
              <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{cities.length ? cities.map(shortCity).join(', ') : '사용 지역별로 보기'}</span>
            </span>
            <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
          </Link>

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

/* 실제 지도: Leaflet + OpenStreetMap 지도 조각 (API 키 없음, 출처 표기 필요). 다크 모드는 CSS 필터로 어둡게 */
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
// 위성 사진: Esri World Imagery (키 없이 출처 표기만 하면 된다)
const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

function MapView({ rows, seg, onSearch, label }: { rows: MobileReceipt[]; seg: React.ReactNode; onSearch: () => void; label: string }) {
  // 약 1km 단위로 같은 곳을 묶는다
  // GPS 없이 올린 기록은 영수증 주소의 도시 중심에 둔다
  const placed = rows.map((r) => (r.lat != null && r.lng != null ? r : { ...r, ...cityPos(r.city) })).filter((r) => r.lat != null && r.lng != null);
  const groups = [...placed.reduce((mp, r) => {
    const k = `${r.lat!.toFixed(2)},${r.lng!.toFixed(2)}`;
    const g = mp.get(k) ?? { k, lat: 0, lng: 0, rows: [] as MobileReceipt[] };
    g.rows.push(r); g.lat += r.lat!; g.lng += r.lng!;
    return mp.set(k, g);
  }, new Map<string, { k: string; lat: number; lng: number; rows: MobileReceipt[] }>()).values()].map((g) => ({ ...g, lat: g.lat / g.rows.length, lng: g.lng / g.rows.length, total: sum(g.rows, 'expense_amount') }));
  const [sel, setSel] = useState<string | null>(null);
  const cur = groups.find((g) => g.k === sel) ?? [...groups].sort((a, b) => b.total - a.total)[0];
  const [el, setEl] = useState<HTMLDivElement | null>(null); // 로그인 확인 전엔 틀이 비어 있어 콜백 ref로 기다린다
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const key = groups.map((g) => g.k).join('|');
  const [ready, setReady] = useState(0);

  useEffect(() => {
    if (!el) return;
    const m = L.map(el, { zoomControl: false, attributionControl: true });
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    setReady((n) => n + 1);
    return () => { m.remove(); map.current = null; };
  }, [el]);

  // 일반 지도와 위성 사진 전환 (마지막 선택을 기억)
  const [sat, setSat] = useState(() => localStorage.getItem('t47-map-sat') === '1');
  useEffect(() => {
    const m = map.current; if (!m) return;
    localStorage.setItem('t47-map-sat', sat ? '1' : '0');
    const base = sat
      ? L.tileLayer(SAT, { maxZoom: 19, attribution: 'Tiles &copy; Esri' })
      : L.tileLayer(TILE, { maxZoom: 19, attribution: '&copy; OpenStreetMap', className: 'osm-tiles' });
    base.addTo(m);
    return () => { base.remove(); };
  }, [sat, ready]);

  useEffect(() => {
    const m = map.current; if (!m || !layer.current) return;
    if (!groups.length) { m.setView([37.5, 127.0], 11); return; }
    const b = L.latLngBounds(groups.map((g) => [g.lat, g.lng] as [number, number]));
    // 위 검색칸과 아래 시트를 피해서 맞춘다
    m.fitBounds(b, { paddingTopLeft: [40, 150], paddingBottomRight: [40, 300], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  useEffect(() => {
    const lg = layer.current; if (!lg) return;
    lg.clearLayers();
    for (const g of groups) {
      const on = g.k === cur?.k;
      const html = `<div class="mpin${on ? ' on' : ''}"><b>${g.rows.length}</b><span>${esc(placeName(g.rows[0]))} ${won(g.total)}원</span></div>`;
      L.marker([g.lat, g.lng], { icon: L.divIcon({ className: '', html, iconSize: [0, 0], iconAnchor: [15, 15] }), zIndexOffset: on ? 1000 : 0, keyboard: true, title: placeName(g.rows[0]) })
        .on('click', () => setSel(g.k)).addTo(lg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cur?.k, ready]);

  const cityRows = cur ? rows.filter((r) => r.city && r.city === cur.rows[0].city) : [];
  const days = cityRows.length ? new Set(cityRows.map((r) => r.used_at)).size : 0;
  return (
    <MobileShell>
      <div style={{ position: 'relative', height: '100vh', minHeight: 640, marginBottom: -96, overflow: 'hidden' }}>
        <div ref={setEl} aria-label="사용 위치 지도" style={{ position: 'absolute', inset: 0, zIndex: 0, background: 'var(--modal)' }} />

        <div style={{ position: 'absolute', left: 0, right: 0, top: 44, display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 20px 0', zIndex: 500 }}>
          <button type="button" className="inp" role="search" onClick={onSearch} style={{ height: 48, background: 'var(--modal)', borderColor: 'var(--line08)', boxShadow: '0 4px 12px var(--sh12)', color: 'var(--ink-3)', cursor: 'text' }}><Search {...I} /><span>지역이나 가게 검색</span></button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {seg}
            <div className="seg" role="group" aria-label="지도 종류" style={{ background: 'var(--modal)', boxShadow: '0 4px 12px var(--sh12)' }}>
              <button type="button" aria-pressed={!sat} onClick={() => setSat(false)}>일반</button>
              <button type="button" aria-pressed={sat} onClick={() => setSat(true)}>위성</button>
            </div>
            <span className="chip" style={{ height: 36, background: 'var(--modal)', boxShadow: 'inset 0 0 0 1px var(--line08), 0 4px 12px var(--sh12)' }}>{label}</span>
          </div>
        </div>

        {cur ? (
          <section className="sheet" aria-labelledby="mem-t" style={{ padding: '8px 20px 112px', zIndex: 500 }}>
            <div className="grab" />
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: '18px' }}>{cur.rows[0].city ?? '지역 미상'}</p>
            <h2 id="mem-t" className="ttl" style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px' }}>{cur.rows[0].city ? `${shortCity(cur.rows[0].city)} ${days}일 사용` : placeName(cur.rows[0])}</h2>
            <p style={{ display: 'flex', gap: 12, margin: '8px 0 0', fontSize: 14, lineHeight: '20px' }}>
              <span>{period(cityRows.at(-1)?.used_at ?? cur.rows[0].used_at, cityRows[0]?.used_at ?? cur.rows[0].used_at)}</span>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(sum(cityRows.length ? cityRows : cur.rows, 'expense_amount'))}원</span>
            </p>
            <Link to={`/m/memory${cur.rows[0].city ? `?city=${encodeURIComponent(cur.rows[0].city)}&from=map` : ''}`} className="btn btn-m pri" style={{ marginTop: 16 }}>내역 보기</Link>
          </section>
        ) : (
          <section className="sheet" style={{ padding: '8px 20px 112px', zIndex: 500 }}><div className="grab" /><p className="muted" style={{ margin: 0, textAlign: 'center' }}>위치가 저장된 기록이 없습니다</p></section>
        )}
      </div>
    </MobileShell>
  );
}

// ponytail: 도시 중심 좌표 고정표(외부 지오코딩 안 씀). 없는 도시는 지도에서 빠진다, 늘면 여기에 추가
const CITY: Record<string, [number, number]> = {
  서울: [37.5665, 126.978], 부산: [35.1796, 129.0756], 대구: [35.8714, 128.6014], 인천: [37.4563, 126.7052], 광주: [35.1595, 126.8526],
  대전: [36.3504, 127.3845], 울산: [35.5384, 129.3114], 세종: [36.48, 127.289], 수원: [37.2636, 127.0286], 고양: [37.6584, 126.832],
  용인: [37.2411, 127.1776], 성남: [37.42, 127.1267], 화성: [37.1995, 126.8312], 안성: [37.008, 127.2797], 오산: [37.1499, 127.0775],
  평택: [36.9921, 127.1129], 안산: [37.3219, 126.8309], 시흥: [37.38, 126.803], 파주: [37.76, 126.78], 천안: [36.8151, 127.1139],
  아산: [36.7898, 127.0018], 청주: [36.6424, 127.489], 익산: [35.9483, 126.9577], 전주: [35.8242, 127.148], 김천: [36.1398, 128.1136],
  구미: [36.1195, 128.3446], 포항: [36.019, 129.3435], 창원: [35.228, 128.6811], 양산: [35.335, 129.0373], 김해: [35.2285, 128.8894],
  고성: [34.973, 128.3223], 함양: [35.5205, 127.7251], 제주: [33.4996, 126.5312], 도쿄: [35.6762, 139.6503], 오사카: [34.6937, 135.5023],
};
const cityPos = (c: string | null) => { const p = c ? CITY[shortCity(c)] : undefined; return p ? { lat: p[0], lng: p[1] } : {}; };

const placeName = (r: MobileReceipt) => r.place_name || r.merchant_name_ko || r.merchant;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
