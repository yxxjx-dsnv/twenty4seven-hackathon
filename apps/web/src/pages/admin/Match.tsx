import { useEffect, useMemo, useReducer, useState } from 'react';
import { Upload } from 'lucide-react';
import type { Finding, Payment, FieldName } from '@t47/core';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt, type Profile } from '../../lib/supabase';
import { won, day } from '../../lib/fmt';
import { useMatch } from '../../lib/match';
import { Photo, STATUS_CLS, STATUS_TXT } from '../w/Records';

const ic = { size: 18, strokeWidth: 1.5 };
const FIELDS: FieldName[] = ['결제일', '거래처', '결제금액', '과세 공급가액', '부가세'];
type Tab = '불일치' | '확인 필요' | '일치' | '앱에만' | '전표에만';
const TABS: Tab[] = ['불일치', '확인 필요', '일치', '앱에만', '전표에만'];
const CLS: Record<string, string> = { 일치: 's-ok', 불일치: 's-bad', '확인 필요': 's-warn', 해당없음: 's-mute' };

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
type RS = '' | MobileReceipt['review_status'];
const qs = () => new URLSearchParams(location.search);

export default function Page() {
  const { src: erp, rows, range, out, err, upload } = useMatch();
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [tab, setTab] = useState<Tab>(() => { const t = qs().get('tab') as Tab; return TABS.includes(t) ? t : '불일치'; });
  const [rv, setRv] = useState<RS>(() => (qs().get('review') as RS) || '');
  const [open, setOpen] = useState<string | null>(null);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [scoped, setScoped] = useState(true); // 전표에만: 앱 영수증이 하나라도 들어온 전표로 한정

  useEffect(() => { supabase.from('profiles').select('*').then(({ data }) => setPeople(Object.fromEntries((data ?? []).map((p) => [p.id, p as Profile])))); }, []);
  useEffect(() => setOpen(null), [erp]);

  const pay = useMemo(() => new Map(erp?.vouchers.flatMap((v) => v.payments.map((p) => [p.id, p] as const)) ?? []), [erp]);
  const voucherOf = useMemo(() => new Map(erp?.vouchers.map((v) => [v.voucherNo, v]) ?? []), [erp]);
  const rec = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);

  const touched = new Set(out?.result.findings.filter((f) => f.kind === 'receipt' && f.paymentId).map((f) => f.voucherNo));
  const isIn = (f: Finding, t: Tab): boolean => {
    if (t === '전표에만') return f.kind === 'missing_receipt' && (!scoped || touched.has(f.voucherNo));
    if (t === '앱에만') return f.kind === 'unscoped' || (f.kind === 'receipt' && !f.paymentId);
    return f.kind === 'receipt' && !!f.paymentId && f.verdict === t;
  };
  const recOf = (f: Finding) => (f.receiptId ? rec.get(f.receiptId) : undefined);
  const inTab = out?.result.findings.filter((f) => isIn(f, tab)) ?? [];
  const list = rv ? inTab.filter((f) => recOf(f)?.review_status === rv) : inTab;
  const rvCount = (st: RS) => (st ? inTab.filter((f) => recOf(f)?.review_status === st).length : inTab.length);
  const tabCount = (t: Tab) => out?.result.findings.filter((f) => isIn(f, t)).length ?? 0;
  const sel = list.find((f) => f.id === open) ?? null;
  const s = out?.stats;
  const maxField = Math.max(1, ...FIELDS.map((k) => s?.byField[k] ?? 0));

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>전표 대조</h1>
          <label className="btn sec" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 40, padding: '0 14px', cursor: 'pointer' }}>
            <Upload {...ic} />ERP 엑셀로 바꾸기
            <input type="file" accept=".xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
          </label>
        </div>

        {!erp && <p className={err ? 's-bad' : 'muted'} role={err ? 'alert' : undefined} style={{ margin: 0, fontSize: 14 }}>{err || 'ERP 전표를 불러오는 중'}</p>}

        {erp && (
          <>
            <div className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>
              <span className="st s-ok" style={{ marginRight: 8 }}>ERP 연동</span>
              {erp.name}, 전표 {erp.vouchers.length}건, 결제 {s?.payments ?? 0}건{range && `, 영수증 ${range[0]} ~ ${range[1]}`}, {erp.at.toTimeString().slice(0, 5)} 기준
              {err && <span className="s-bad" style={{ marginLeft: 12 }}>{err}</span>}
            </div>

            <section aria-label="대조 요약" style={{ display: 'grid', gridTemplateColumns: '1.4fr repeat(4, 1fr)', gap: 12 }}>
              <div className="panel" style={{ padding: 20 }}>
                <div className="muted" style={{ fontSize: 13 }}>일치율</div>
                <div className="ttl" style={{ marginTop: 4, fontSize: 36, lineHeight: '44px', fontVariantNumeric: 'tabular-nums' }}>{s ? pct(s.rate) : ''}</div>
                <div className="muted" style={{ marginTop: 4, fontSize: 13 }}>앱 영수증 {s?.receipts ?? 0}건 중 전표와 모든 항목이 같은 건</div>
              </div>
              {([['불일치', s?.bad, 's-bad', '금액이나 날짜가 전표와 다름'], ['확인 필요', s?.check, 's-warn', '상호 표기 차이, 판독 불확실'], ['앱에만', s?.appOnly, 's-mute', '전표에 없는 영수증'], ['전표에만', s?.erpOnly, 's-mute', `영수증 미제출, 증빙률 ${s ? pct(s.coverage) : ''}`]] as const).map(([k, n, cls, sub]) => (
                <button key={k} type="button" className="panel" onClick={() => { setTab(k); setOpen(null); }} style={{ padding: 20, textAlign: 'left', font: 'inherit', cursor: 'pointer', outline: tab === k ? '2px solid var(--brand-line)' : undefined }}>
                  <div className={cls} style={{ fontSize: 13, fontWeight: 600 }}>{k}</div>
                  <div className="ttl" style={{ marginTop: 4, fontSize: 28, lineHeight: '36px', fontVariantNumeric: 'tabular-nums' }}>{n ?? ''}</div>
                  <div className="muted" style={{ marginTop: 4, fontSize: 13 }}>{sub}</div>
                </button>
              ))}
            </section>

            <section className="panel" aria-label="항목별 불일치" style={{ padding: 20 }}>
              <div className="ttl" style={{ fontSize: 15, lineHeight: '22px' }}>어디가 틀렸나</div>
              <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 8 }}>
                {FIELDS.map((k) => (
                  <li key={k} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 48px', alignItems: 'center', gap: 12, fontSize: 14 }}>
                    <span>{k}</span>
                    <span style={{ height: 8, borderRadius: 4, background: 'var(--line08)' }}><span style={{ display: 'block', height: 8, borderRadius: 4, width: `${((s?.byField[k] ?? 0) / maxField) * 100}%`, background: 'var(--bad-ink)' }} /></span>
                    <span className="num" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s?.byField[k] ?? 0}건</span>
                  </li>
                ))}
              </ul>
            </section>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div className="seg" role="tablist" aria-label="대조 결과">
                {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setOpen(null); }}>{t} {tabCount(t)}</button>)}
              </div>
              {tab === '전표에만' ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                  <input type="checkbox" checked={scoped} onChange={(e) => setScoped(e.target.checked)} style={{ width: 16, height: 16, margin: 0, accentColor: 'var(--brand-ink)' }} />앱을 쓰는 사원의 전표만
                </label>
              ) : (
                <div className="seg" role="group" aria-label="검토 상태">
                  {(['', '대기', '확인', '반려'] as const).map((st) => (
                    <button key={st} type="button" aria-pressed={rv === st} onClick={() => { setRv(st); setOpen(null); }}>{st ? STATUS_TXT[st] : '검토 전체'} {rvCount(st)}</button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: sel ? 'minmax(0, 1fr) 420px' : 'minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
              <section className="panel" aria-label={`${tab} 목록`} style={{ overflowX: 'auto' }}>
                <table className="tbl" style={{ fontSize: 14 }}>
                  <thead><tr>
                    <th scope="col">결제일</th><th scope="col">{tab === '전표에만' ? '기표 부서' : '사원'}</th><th scope="col">거래처</th>
                    <th scope="col" className="num">전표 금액</th><th scope="col" className="num">영수증 금액</th><th scope="col">검토</th><th scope="col">틀린 항목</th>
                  </tr></thead>
                  <tbody>
                    {!rows && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 40 }}>사원 영수증을 불러오는 중</td></tr>}
                    {rows && list.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 40 }}>해당하는 건이 없습니다</td></tr>}
                    {list.slice(0, 300).map((f) => {
                      const p: Payment | undefined = f.paymentId ? pay.get(f.paymentId) : undefined;
                      const r = f.receiptId ? rec.get(f.receiptId) : undefined;
                      const who = r ? people[r.owner_id] : undefined;
                      const bad = f.compares.filter((c) => c.result === '불일치' || c.result === '확인 필요');
                      return (
                        <tr key={f.id} aria-selected={f.id === open} onClick={() => setOpen(f.id === open ? null : f.id)} style={{ cursor: 'pointer' }}>
                          <td>{(r?.used_at ?? p?.date) ? day((r?.used_at ?? p?.date)!) : ''}</td>
                          <td>{r ? <><span style={{ display: 'block', color: 'var(--ink)' }}>{who?.name ?? r.emp_no}</span><span className="muted" style={{ display: 'block', fontSize: 12 }}>{r.dept}</span></> : (f.voucherNo && voucherOf.get(f.voucherNo)?.writerDept)}</td>
                          <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--ink)' }}>{r?.merchant ?? p?.merchant}</td>
                          <td className="num">{p ? won(p.total) : ''}</td>
                          <td className="num">{r ? won(r.amount) : ''}</td>
                          <td>{r && <span className={`tag ${STATUS_CLS[r.review_status]}`}>{STATUS_TXT[r.review_status]}</span>}</td>
                          <td style={{ whiteSpace: 'normal' }}>{bad.length ? bad.map((c, i) => <span key={c.field} style={{ fontSize: 13, fontWeight: 600, color: c.result === '불일치' ? 'var(--bad-ink)' : 'var(--warn-ink)' }}>{i ? ', ' : ''}{c.field}</span>) : <span className="muted" style={{ fontSize: 13 }}>{tab === '일치' ? '없음' : ''}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {list.length > 300 && <p className="muted" style={{ margin: 0, padding: 12, fontSize: 13, textAlign: 'center' }}>앞의 300건만 보여 줍니다</p>}
              </section>

              {sel && <Detail f={sel} p={sel.paymentId ? pay.get(sel.paymentId) : undefined} r={sel.receiptId ? rec.get(sel.receiptId) : undefined} onReview={bump} />}
            </div>
          </>
        )}
      </div>
    </WebShell>
  );
}

function Detail({ f, p, r, onReview }: { f: Finding; p?: Payment; r?: MobileReceipt; onReview: () => void }) {
  return (
    <aside className="panel" aria-label="대조 상세" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 16 }}>
      <div>
        <span className={`tag ${f.kind === 'missing_receipt' || f.kind === 'unscoped' ? 's-mute' : CLS[f.verdict]}`}>{f.kind === 'missing_receipt' ? '영수증 없음' : f.kind === 'unscoped' || !f.paymentId ? '전표 없음' : f.verdict}</span>
        <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: '22px', color: 'var(--ink)', whiteSpace: 'normal' }}>{f.reason}</p>
      </div>
      {f.compares.length > 0 && (
        <table className="tbl" style={{ fontSize: 13 }}>
          <thead><tr><th scope="col">항목</th><th scope="col">전표</th><th scope="col">영수증</th><th scope="col">결과</th></tr></thead>
          <tbody>
            {f.compares.map((c) => (
              <tr key={c.field}>
                <td>{c.field}</td>
                <td style={{ whiteSpace: 'normal' }}>{typeof c.erp === 'number' ? won(c.erp) : c.erp ?? ''}</td>
                <td style={{ whiteSpace: 'normal' }}>{typeof c.receipt === 'number' ? won(c.receipt) : c.receipt ?? ''}</td>
                <td><span className={`st ${CLS[c.result] ?? 's-mute'}`}>{c.result}{c.diff ? ` ${c.diff > 0 ? '+' : ''}${won(c.diff)}` : ''}</span>{c.note && <span className="muted" style={{ display: 'block', fontSize: 12, whiteSpace: 'normal' }}>{c.note}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {f.corrections.length > 0 && (
        <div>
          <div className="ttl" style={{ fontSize: 14 }}>전표 수정 권장</div>
          <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 6, fontSize: 13 }}>
            {f.corrections.map((c) => <li key={c.cell + c.rowNo}><span className="mono">{c.cell}</span> {c.columnName} {won(c.current)} → <b>{won(c.recommended)}</b><span className="muted" style={{ display: 'block' }}>{c.reason}</span></li>)}
          </ul>
        </div>
      )}
      {p && <div className="muted" style={{ fontSize: 12, lineHeight: '18px' }}>전표 {p.voucherNo}, 행 {[p.expense.rowNo, p.vatRow?.rowNo].filter(Boolean).join(', ')}, 계정 {p.expense.account}</div>}
      {r && <Review key={r.id} r={r} reason={f.verdict === '일치' ? '' : f.reason} onDone={onReview} />}
      {r && <Photo path={r.image_path} width="100%" />}
    </aside>
  );
}

/** 관리자의 검증 결과 확인: 대조 결과를 보고 그 자리에서 확인하거나 사유와 함께 반려한다 */
function Review({ r, reason, onDone }: { r: MobileReceipt; reason: string; onDone: () => void }) {
  const [st, setSt] = useState(r.review_status);
  const [note, setNote] = useState(r.review_note ?? reason);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(p_status: MobileReceipt['review_status']) {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('review_receipt', { p_id: r.id, p_status, p_note: p_status === '반려' ? note.trim() || null : null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setSt(p_status); r.review_status = p_status; onDone();
  }
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className="ttl" style={{ fontSize: 14 }}>검증 확인</span>
        <span className={`tag ${STATUS_CLS[st]}`}>{STATUS_TXT[st]}</span>
      </div>
      <input className="inp" aria-label="반려 사유" placeholder="반려 사유 (선택)" value={note} onChange={(e) => setNote(e.target.value)} style={{ marginTop: 8, width: '100%' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="btn line" disabled={busy || st === '반려'} onClick={() => go('반려')} style={{ flex: 1, color: 'var(--bad-ink)' }}>반려</button>
        <button type="button" className="btn pri" disabled={busy || st === '확인'} onClick={() => go('확인')} style={{ flex: 1 }}>확인</button>
      </div>
      {err && <p className="muted" style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--bad-ink)' }}>{err}</p>}
    </div>
  );
}
