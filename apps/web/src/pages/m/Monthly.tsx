import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Check, ChevronLeft, FileSpreadsheet, X } from 'lucide-react';
import { EXPORT_HEADER, exportRow } from '@t47/core';
import { MobileShell } from '../../layouts/MobileShell';
import { useSession } from '../../lib/session';
import { day, won } from '../../lib/fmt';
import { I, MonthNav, RecRow, acct, exportXlsx, localDay, monthRange, status, sum, useLoad, useMine } from './ui';
import { supabase, type MobileReceipt } from '../../lib/supabase';

type Row = MobileReceipt & { owner_name?: string };
type Sums = [string, { n: number; s: number }][];
const group = (rs: Row[], key: (r: Row) => string): Sums => [...rs.reduce((mp, r) => { const k = key(r), v = mp.get(k) ?? { n: 0, s: 0 }; return mp.set(k, { n: v.n + 1, s: v.s + r.expense_amount }); }, new Map<string, { n: number; s: number }>())].sort((a, b) => b[1].s - a[1].s);

/** 엑셀 일련번호 → 날짜 (미리보기용) */
const serial = (n: number) => new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);

export default function Monthly() {
  const { profile } = useSession();
  const [ym, setYm] = useState(localDay().slice(0, 7));
  const [sp] = useSearchParams();
  const [sheet, setSheet] = useState(sp.get('export') === '1');
  const { from, to, m } = monthRange(ym);
  const [rows] = useMine((q) => q.gte('used_at', from).lte('used_at', to), [ym]);

  // 부서 전체는 같은 부서 사원의 내역을 이름과 함께 돌려주는 DB 함수로 읽는다 (사원끼리 영수증 표를 직접 읽지 않는다)
  const [scope, setScope] = useState<'me' | 'dept'>('me');
  const dept = scope === 'dept';
  const [deptRows] = useLoad<Row[]>(async () => (dept ? ((await supabase.rpc('dept_receipts', { p_from: from, p_to: to })).data ?? []) as Row[] : []), [scope, ym]);
  const loaded: Row[] | null = dept ? deptRows : rows;
  const all = loaded ?? [];
  const amount = sum(all, 'amount'), vat = sum(all, 'vat'), expense = sum(all, 'expense_amount');
  const byAcct = [...all.reduce((mp, r) => { const k = acct(r) || '미분류', v = mp.get(k) ?? { n: 0, s: 0 }; return mp.set(k, { n: v.n + 1, s: v.s + r.expense_amount }); }, new Map<string, { n: number; s: number }>())].sort((a, b) => b[1].s - a[1].s);
  const check = dept ? [] : all.filter((r) => ['s-warn', 's-bad'].includes(status(r).cls));
  const name = profile?.name ?? '';
  const sample = all[0] ? exportRow(all[0], all[0].owner_name ?? name) : null;
  const groups: [string, Sums][] = dept ? [['사원별 합계', group(all, (r) => r.owner_name ?? r.emp_no)], ['계정별 합계', byAcct]] : [['계정별 합계', byAcct]];
  const tag = dept && profile ? `${profile.dept}_${ym}` : ym;

  return (
    <MobileShell tab={false}>
      <header style={{ display: 'flex', alignItems: 'center', height: 56, padding: '44px 20px 0 8px', boxSizing: 'content-box' }}>
        <Link to="/m" aria-label="홈으로" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: 12, color: 'var(--ink)' }}><ChevronLeft {...I} /></Link>
        <span style={{ marginLeft: 'auto' }}><MonthNav ym={ym} set={setYm} /></span>
      </header>

      <main style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '0 20px 96px' }}>
        <div>
          <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>{m}월 정리</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px' }}>월말 내보내기 {day(to)}{dept && loaded ? `, ${new Set(all.map((r) => r.emp_no)).size}명 ${all.length}건` : ''}</p>
        </div>
        <div className="seg" role="tablist" aria-label="취합 범위" style={{ display: 'flex' }}>
          {([['me', '내 내역'], ['dept', `${profile?.dept ?? '부서'} 전체`]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={scope === k} onClick={() => setScope(k)} style={{ flex: 1, justifyContent: 'center' }}>{l}</button>
          ))}
        </div>

        <section className="panel" aria-labelledby="sum-t" style={{ display: 'flex', flexDirection: 'column', padding: 20 }}>
          <h2 id="sum-t" className="muted" style={{ margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 400 }}>비용처리</h2>
          <div className="ttl" style={{ marginTop: 4, fontSize: 28, lineHeight: '36px' }}>{loaded ? `${won(expense)}원` : ''}</div>
          <div className="calc" style={{ marginTop: 8 }}><span>{won(amount)} − {won(vat)} = {won(expense)}</span><span className="s-ok" style={{ display: 'inline-flex' }} aria-label="검산 맞음"><Check {...I} /></span></div>
          <div className="hr" style={{ marginTop: 20 }} />
          {groups.map(([t, items], gi) => (<div key={t}>
          <h3 className="ttl" style={{ margin: '16px 0 0', fontSize: 16, lineHeight: '24px' }}>{t}</h3>
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 12, listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
            {items.map(([k, v]) => (
              <li key={k}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 14, lineHeight: '20px' }}>
                  <span style={{ color: 'var(--ink)' }}>{k}</span><span className="muted">{v.n}건</span>
                  <span style={{ marginLeft: 'auto', fontWeight: 500, color: 'var(--ink)' }}>{won(v.s)}원</span>
                </div>
                <div style={{ height: 4, marginTop: 8, borderRadius: 2, background: 'var(--sel)' }}><div style={{ width: `${((v.s / (expense || 1)) * 100).toFixed(1)}%`, height: 4, borderRadius: 2, background: 'var(--brand)' }} /></div>
              </li>
            ))}
            {gi === 0 && loaded && !all.length && <li className="muted" style={{ fontSize: 14 }}>이번 달 기록이 없습니다</li>}
          </ul>
          </div>))}
        </section>

        {check.length > 0 && (
          <section className="panel" aria-labelledby="chk-t" style={{ padding: '0 0 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 16px 8px' }}>
              <h2 id="chk-t" className="st s-warn" style={{ margin: 0 }}>확인 필요 {check.length}건</h2>
              <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>내보내기 전에 고쳐 주세요</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{check.map((r) => <RecRow key={r.id} r={r} pad={16} top />)}</ul>
          </section>
        )}
      </main>

      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 24, width: 'calc(min(100%, 390px) - 40px)' }}>
        <button type="button" className="btn btn-m pri" disabled={!all.length} onClick={() => setSheet(true)}><FileSpreadsheet size={20} strokeWidth={1.5} />ERP 입력 파일 만들기</button>
      </div>

      {sheet && (<>
        <div className="scrim" style={{ position: 'fixed', zIndex: 10 }} onClick={() => setSheet(false)} />
        <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" style={{ position: 'fixed', top: 120, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 390, zIndex: 11, display: 'flex', flexDirection: 'column' }}>
          <div className="grab" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40 }}>
            <h2 id="sheet-title" className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>ERP 입력 파일</h2>
            <button type="button" aria-label="닫기" onClick={() => setSheet(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, margin: '0 -8px 0 auto', border: 0, borderRadius: 12, background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer' }}><X {...I} /></button>
          </div>
          <div style={{ marginTop: 12 }}>
            <span className="lbl" style={{ marginBottom: 8 }}>양식</span>
            <div className="inp ro">모바일앱입력목록 {EXPORT_HEADER.length}열, {all.length}건</div>
          </div>
          <div style={{ marginTop: 16, fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink)' }}>열 순서</div>
          <div style={{ flex: 1, minHeight: 0, marginTop: 4, overflowY: 'auto' }}>
            <ol aria-label="열 순서" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {EXPORT_HEADER.map((h, i) => {
                const v = sample?.[i];
                return (
                  <li key={h} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 48, borderTop: i ? '1px solid var(--line08)' : undefined }}>
                    <span className="mono muted" style={{ flex: 'none', width: 20, fontSize: 13 }}>{i + 1}</span>
                    <span style={{ flex: 'none', color: 'var(--ink)' }}>{h}</span>
                    <span className="muted" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right', fontSize: 14, lineHeight: '20px' }}>{i === 0 && typeof v === 'number' ? serial(v) : typeof v === 'number' ? v.toLocaleString('ko-KR') : v}</span>
                  </li>
                );
              })}
            </ol>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, margin: '0 -20px', padding: '12px 20px 0', borderTop: '1px solid var(--line08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px' }}>
              <span className="muted" style={{ flex: 'none', display: 'flex' }}><FileSpreadsheet {...I} /></span>
              <span className="mono" style={{ color: 'var(--ink)' }}>모바일앱입력목록_{tag}.xlsx</span>
            </div>
            <button type="button" className="btn btn-m pri" onClick={() => { exportXlsx(all, (r) => (r as Row).owner_name ?? name, tag); setSheet(false); }}>파일 만들기</button>
          </div>
        </section>
      </>)}
    </MobileShell>
  );
}
