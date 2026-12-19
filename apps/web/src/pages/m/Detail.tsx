import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Check, ChevronLeft } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { day, won } from '../../lib/fmt';
import { I, acct, status, useLoad } from './ui';

type Acct = { account: string; sub_account: string | null };
type Proj = { code: string; name: string };

const bizFmt = (b: string | null) => (b && b.length === 10 ? `${b.slice(0, 3)}-${b.slice(3, 5)}-${b.slice(5)}` : b ?? '');
const at = (ts: string) => { const d = new Date(ts); return `${day(ts.slice(0, 10))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[^\d-]/g, '')) || 0);
const lbl = { flex: 'none', fontSize: 14, lineHeight: '20px' } as const;

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 }}>
      <dt className="muted" style={lbl}>{k}</dt>
      <dd style={{ margin: 0, fontSize: 15, lineHeight: '22px', color: 'var(--ink)', textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{children}</dd>
    </div>
  );
}

/** 사진이 없을 때 저장된 값으로 그린 영수증 */
function Paper({ r }: { r: MobileReceipt }) {
  return (
    <div className="rcpt-wrap" style={{ width: 260 }}><div className="rcpt">
      <div className="rc" style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{r.merchant}</div>
      {r.biz_no && <div className="rc"><span className="hl">사업자 {bizFmt(r.biz_no)}</span></div>}
      {r.merchant_address && <div className="rc">{r.merchant_address}</div>}
      <div className="rdash" />
      <div className="rr"><span className="hl">{r.used_at} {r.used_time?.slice(0, 5) ?? ''}</span><span /></div>
      {!!r.items?.length && (<>
        <div className="rdash" />
        {r.items.map((it, i) => <div key={i} className="rr"><span>{it.name}</span><span>{won(it.amount)}</span></div>)}
      </>)}
      <div className="rdash" />
      <div className="rr hl"><span>과세 물품가액</span><span>{won(r.supply ?? 0)}</span></div>
      <div className="rr hl"><span>부가세</span><span>{won(r.vat ?? 0)}</span></div>
      <div className="rr hl"><span>면세 물품가액</span><span>{won(r.exempt ?? 0)}</span></div>
      <div className="rr hl" style={{ fontSize: 13, fontWeight: 700 }}><span>합계</span><span>{won(r.amount)}</span></div>
      {r.approval_no && (<><div className="rdash" /><div className="rr"><span className="hl">승인번호 {r.approval_no}</span><span /></div></>)}
    </div></div>
  );
}

function Calc({ supply, vat, exempt, other, amount }: { supply: number; vat: number; exempt: number; other: number; amount: number }) {
  const s = supply + vat + exempt + other, ok = s === amount;
  return (
    <div className="calc">
      <span>{won(supply)} + {won(vat)} + {won(exempt)}{other ? ` + ${won(other)}` : ''} = {won(s)}</span>
      {ok ? <span className="s-ok" style={{ display: 'inline-flex' }} aria-label="검산 맞음"><Check {...I} /></span> : <span className="s-bad">≠ {won(amount)}</span>}
    </div>
  );
}

export default function Detail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { session } = useSession();
  const [sp] = useSearchParams();
  const [edit, setEdit] = useState(sp.get('edit') === '1');
  const [askDel, setAskDel] = useState(false);
  const [err, setErr] = useState('');

  const [r, reload] = useLoad(async () => {
    const { data } = await supabase.from('mobile_receipts').select('*').eq('id', id!).maybeSingle();
    return (data as MobileReceipt | null) ?? ('none' as const);
  }, [id]);
  const row = r && r !== 'none' ? r : null;
  const [img] = useLoad(async () => (row?.image_path ? (await supabase.storage.from('receipts').createSignedUrl(row.image_path, 3600)).data?.signedUrl ?? null : null), [row?.image_path]);
  const [ref] = useLoad(async () => {
    const [a, p] = await Promise.all([supabase.from('accounts').select('account, sub_account').order('account'), supabase.from('projects').select('code, name').eq('active', true).order('code')]);
    return { accts: (a.data ?? []) as Acct[], projs: (p.data ?? []) as Proj[] };
  }, []);

  if (r === 'none') return <MobileShell tab={false}><div style={{ padding: '44px 20px' }}><Back /><p className="muted">기록을 찾을 수 없습니다</p></div></MobileShell>;
  if (!row) return <MobileShell tab={false}><div /></MobileShell>;

  const mine = row.owner_id === session?.user.id;
  const s = status(row);
  const proj = ref?.projs.find((p) => p.code === row.project_code);

  async function remove() {
    setErr('');
    const { error } = await supabase.from('mobile_receipts').delete().eq('id', row!.id);
    if (error) return setErr(error.message);
    if (row!.image_path) await supabase.storage.from('receipts').remove([row!.image_path]);
    nav('/m/history', { replace: true });
  }

  const photo = img
    ? <img src={img} alt={`${row.merchant} 영수증 사진`} style={{ display: 'block', width: 260, borderRadius: 4, boxShadow: '0 8px 16px var(--sh12)' }} />
    : <Paper r={row} />;

  const delBox = mine && (
    <div style={{ marginTop: 24 }}>
      {askDel && (
        <div role="alertdialog" aria-label="삭제 확인" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 12px 12px 16px', borderRadius: 12, background: 'var(--bad-bg)' }}>
          <span style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--bad-ink)' }}>삭제하면 되돌릴 수 없습니다</span>
          <span style={{ flex: 'none', display: 'flex', gap: 8 }}>
            <button type="button" className="btn danger" onClick={remove}>삭제</button>
            <button type="button" className="btn line" onClick={() => setAskDel(false)}>취소</button>
          </span>
        </div>
      )}
      {!askDel && <button type="button" aria-expanded={askDel} onClick={() => setAskDel(true)} style={{ display: 'block', width: '100%', height: 44, border: 0, background: 'transparent', font: 'inherit', fontSize: 15, lineHeight: '22px', fontWeight: 600, color: 'var(--bad-ink)', cursor: 'pointer' }}>이 영수증 삭제</button>}
      {err && <p role="alert" className="s-bad" style={{ margin: '8px 0 0', fontSize: 14 }}>{err}</p>}
    </div>
  );

  if (edit && mine) return <Edit r={row} photo={photo} del={delBox} accts={ref?.accts ?? []} projs={ref?.projs ?? []} done={() => { setEdit(false); reload(); }} />;

  const companions = row.companions ?? [];
  return (
    <MobileShell tab={false}>
      <div style={{ padding: '44px 20px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
          <Back />
          {mine && (
            <div style={{ display: 'flex', alignItems: 'center', marginRight: -8 }}>
              <button type="button" onClick={() => setEdit(true)} style={{ height: 44, padding: '0 8px', border: 0, background: 'transparent', font: 'inherit', fontSize: 15, lineHeight: '22px', fontWeight: 600, color: 'var(--brand-ink)', cursor: 'pointer' }}>수정</button>
              <button type="button" onClick={() => setAskDel(true)} style={{ height: 44, padding: '0 8px', border: 0, background: 'transparent', font: 'inherit', fontSize: 15, lineHeight: '22px', fontWeight: 600, color: 'var(--bad-ink)', cursor: 'pointer' }}>삭제</button>
            </div>
          )}
        </div>

        <div style={{ marginTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>{row.merchant_name_ko || row.merchant}</h1>
            <span className={`tag ${s.cls}`}>{s.label}</span>
          </div>
          <div className="ttl" style={{ marginTop: 8, fontSize: 28, lineHeight: '36px' }}>{won(row.expense_amount)}원</div>
          <div className="muted" style={{ marginTop: 2, fontSize: 14, lineHeight: '20px' }}>비용처리 금액</div>
        </div>
        {askDel && delBox}

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>{photo}</div>

        <section className="panel" aria-label="영수증 정보" style={{ marginTop: 24, padding: 20 }}>
          <dl style={{ margin: 0, display: 'grid', gap: 10 }}>
            <Row k="총 결제금액">{won(row.amount)}원</Row>
            {row.foreign_amount != null && <Row k="외화 금액">{row.foreign_amount.toLocaleString('ko-KR')} {row.currency}</Row>}
            <Row k="과세 공급가액">{won(row.supply ?? 0)}원</Row>
            <Row k="부가세">{won(row.vat ?? 0)}원</Row>
            <Row k="면세 물품가액">{won(row.exempt ?? 0)}원</Row>
            {!!row.other && <Row k="기타 금액">{won(row.other)}원</Row>}
          </dl>
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}><Calc supply={row.supply ?? 0} vat={row.vat ?? 0} exempt={row.exempt ?? 0} other={row.other ?? 0} amount={row.amount} /></div>
          <hr className="hr" style={{ margin: '16px 0' }} />
          <dl style={{ margin: 0, display: 'grid', gap: 10 }}>
            <Row k="결제일시">{day(row.used_at)} {row.used_time?.slice(0, 5) ?? ''}</Row>
            {row.biz_no && <Row k="사업자등록번호"><span className="mono">{bizFmt(row.biz_no)}</span></Row>}
            {row.approval_no && <Row k="승인번호"><span className="mono">{row.approval_no}</span></Row>}
            {row.merchant_address && <Row k="주소">{row.merchant_address}</Row>}
            <Row k="계정과목">{acct(row) || '미분류'}</Row>
            <Row k="프로젝트">{row.project_code ? <><span className="mono">{row.project_code}</span> {proj?.name ?? ''}</> : '없음'}</Row>
            <Row k="인원">{companions.length + 1}명 (나{companions.map((c) => `, ${c.name}${c.external && c.company ? `(${c.company})` : ''}`).join('')})</Row>
            <Row k="사용 목적">{row.purpose || '없음'}</Row>
            <Row k="검토 상태"><span className={`st ${row.review_status === '확인' ? 's-ok' : row.review_status === '반려' ? 's-bad' : 's-mute'}`}>{row.review_status}</span></Row>
          </dl>
          {/* 재무팀 메모는 길어서 오른쪽 정렬 한 칸 대신 전체 폭에 한 줄씩 끊어 보여 준다 */}
          {row.review_note && (
            <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 12, background: 'var(--sel)' }}>
              <div className="muted" style={lbl}>재무팀 메모</div>
              <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {row.review_note.split(/[.,]\s+/).map((t) => t.replace(/\.$/, '').trim()).filter(Boolean).map((t, i) => (
                  <li key={i} className={/불일치/.test(t) ? 's-bad' : undefined} style={{ fontSize: 14, lineHeight: '20px', color: /불일치/.test(t) ? undefined : 'var(--ink)', overflowWrap: 'anywhere' }}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="log-h" style={{ marginTop: 16, padding: 20 }}>
          <h2 id="log-h" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>처리 기록</h2>
          <ol style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              { t: row.created_at, s: row.image_path ? '촬영해서 등록' : '등록' },
              row.confirmed_at && { t: row.confirmed_at, s: '인식 결과 확인' },
              row.reviewed_at && { t: row.reviewed_at, s: `재무회계팀 ${row.review_status}` },
            ].filter((x): x is { t: string; s: string } => !!x).map((x, i, a) => (
              <li key={i} style={{ position: 'relative', paddingLeft: 24 }}>
                <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 7, width: 8, height: 8, borderRadius: '50%', background: 'var(--accent-2)' }} />
                {i < a.length - 1 && <span aria-hidden="true" style={{ position: 'absolute', left: 3.5, top: 19, bottom: -19, width: 1, background: 'var(--line16)' }} />}
                <div style={{ fontSize: 15, lineHeight: '22px', color: 'var(--ink)' }}>{x.s}</div>
                <div className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{at(x.t)}</div>
              </li>
            ))}
            {row.review_status === '대기' && (
              <li style={{ position: 'relative', paddingLeft: 24 }}>
                <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 7, width: 8, height: 8, borderRadius: '50%', background: 'var(--surface)', boxShadow: 'inset 0 0 0 1.5px var(--line-strong)' }} />
                <div style={{ fontSize: 15, lineHeight: '22px', color: 'var(--ink-3)' }}>재무회계팀 검토 전</div>
              </li>
            )}
          </ol>
        </section>
      </div>
    </MobileShell>
  );
}

const Back = () => (
  <Link to="/m/history" aria-label="기록으로" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: 12, marginLeft: -12, color: 'var(--ink)' }}><ChevronLeft {...I} /></Link>
);

const rowLink = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '8px 0', color: 'inherit' } as const;
const ctl = { flex: 1, minWidth: 0, padding: 0, border: 0, background: 'transparent', font: 'inherit', fontSize: 15, lineHeight: '22px', color: 'var(--ink)', textAlign: 'right', textAlignLast: 'right', outline: 'none' } as const;

function Money({ id, label, v, set, ro, hl }: { id: string; label: string; v: string; set?: (s: string) => void; ro?: boolean; hl?: boolean }) {
  return (
    <div>
      <label className="lbl" htmlFor={id}>{label}</label>
      <div className={`inp${ro ? ' ro' : ''}`} style={{ marginTop: 8, ...(hl ? { borderColor: 'var(--accent-line)', boxShadow: '0 0 0 3px var(--line-soft)' } : {}) }}>
        <input id={id} inputMode="numeric" value={v} readOnly={ro} onChange={(e) => set?.(e.target.value)} style={{ flex: 1, minWidth: 0, padding: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'right', outline: 'none' }} />
        <span className="muted">원</span>
      </div>
    </div>
  );
}

/** 보드 MobileEdit: 금액, 결제일시, 계정, 프로젝트, 사용 목적 수정 */
function Edit({ r, photo, del, accts, projs, done }: { r: MobileReceipt; photo: ReactNode; del: ReactNode; accts: Acct[]; projs: Proj[]; done: () => void }) {
  const f = (n: number | null) => (n == null ? '' : n.toLocaleString('ko-KR'));
  const [total, setTotal] = useState(f(r.amount));
  const [supply, setSupply] = useState(f(r.supply));
  const [vat, setVat] = useState(f(r.vat));
  const [exempt, setExempt] = useState(f(r.exempt));
  const [date, setDate] = useState(r.used_at);
  const [time, setTime] = useState(r.used_time?.slice(0, 5) ?? '');
  const [ac, setAc] = useState(r.account ? `${r.account}|${r.sub_account ?? ''}` : '');
  const [pj, setPj] = useState(r.project_code ?? '');
  const [purpose, setPurpose] = useState(r.purpose ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fmt = (set: (s: string) => void) => (s: string) => { const n = num(s); set(n == null ? '' : n.toLocaleString('ko-KR')); };
  const nTotal = num(total) ?? 0, nVat = num(vat) ?? 0;
  const s = status(r);

  async function save() {
    setErr('');
    if (!nTotal) return setErr('총 결제금액을 넣어 주세요');
    setBusy(true);
    const [account, sub] = ac ? ac.split('|') : [null, null];
    const { error } = await supabase.from('mobile_receipts').update({
      amount: nTotal, supply: num(supply), vat: num(vat), exempt: num(exempt),
      used_at: date, used_time: time || null, account, sub_account: sub || null, project_code: pj || null, purpose: purpose.trim() || null,
    }).eq('id', r.id);
    setBusy(false);
    if (error) return setErr(error.message);
    done();
  }

  return (
    <MobileShell tab={false}>
      <div style={{ padding: '44px 20px 120px' }}>
        <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
          <button type="button" aria-label="수정 취소" onClick={done} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, border: 0, borderRadius: 12, marginLeft: -12, background: 'transparent', color: 'var(--ink)', cursor: 'pointer' }}><ChevronLeft {...I} /></button>
          <span className="ttl" style={{ fontSize: 16, lineHeight: '24px' }}>영수증 수정</span>
        </div>

        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
          <h1 className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>{r.merchant_name_ko || r.merchant}</h1>
          <span className={`tag ${s.cls}`}>{s.label}</span>
        </div>

        {!!r.ai_checks?.length && (
          <section className="panel" aria-label="확인할 점" style={{ marginTop: 16, padding: '16px 20px' }}>
            {r.ai_checks.map((c, i) => <p key={i} className="st s-warn" style={{ display: 'flex', margin: i ? '6px 0 0' : 0, whiteSpace: 'normal' }}>{c}</p>)}
          </section>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>{photo}</div>

        <section className="panel" aria-labelledby="amt-h" style={{ marginTop: 24, padding: 20 }}>
          <h2 id="amt-h" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>금액</h2>
          <div style={{ marginTop: 16 }}><Money id="f-total" label="총 결제금액" v={total} set={fmt(setTotal)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, marginTop: 16 }}>
            <Money id="f-supply" label="과세 공급가액" v={supply} set={fmt(setSupply)} />
            <Money id="f-vat" label="부가세" v={vat} set={fmt(setVat)} />
          </div>
          <div style={{ marginTop: 16 }}><Money id="f-free" label="면세 물품가액" v={exempt} set={fmt(setExempt)} hl={exempt !== f(r.exempt)} /></div>
          <div style={{ marginTop: 16 }}><Calc supply={num(supply) ?? 0} vat={nVat} exempt={num(exempt) ?? 0} other={r.other ?? 0} amount={nTotal} /></div>
          <hr className="hr" style={{ margin: '16px 0' }} />
          <Money id="f-cost" label="비용처리 금액" v={(nTotal - nVat).toLocaleString('ko-KR')} ro />
        </section>

        <section className="panel" aria-label="사용 정보" style={{ marginTop: 16, padding: '0 20px' }}>
          <label style={rowLink}><span className="muted" style={lbl}>결제일자</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={ctl} />
            <input type="time" aria-label="결제 시각" value={time} onChange={(e) => setTime(e.target.value)} style={{ ...ctl, flex: 'none', width: 112 }} />
          </label>
          <label style={{ ...rowLink, borderTop: '1px solid var(--line08)' }}><span className="muted" style={lbl}>계정과목</span>
            <select value={ac} onChange={(e) => setAc(e.target.value)} style={ctl}>
              <option value="">미분류</option>
              {accts.map((a) => <option key={`${a.account}|${a.sub_account}`} value={`${a.account}|${a.sub_account ?? ''}`}>{acct(a)}</option>)}
            </select>
          </label>
          <label style={{ ...rowLink, borderTop: '1px solid var(--line08)' }}><span className="muted" style={lbl}>프로젝트</span>
            <select value={pj} onChange={(e) => setPj(e.target.value)} style={ctl}>
              <option value="">없음</option>
              {projs.map((p) => <option key={p.code} value={p.code}>{p.code} {p.name}</option>)}
            </select>
          </label>
          <label style={{ ...rowLink, borderTop: '1px solid var(--line08)' }}><span className="muted" style={lbl}>사용 목적</span>
            <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="예: 고객사 미팅" style={ctl} />
          </label>
          <div style={{ ...rowLink, borderTop: '1px solid var(--line08)' }}><span className="muted" style={lbl}>인원</span>
            <span style={{ ...ctl, display: 'block' }}>{(r.companions?.length ?? 0) + 1}명 (나{(r.companions ?? []).map((c) => `, ${c.name}`).join('')})</span>
          </div>
        </section>

        {del}
        {err && <p role="alert" className="s-bad" style={{ margin: '12px 0 0', fontSize: 14 }}>{err}</p>}
      </div>

      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 0, width: '100%', maxWidth: 390, padding: '12px 20px 24px', background: 'var(--surface)', borderTop: '1px solid var(--line08)', backdropFilter: 'blur(20px)' }}>
        <button type="button" className="btn btn-m pri" disabled={busy} onClick={save}>저장</button>
      </div>
    </MobileShell>
  );
}
