import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Download, Upload } from 'lucide-react';
import { locationLabel, type ErpRow, type FieldCompare, type FieldName, type FieldResult, type Finding, type Payment, type Receipt, type Verdict, type VerifyResult, type Voucher } from '@t47/core';
import { day, won } from '../../../lib/fmt';
import { downloadCorrections, type Job } from './pipeline';

export type Review = '대기' | '확인' | '반려';
type Tab = Verdict | '전체';

const ic = { size: 18, strokeWidth: 1.5 };
const h2: CSSProperties = { margin: 0, fontSize: 16, lineHeight: '24px', fontWeight: 600, color: 'var(--ink)' };
const small: CSSProperties = { fontSize: 13, lineHeight: '18px' };
const wrap: CSSProperties = { whiteSpace: 'normal' };
const FIELDS: FieldName[] = ['결제일', '거래처', '결제금액', '과세 공급가액', '부가세'];
const RES: Record<FieldResult, string> = { 일치: 's-ok', 불일치: 's-bad', '확인 필요': 's-warn', '해당 없음': 's-mute' };
const TABS: Tab[] = ['불일치', '확인 필요', '일치', '전체'];
const ROLE: Record<ErpRow['kind'], string> = { expense: '비용', vat: '부가세', total: '합계', other: '기타' };

export const pct = (a: number, b: number) => `${b ? (a / b) * 100 : 0}%`;
const show = (v: string | number | null | undefined) => (v == null ? null : typeof v === 'number' ? won(v) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? day(v) : v);
const short = (n: string) => n.replace(/^\[[^\]]+\]\s*/, '');
const rowLabel = (nos: string[]) => nos.map((n, i) => (i ? n.slice(n.lastIndexOf('-')) : n)).join(' ');

/** 쪽 이미지 위에 영수증 위치(bbox) 표시. focus가 있으면 그 영수증만 */
export function PageImage({ job, focus, bad }: { job: Job; focus?: [number, number, number, number] | null; bad?: boolean }) {
  const W = job.location.imageWidth ?? job.res?.width ?? 1;
  const H = job.location.imageHeight ?? job.res?.height ?? 1;
  const s = W / (job.res?.width || W);
  const boxes = focus ? [focus] : (job.res?.receipts ?? []).flatMap((r) => (r.bbox ? [r.bbox.map((n) => n * s) as [number, number, number, number]] : []));
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 12, borderRadius: 9, background: 'var(--ph)' }}>
      <div style={{ position: 'relative', lineHeight: 0 }}>
        <img src={job.url} alt={`${job.fileName} ${job.location.page}쪽`} style={{ display: 'block', maxWidth: '100%', maxHeight: 560, width: 'auto', height: 'auto', border: '1px solid var(--line16)' }} />
        {(job.res?.cardBoxes ?? []).map((b, i) => (
          <div key={`c${i}`} aria-hidden="true" style={{ position: 'absolute', left: pct(b[0] * s, W), top: pct(b[1] * s, H), width: pct(b[2] * s, W), height: pct(b[3] * s, H), background: '#000' }} />
        ))}
        {boxes.map((b, i) => (
          <div key={i} className={bad ? 'hl-bad' : 'hl'} style={{ position: 'absolute', left: pct(b[0], W), top: pct(b[1], H), width: pct(b[2], W), height: pct(b[3], H) }} />
        ))}
      </div>
    </div>
  );
}

function ReviewButtons({ id, value, onReview }: { id: string; value: Review; onReview: (id: string, s: Review) => void }) {
  const b = (s: '확인' | '반려', cls: string) => (
    <button type="button" className={`btn ${value === s ? cls : 'line'}`} aria-pressed={value === s} style={{ height: 32, padding: '0 10px' }}
      onClick={(e) => { e.stopPropagation(); onReview(id, value === s ? '대기' : s); }}>{s}</button>
  );
  return <div style={{ display: 'flex', gap: 6 }}>{b('확인', 'pri')}{b('반려', 'danger')}</div>;
}

function Fixes({ f }: { f: Finding }) {
  return (
    <>
      {f.corrections.map((c) => (
        <div key={c.cell} style={{ marginBottom: 4 }}>
          <div style={{ color: 'var(--ink)' }}><span className="mono">{c.cell}</span> {won(c.current)} → <span style={{ fontWeight: 600 }}>{won(c.recommended)}</span></div>
          <div className="muted" style={small}>{c.reason}</div>
        </div>
      ))}
    </>
  );
}

function Cmp({ c }: { c?: FieldCompare }) {
  if (!c) return <td />;
  const num = typeof c.erp === 'number' || typeof c.receipt === 'number';
  const differs = c.result !== '일치' && show(c.receipt) !== show(c.erp);
  return (
    <td className={num ? 'num' : undefined} style={c.field === '거래처' ? wrap : undefined}>
      <div style={{ color: 'var(--ink)' }}>{show(c.erp) ?? <span className="muted">없음</span>}</div>
      <div className={`st ${RES[c.result]}`} style={small}>{c.result}</div>
      {differs && <div className="muted" style={small}>영수증 {show(c.receipt) ?? '읽지 못함'}</div>}
    </td>
  );
}

interface Props {
  result: VerifyResult; vouchers: Voucher[]; receipts: Receipt[]; jobs: Job[];
  saved: '' | 'ok' | 'fail'; reviews: Record<string, Review>; onReview: (id: string, s: Review) => void; onReset: () => void; failed: ReactNode;
}

export function Results({ result, vouchers, receipts, jobs, saved, reviews, onReview, onReset, failed }: Props) {
  const [tab, setTab] = useState<Tab>(result.counts['불일치'] ? '불일치' : '전체');
  const [sel, setSel] = useState<string | null>(null);
  const payments = useMemo(() => new Map(vouchers.flatMap((v) => v.payments.map((p) => [p.id, p] as const))), [vouchers]);
  const recs = useMemo(() => new Map(receipts.map((r) => [r.id, r])), [receipts]);
  const pages = new Map(jobs.map((j) => [j.key, j]));
  const pass = (f: Finding) => tab === '전체' || f.verdict === tab;
  const main = result.findings.filter((f) => (f.kind === 'receipt' || f.kind === 'unscoped') && pass(f));
  const missing = result.findings.filter((f) => f.kind === 'missing_receipt' && pass(f));
  const dups = result.findings.filter((f) => f.kind === 'duplicate' && pass(f));
  const totals = result.findings.filter((f) => f.kind === 'voucher_total');
  const nav = [...main, ...missing, ...dups, ...totals];
  const rv = (id: string) => reviews[id] ?? '대기';
  const total = result.counts['일치'] + result.counts['불일치'] + result.counts['확인 필요'];

  const cur = sel ? nav.find((f) => f.id === sel) : undefined;
  if (cur)
    return (
      <Detail f={cur} i={nav.indexOf(cur)} n={nav.length} tab={tab} onNav={(d) => setSel(nav[(nav.indexOf(cur) + d + nav.length) % nav.length].id)} onBack={() => setSel(null)}
        voucher={vouchers.find((v) => v.voucherNo === cur.voucherNo)} payments={payments} receipt={cur.receiptId ? recs.get(cur.receiptId) : undefined}
        job={cur.location ? pages.get(cur.location.imageKey) : undefined} review={rv(cur.id)} onReview={onReview} />
    );

  const open = (f: Finding) => setSel(f.id);
  return (
    <div style={{ minWidth: 0, padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>검증 결과</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {saved === 'ok' && <span className="st s-ok">저장함</span>}
          {saved === 'fail' && <span className="st s-warn">저장 못 함</span>}
          <button type="button" className="btn pri" disabled={!result.corrections.length} style={result.corrections.length ? undefined : { opacity: 0.5, cursor: 'default' }} onClick={() => downloadCorrections(result.corrections)}><Download {...ic} />결과 엑셀</button>
        </div>
      </div>

      <div className="seg" role="tablist" aria-label="판정" style={{ alignSelf: 'flex-start' }}>
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t} <span className={tab === t ? undefined : 'muted'}>{t === '전체' ? total : result.counts[t]}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <button type="button" className="btn line" onClick={onReset}><Upload {...ic} />자료 올리기</button>
      </div>

      {failed}

      {main.length > 0 && (
        <section className="panel" aria-label="영수증 판정" style={{ overflow: 'clip' }}>
          <table className="tbl" style={{ fontSize: 14, lineHeight: '20px' }}>
            <thead><tr>
              <th scope="col" style={{ width: '8%' }}>판정</th>
              <th scope="col" style={{ width: '15%' }}>전표행번호와 원본</th>
              <th scope="col" style={{ width: '8%' }}>결제일</th>
              <th scope="col" style={{ width: '13%' }}>거래처</th>
              <th scope="col" className="num" style={{ width: '9%' }}>결제금액</th>
              <th scope="col" className="num" style={{ width: '9%' }}>과세 공급가액</th>
              <th scope="col" className="num" style={{ width: '8%' }}>부가세</th>
              <th scope="col" style={{ width: '18%' }}>수정 권장</th>
              <th scope="col" style={{ width: '12%' }}>검증 확인</th>
            </tr></thead>
            <tbody>
              {main.map((f) => (
                <tr key={f.id} onClick={() => open(f)} style={{ cursor: 'pointer' }}>
                  <td><span className={`st ${RES[f.verdict]}`}>{f.verdict}</span></td>
                  <td style={wrap}>
                    <button type="button" className="mono" onClick={(e) => { e.stopPropagation(); open(f); }} style={{ padding: 0, border: 0, background: 'none', font: 'inherit', color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}>{f.paymentId ?? '연결 안 됨'}</button>
                    {f.location && <div className="muted" style={{ ...small, marginTop: 2 }}>{short(f.location.fileName)} {f.location.page}쪽</div>}
                  </td>
                  {f.compares.length ? (
                    FIELDS.map((k) => <Cmp key={k} c={f.compares.find((c) => c.field === k)} />)
                  ) : (
                    <td colSpan={5} style={wrap}><span className="muted" style={small}>{f.reason}</span></td>
                  )}
                  <td style={wrap}><Fixes f={f} /></td>
                  <td><ReviewButtons id={f.id} value={rv(f.id)} onReview={onReview} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {missing.length > 0 && (
        <section className="panel" aria-labelledby="g1-t" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: 16 }}>
            <h2 id="g1-t" style={h2}>영수증 없는 전표 행</h2>
            <span className="st s-warn">영수증 누락 의심 {missing.length}</span>
          </div>
          <table className="tbl" style={{ borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
            <thead><tr>
              <th scope="col" style={{ width: '22%' }}>전표행번호</th>
              <th scope="col" style={{ width: '11%' }}>결제일</th>
              <th scope="col" style={{ width: '22%' }}>거래처</th>
              <th scope="col" className="num" style={{ width: '13%' }}>결제금액 (원)</th>
              <th scope="col" style={{ width: '20%' }}>과세 공급가액, 부가세</th>
              <th scope="col" style={{ width: '12%' }}>검증 확인</th>
            </tr></thead>
            <tbody>
              {missing.map((f) => {
                const p = f.paymentId ? payments.get(f.paymentId) : undefined;
                return (
                  <tr key={f.id} onClick={() => open(f)} style={{ cursor: 'pointer' }}>
                    <td className="mono" style={{ fontSize: 13, color: 'var(--ink)' }}>{rowLabel(f.rowNos)}</td>
                    <td>{show(p?.date)}</td>
                    <td style={{ ...wrap, color: 'var(--ink)' }}>{p?.merchant}</td>
                    <td className="num" style={{ color: 'var(--ink)' }}>{won(p?.total)}</td>
                    <td className="muted">{p?.supply != null ? `${won(p.supply)}, ${won(p.vat)}` : ''}</td>
                    <td><ReviewButtons id={f.id} value={rv(f.id)} onReview={onReview} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {dups.length > 0 && (
        <section className="panel" aria-labelledby="g3-t" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: 16 }}>
            <h2 id="g3-t" style={h2}>중복 의심</h2>
            <span className="st s-info">중복 제외 {dups.length}</span>
          </div>
          <table className="tbl" style={{ borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
            <thead><tr>
              <th scope="col" style={{ width: '20%' }}>원본 위치</th>
              <th scope="col" style={{ width: '10%' }}>결제일</th>
              <th scope="col" style={{ width: '16%' }}>거래처</th>
              <th scope="col" className="num" style={{ width: '10%' }}>결제금액 (원)</th>
              <th scope="col" style={{ width: '32%' }}>근거</th>
              <th scope="col" style={{ width: '12%' }}>검증 확인</th>
            </tr></thead>
            <tbody>
              {dups.map((f) => {
                const r = f.receiptId ? recs.get(f.receiptId) : undefined;
                return (
                  <tr key={f.id} onClick={() => open(f)} style={{ cursor: 'pointer' }}>
                    <td style={wrap}>{f.location && locationLabel(f.location)}</td>
                    <td>{show(r?.payDate)}</td>
                    <td style={{ ...wrap, color: 'var(--ink)' }}>{r?.merchantName}</td>
                    <td className="num" style={{ color: 'var(--ink)' }}>{won(r?.total)}</td>
                    <td className="muted" style={{ ...wrap, ...small }}>{f.reason}</td>
                    <td><ReviewButtons id={f.id} value={rv(f.id)} onReview={onReview} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {totals.length > 0 && (
        <section className="panel" aria-labelledby="g4-t" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: 16 }}>
            <h2 id="g4-t" style={h2}>전표 합계행</h2>
          </div>
          <table className="tbl" style={{ borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
            <thead><tr>
              <th scope="col" style={{ width: '20%' }}>전표행번호</th>
              <th scope="col" style={{ width: '28%' }}>수정 권장</th>
              <th scope="col" style={{ width: '40%' }}>근거</th>
              <th scope="col" style={{ width: '12%' }}>검증 확인</th>
            </tr></thead>
            <tbody>
              {totals.map((f) => (
                <tr key={f.id} onClick={() => open(f)} style={{ cursor: 'pointer' }}>
                  <td className="mono" style={{ fontSize: 13, color: 'var(--ink)' }}>{f.rowNos[0]}</td>
                  <td style={wrap}>{f.corrections.map((c) => <div key={c.cell} style={{ color: 'var(--ink)' }}><span className="mono">{c.cell}</span> {won(c.current)} → <span style={{ fontWeight: 600 }}>{won(c.recommended)}</span></div>)}</td>
                  <td className="muted" style={{ ...wrap, ...small }}>{f.corrections[0]?.reason}</td>
                  <td><ReviewButtons id={f.id} value={rv(f.id)} onReview={onReview} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

interface DetailProps {
  f: Finding; i: number; n: number; tab: Tab; onNav: (d: number) => void; onBack: () => void;
  voucher?: Voucher; payments: Map<string, Payment>; receipt?: Receipt; job?: Job; review: Review; onReview: (id: string, s: Review) => void;
}

function Detail({ f, i, n, tab, onNav, onBack, voucher, payments, receipt, job, review, onReview }: DetailProps) {
  const p = f.paymentId ? payments.get(f.paymentId) : undefined;
  const fixCells = new Set(f.corrections.map((c) => c.cell));
  const cands = f.paymentId ? [] : f.candidates.flatMap((id) => payments.get(id) ?? []);
  const rows: { r: ErpRow; role?: string }[] = [
    ...(p ? [{ r: p.expense }, ...(p.vatRow ? [{ r: p.vatRow }] : [])] : []),
    ...cands.flatMap((c) => [{ r: c.expense, role: '후보' }, ...(c.vatRow ? [{ r: c.vatRow, role: '후보' }] : [])]),
    ...(voucher?.totalRow && (p || f.kind === 'voucher_total') ? [{ r: voucher.totalRow }] : []),
  ];
  const title = receipt?.merchantName ?? p?.merchant ?? (f.kind === 'voucher_total' ? `${f.voucherNo} 합계` : '영수증');
  const cell = (r: ErpRow, col: 'P' | 'Q' | 'R') => (fixCells.has(`${col}${r.sheetRow}`) ? 'num diff' : 'num');
  const muted = { color: 'var(--ink-4)' };

  return (
    <div style={{ minWidth: 0, padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}>
            <button type="button" onClick={onBack} style={{ padding: 0, border: 0, background: 'none', font: 'inherit', fontWeight: 600, color: 'var(--brand-ink)', cursor: 'pointer' }}>검증 결과</button> › {tab}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 600, color: 'var(--ink)' }}>{title}</h1>
            <span className={`tag ${RES[f.verdict]}`}>{f.verdict}</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn line" aria-label="이전 건" style={{ width: 36, padding: 0 }} onClick={() => onNav(-1)}><ChevronLeft {...ic} /></button>
          <span style={{ minWidth: 52, textAlign: 'center', fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink)' }}>{i + 1} / {n}</span>
          <button type="button" className="btn line" aria-label="다음 건" style={{ width: 36, padding: 0 }} onClick={() => onNav(1)}><ChevronRight {...ic} /></button>
          <span style={{ width: 1, height: 24, margin: '0 4px', background: 'var(--fill12)' }} />
          <ReviewButtons id={f.id} value={review} onReview={onReview} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 4fr) minmax(0, 8fr)', gap: 24, alignItems: 'start' }}>
        <section className="panel" aria-labelledby="src-t" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 id="src-t" style={h2}>영수증 원본</h2>
            {job?.url && !job.res?.cardBoxes?.length && <a href={job.url} target="_blank" rel="noreferrer" style={{ fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>원본 열기</a>}
          </div>
          {f.location ? (
            <>
              <div style={{ fontSize: 13, lineHeight: '20px', color: 'var(--ink)' }}>{locationLabel(f.location)}</div>
              {job?.url && <PageImage job={job} focus={f.location.bbox} bad={f.verdict === '불일치'} />}
            </>
          ) : <p className="muted" style={{ margin: 0, fontSize: 14 }}>영수증 없음</p>}
          {receipt && (
            <>
              <hr className="hr" />
              <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '6px 16px', fontSize: 14, lineHeight: '20px' }}>
                <dt className="muted">결제 일시</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{receipt.payDate ? `${day(receipt.payDate)} ${receipt.payTime ?? ''}` : '읽지 못함'}</dd>
                <dt className="muted">사업자번호</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{receipt.bizNo ?? '없음'}</dd>
                <dt className="muted">합계</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{won(receipt.total) || '읽지 못함'}</dd>
                <dt className="muted">과세 공급가액</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{won(receipt.taxableSupply)}</dd>
                <dt className="muted">부가세</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{receipt.vatStatus === 'printed' ? won(receipt.vat) : receipt.vatStatus === 'not_shown' ? '구분 없음' : '읽지 못함'}</dd>
                {receipt.exempt ? <><dt className="muted">면세</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{won(receipt.exempt)}</dd></> : null}
                {receipt.other ? <><dt className="muted">기타</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{won(receipt.other)} {receipt.otherNote ?? ''}</dd></> : null}
                {receipt.currency !== 'KRW' && <><dt className="muted">외화</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{receipt.currency} {receipt.foreignTotal}</dd></>}
                {receipt.approvalNo && <><dt className="muted">승인번호</dt><dd className="mono" style={{ margin: 0, color: 'var(--ink)' }}>{receipt.approvalNo}</dd></>}
                {[...receipt.checks, ...receipt.readNotes].length > 0 && <><dt className="muted">판독 메모</dt><dd className="s-warn" style={{ margin: 0 }}>{[...receipt.checks, ...receipt.readNotes].join(', ')}</dd></>}
              </dl>
            </>
          )}
        </section>

        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
          {rows.length > 0 && (
            <section className="panel" aria-labelledby="rows-t" style={{ overflowX: 'auto' }}>
              <div style={{ padding: 16 }}><h2 id="rows-t" style={h2}>전표 행</h2></div>
              <table className="tbl" style={{ borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
                <thead><tr>
                  <th scope="col">전표행번호</th><th scope="col">역할</th><th scope="col">계정과목</th>
                  <th scope="col" className="num">관리항목값2</th><th scope="col" className="num">차변 (원)</th><th scope="col" className="num">대변 (원)</th><th scope="col">관리항목값3</th>
                </tr></thead>
                <tbody>
                  {rows.map(({ r, role }) => (
                    <tr key={r.rowNo} style={r.kind === 'total' ? muted : undefined}>
                      <td className="mono" style={{ fontSize: 13, color: r.kind === 'total' ? undefined : 'var(--ink)' }}>{r.rowNo}</td>
                      <td>{role ?? ROLE[r.kind]}</td>
                      <td>{r.account}</td>
                      <td className={cell(r, 'P')}>{typeof r.mgmt2 === 'number' ? won(r.mgmt2) : r.mgmt2}</td>
                      <td className={cell(r, 'Q')}>{won(r.debit)}</td>
                      <td className={cell(r, 'R')}>{won(r.credit)}</td>
                      <td>{r.payDate ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="panel" aria-labelledby="cmp-t" style={{ overflow: 'hidden' }}>
            <h2 id="cmp-t" style={{ ...h2, padding: 16 }}>비교</h2>
            {f.compares.length > 0 && (
              <table className="tbl" style={{ borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
                <thead><tr>
                  <th scope="col" style={{ width: '18%' }}>항목</th>
                  <th scope="col" className="num" style={{ width: '22%' }}>영수증</th>
                  <th scope="col" style={{ width: '8%', textAlign: 'center' }}>대조</th>
                  <th scope="col" className="num" style={{ width: '22%' }}>ERP 전표</th>
                  <th scope="col" style={{ width: '30%' }}>결과</th>
                </tr></thead>
                <tbody>
                  {f.compares.map((c) => {
                    const bad = c.result === '불일치';
                    return (
                      <tr key={c.field}>
                        <td style={bad ? { fontWeight: 500, color: 'var(--ink)' } : undefined}>{c.field}</td>
                        <td className="num" style={{ ...wrap, ...(bad ? { fontWeight: 500, color: 'var(--ink)' } : {}) }}>{show(c.receipt) ?? <span className="muted">읽지 못함</span>}</td>
                        <td style={{ textAlign: 'center' }}>{c.result === '일치' ? <span className="eq" style={{ fontSize: 17 }}>=</span> : bad ? <span className="neq" style={{ fontSize: 17 }}>≠</span> : <span className="muted">?</span>}</td>
                        <td className={bad ? 'num diff' : 'num'} style={wrap}>{show(c.erp)}</td>
                        <td style={wrap}><span className={`st ${RES[c.result]}`}>{c.result}</span>{c.note && <span style={{ marginLeft: 8, fontSize: 13, color: 'var(--ink)' }}>{c.note}</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p style={{ margin: 0, display: 'flex', gap: 12, padding: '14px 16px', borderTop: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>
              <span style={{ flex: 'none', fontWeight: 500 }}>판단 이유</span><span className="muted">{f.reason}</span>
            </p>
          </section>

          {f.corrections.length > 0 && (
            <section className="panel" aria-labelledby="fix-t" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 id="fix-t" style={h2}>수정 권장</h2>
              {f.corrections.map((c) => (
                <div key={c.cell} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'auto auto minmax(0, 1fr)', gap: 32, alignItems: 'end', padding: 16, borderRadius: 9, background: 'var(--surface-2)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>전표행번호</span>
                      <span className="mono" style={{ fontSize: 15, lineHeight: '28px', color: 'var(--ink)' }}>{c.rowNo}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>열</span>
                      <span style={{ lineHeight: '28px', color: 'var(--ink)' }}>{c.columnName} <span className="mono muted" style={{ fontSize: 13 }}>{c.cell}</span></span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>현재값 → 권장값</span>
                      <span style={{ fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap' }}><span style={{ fontWeight: 500, color: 'var(--ink-3)', textDecoration: 'line-through' }}>{won(c.current)}원</span> → {won(c.recommended)}원</span>
                    </div>
                  </div>
                  <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', gap: '6px 16px', fontSize: 14, lineHeight: '20px' }}>
                    <dt className="muted">근거</dt><dd style={{ margin: 0, color: 'var(--ink)' }}>{c.reason}</dd>
                  </dl>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
