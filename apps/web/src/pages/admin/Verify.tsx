import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { FileSpreadsheet, RotateCw, Upload, X, Zap } from 'lucide-react';
import { buildVouchers, parseErpWorkbook, verify, voucherNoFromFileName, type ErpRow, type Stage, type Voucher } from '@t47/core';
import { WebShell } from '../../layouts/WebShell';
import { ADMIN_NAV } from '../../layouts/nav';
import { recognize } from '../../lib/recognize';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { fileJobs, saveRun, stageOf, toReceipts, type Job } from './verify/pipeline';
import { PageImage, Results, pct, type Review } from './verify/Results';

const ic = { size: 18, strokeWidth: 1.5 };
const h2: CSSProperties = { margin: 0, fontSize: 16, lineHeight: '24px' };
const foot: CSSProperties = { borderTop: '1px solid var(--line08)', borderBottom: 0, background: 'var(--surface-2)', fontWeight: 600, color: 'var(--ink)' };
const STAGES: [Stage, string][] = [['기본', '기본 PPTX'], ['일반', '일반 PDF'], ['심화', '심화 XLSX']];
// 사내 LLM은 한 번에 1건, Supabase(Claude)는 4건씩
const CONCURRENCY = import.meta.env.VITE_RECOGNIZE_URL ? 1 : 4;
const ext = (n: string) => n.split('.').pop()!.toUpperCase();
const hhmm = (d: Date) => `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

interface Erp { name: string; at: Date; rows: ErpRow[]; vouchers: Voucher[] }

export default function Page() {
  const { session } = useSession();
  const [erp, setErp] = useState<Erp | null>(null);
  const [erpErr, setErpErr] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<Stage>('기본');
  const [phase, setPhase] = useState<'upload' | 'run' | 'result'>('upload');
  const [over, setOver] = useState(false);
  const jobs = useRef<Job[]>([]);
  const [tick, bump] = useReducer((x: number) => x + 1, 0);
  const stop = useRef(false);
  const devMax = useRef<number | undefined>(undefined);
  const runId = useRef<string | null>(null);
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const [saved, setSaved] = useState<'' | 'ok' | 'fail'>('');
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const erpInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function addFiles(list: File[]) {
    const receipts: File[] = [];
    for (const f of list) {
      if (voucherNoFromFileName(f.name)) receipts.push(f);
      else if (/\.xlsx?$/i.test(f.name)) {
        try {
          const rows = parseErpWorkbook(await f.arrayBuffer());
          setErp({ name: f.name, at: new Date(), rows, vouchers: buildVouchers(rows) });
          setErpErr(null);
        } catch (e) {
          setErpErr(`${f.name}: ${(e as Error).message}`);
        }
      }
    }
    if (receipts.length)
      setFiles((cur) => {
        const next = [...cur.filter((c) => !receipts.some((r) => r.name === c.name)), ...receipts];
        setStage(stageOf(next.map((n) => n.name)));
        return next;
      });
  }

  async function runOne(j: Job) {
    j.status = 'run';
    j.error = undefined;
    bump();
    try {
      const blob = await j.load();
      j.url ??= URL.createObjectURL(blob);
      j.res = await recognize(blob);
      j.status = 'done';
    } catch (e) {
      j.status = 'fail';
      j.error = (e as Error).message;
    }
    bump();
  }

  async function runAll(list: Job[]) {
    stop.current = false;
    let i = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      while (i < list.length && !stop.current) await runOne(list[i++]);
    }));
  }

  async function start() {
    if (!erp || !files.length) return;
    jobs.current.forEach((j) => j.url && URL.revokeObjectURL(j.url));
    jobs.current = [];
    runId.current = null;
    setSaved('');
    setReviews({});
    setPhase('run');
    for (const f of files) {
      try {
        const js = await fileJobs(f);
        jobs.current.push(...(devMax.current != null ? js.slice(0, devMax.current) : js));
      } catch (e) {
        jobs.current.push({ key: `${f.name}#0`, fileName: f.name, location: { fileName: f.name, fileType: 'image', page: 0, imageIndex: 0, imageKey: `${f.name}#0` }, status: 'fail', error: `파일을 열지 못함: ${(e as Error).message}`, load: () => Promise.reject(new Error('파일을 열지 못함')) });
      }
      bump();
    }
    await runAll(jobs.current);
    setPhase('result');
  }

  const retry = async (list: Job[]) => { await runAll(list); bump(); };

  // 개발용: 헤드리스 브라우저에서 파일을 넣는 통로
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__verifyFiles = (fs: File[], maxPagesPerFile?: number) => { devMax.current = maxPagesPerFile; return addFiles(fs); };
    w.__verifyStart = start;
    w.__verifyState = () => ({ phase, jobs: jobs.current.map((j) => ({ key: j.key, status: j.status, error: j.error, n: j.res?.receipts.length, provider: j.res?.provider })), result, saved, runId: runId.current });
  });

  const all = jobs.current;
  const running = all.some((j) => j.status === 'run');
  const fileNos = useMemo(() => new Set(files.map((f) => voucherNoFromFileName(f.name))), [files]);
  const scoped = useMemo(() => (erp?.vouchers ?? []).filter((v) => fileNos.has(v.voucherNo)), [erp, fileNos]);
  const receipts = useMemo(() => toReceipts(all), [tick, all]);
  const result = useMemo(() => (phase === 'result' ? verify(scoped, receipts) : null), [phase, scoped, receipts]);
  const model = [...new Set(all.map((j) => j.res?.provider).filter(Boolean))].join(', ');

  // 결과가 나오면 저장. 저장이 실패해도 결과 화면은 그대로 쓴다
  useEffect(() => {
    if (!result || running) return;
    saveChain.current = saveChain.current.then(async () => {
      try {
        runId.current = await saveRun(runId.current, stage, model, scoped, receipts, result);
        setSaved('ok');
      } catch (e) {
        console.warn('검증 결과 저장 실패', e);
        setSaved('fail');
      }
    });
  }, [result, running]);

  async function review(id: string, status: Review) {
    setReviews((r) => ({ ...r, [id]: status }));
    if (!runId.current) return;
    const { error } = await supabase.from('findings')
      .update({ review_status: status, reviewed_by: session?.user.id ?? null, reviewed_at: status === '대기' ? null : new Date().toISOString() })
      .eq('run_id', runId.current).eq('id', id);
    if (error) console.warn('검증 확인 저장 실패', error);
  }

  const reset = () => { stop.current = true; setPhase('upload'); };

  if (phase === 'result' && result)
    return (
      <WebShell nav={ADMIN_NAV} admin>
        <Results result={result} vouchers={scoped} receipts={receipts} jobs={all} saved={saved} reviews={reviews} onReview={review} onReset={reset}
          failed={<Unread jobs={all} running={running} onRetry={retry} />} />
      </WebShell>
    );

  const erpRows = erp?.rows ?? [];
  const nk = (k: ErpRow['kind']) => erpRows.filter((r) => r.kind === k).length;
  const missing = files.filter((f) => !erp?.vouchers.some((v) => v.voucherNo === voucherNoFromFileName(f.name)));

  return (
    <WebShell nav={ADMIN_NAV} admin>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (phase === 'upload') addFiles([...e.dataTransfer.files]); }}
        style={{ minWidth: 0, padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}
      >
        <input ref={erpInput} type="file" accept=".xlsx,.xls" hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input ref={fileInput} type="file" multiple accept=".pdf,.pptx,.xlsx,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />

        {phase === 'upload' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>자료 올리기</h1>
              <button type="button" className="btn pri" disabled={!erp || !files.length} style={!erp || !files.length ? { opacity: 0.5, cursor: 'default' } : undefined} onClick={start}><Zap {...ic} />자동 매칭 시작</button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div className="seg" role="tablist" aria-label="시연 단계">
                {STAGES.map(([s, label]) => <button key={s} type="button" role="tab" aria-selected={stage === s} onClick={() => setStage(s)}>{label}</button>)}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 5fr) minmax(0, 7fr)', gap: 24, alignItems: 'start' }}>
              <section className="panel" aria-labelledby="h-erp" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h2 id="h-erp" className="ttl" style={h2}>ERP 엑셀</h2>
                  {erp ? <span className="st s-ok">읽음</span> : erpErr ? <span className="st s-bad">읽지 못함</span> : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: 9, background: 'var(--sel)', color: 'var(--brand-ink)' }}><FileSpreadsheet {...ic} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {erp ? (
                      <>
                        <div style={{ color: 'var(--ink)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{erp.name}</div>
                        <div className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{hhmm(erp.at)}</div>
                      </>
                    ) : <div className="muted" style={{ fontSize: 14 }}>전표 엑셀을 고르거나 끌어 놓기</div>}
                  </div>
                  <button type="button" className="btn line" onClick={() => erpInput.current?.click()}>{erp ? '바꾸기' : '파일 고르기'}</button>
                </div>
                {erpErr && <p className="s-bad" style={{ margin: 0, fontSize: 13, lineHeight: '18px' }}>{erpErr}</p>}

                {erp && (
                  <>
                    <hr className="hr" />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                        <span className="ttl" style={{ fontSize: 14, lineHeight: '20px' }}>행 구성</span>
                        <span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>{erpRows.length}행</span>
                      </div>
                      <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>
                        <RowKind n={nk('expense')} label="비용행" hint="P = 세목, Q = 비용액" />
                        <RowKind n={nk('vat')} label="부가세대급금" hint="P = 과세 공급가액, Q = 부가세, AA = 결제일" />
                        <RowKind n={nk('total')} label="집계에서 뺀 합계행" hint="미지급금원화-법인카드, R = 전표 전체 합계" mute />
                        {nk('other') > 0 && <RowKind n={nk('other')} label="기타 행" hint="비용, 부가세, 합계가 아닌 행" mute />}
                      </ul>
                    </div>
                    {scoped.length > 0 && (
                      <>
                        <hr className="hr" />
                        <div style={{ fontSize: 13, lineHeight: '18px' }}>
                          <span className="muted">이번 세트 전표</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px', marginTop: 4, color: 'var(--ink)' }}>
                            {scoped.map((v) => <span key={v.voucherNo} style={{ display: 'inline-flex', gap: 8 }}><span className="mono">{v.voucherNo}</span><span>{v.rows.length}행</span></span>)}
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}
              </section>

              <section className="panel" aria-labelledby="h-src" style={{ overflow: 'clip' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '24px 24px 16px' }}>
                  <h2 id="h-src" className="ttl" style={h2}>영수증 원본</h2>
                  {erp && files.length > 0 && (missing.length ? <span className="st s-warn">전표 없는 파일 {missing.length}개</span> : <span className="st s-ok">{files.length}개 모두 전표 있음</span>)}
                </div>
                <div style={{ margin: '0 24px 20px', display: 'flex', alignItems: 'center', gap: 16, padding: '18px 20px', border: `1px dashed ${over ? 'var(--brand-ink)' : 'var(--line24)'}`, borderRadius: 9, background: over ? 'var(--sel)' : 'var(--surface-2)' }}>
                  <span style={{ display: 'inline-flex', color: 'var(--brand-ink)' }}><Upload {...ic} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: 'var(--ink)', fontSize: 14, lineHeight: '20px', fontWeight: 500 }}>영수증 원본 파일을 끌어 놓기</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>{['PDF', 'PPTX', 'XLSX', 'JPG'].map((t) => <span key={t} className="tag s-mute">{t}</span>)}</div>
                  </div>
                  <button type="button" className="btn line" onClick={() => fileInput.current?.click()}>파일 고르기</button>
                </div>
                {files.length > 0 && (
                  <table className="tbl" style={{ borderTop: '1px solid var(--line08)' }}>
                    <thead><tr>
                      <th scope="col" style={{ width: '52%' }}>파일</th>
                      <th scope="col" style={{ width: '12%' }}>형식</th>
                      <th scope="col" className="num" style={{ width: '12%' }}>비용행</th>
                      <th scope="col" style={{ width: '16%' }}>전표</th>
                      <th scope="col" style={{ width: '8%' }}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>빼기</span></th>
                    </tr></thead>
                    <tbody>
                      {files.map((f) => {
                        const v = erp?.vouchers.find((x) => x.voucherNo === voucherNoFromFileName(f.name));
                        return (
                          <tr key={f.name}>
                            <td style={{ color: 'var(--ink)', whiteSpace: 'normal' }}>{f.name}</td>
                            <td>{ext(f.name)}</td>
                            <td className="num">{v ? v.payments.length : ''}</td>
                            <td>{!erp ? <span className="st s-mute">엑셀 대기</span> : v ? <span className="st s-ok">있음</span> : <span className="st s-warn">없음</span>}</td>
                            <td><button type="button" aria-label={`${f.name} 빼기`} onClick={() => setFiles((c) => c.filter((x) => x !== f))} style={{ display: 'inline-flex', padding: 0, border: 0, background: 'none', color: 'var(--ink-3)', cursor: 'pointer' }}><X {...ic} /></button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot><tr>
                      <td style={foot}>합계 {files.length}개</td><td style={foot}></td>
                      <td className="num" style={foot}>{files.reduce((s, f) => s + (erp?.vouchers.find((x) => x.voucherNo === voucherNoFromFileName(f.name))?.payments.length ?? 0), 0)}</td>
                      <td style={foot}></td><td style={foot}></td>
                    </tr></tfoot>
                  </table>
                )}
              </section>
            </div>
          </>
        ) : (
          <Progress jobs={all} running={running} onStop={() => { stop.current = true; }} onRetry={retry} />
        )}
      </div>
    </WebShell>
  );
}

function RowKind({ n, label, hint, mute }: { n: number; label: string; hint: string; mute?: boolean }) {
  return (
    <li style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--line08)' }}>
      <span className={mute ? 'num muted' : 'num'} style={{ width: 40, textAlign: 'right', fontSize: 16, fontWeight: 600, color: mute ? undefined : 'var(--ink)' }}>{n}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className={mute ? 'muted' : 'ttl'} style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500 }}>{label}</span>
        <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px' }}>{hint}</span>
      </span>
    </li>
  );
}

function Progress({ jobs, running, onStop, onRetry }: { jobs: Job[]; running: boolean; onStop: () => void; onRetry: (j: Job[]) => void }) {
  const done = jobs.filter((j) => j.status === 'done');
  const fail = jobs.filter((j) => j.status === 'fail');
  const found = done.reduce((s, j) => s + (j.res?.receipts.length ?? 0), 0);
  const last = [...done].reverse().find((j) => j.url);
  const byFile = [...new Set(jobs.map((j) => j.fileName))].map((name) => ({ name, list: jobs.filter((j) => j.fileName === name) }));
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>자동 매칭</h1>
        <button type="button" className="btn line" onClick={onStop} disabled={!running}>멈추기</button>
      </div>

      <section className="panel" aria-labelledby="h-prog" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h2 id="h-prog" className="muted" style={{ margin: 0, fontSize: 13, lineHeight: '18px', fontWeight: 500 }}>쪽 읽기</h2>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}><span style={{ fontSize: 28, lineHeight: '36px', fontWeight: 600, color: 'var(--ink)' }}>{done.length}</span><span className="muted">/ {jobs.length}쪽</span></div>
        </div>
        <div role="progressbar" aria-label={`${jobs.length}쪽 중 ${done.length}쪽 읽음`} aria-valuemin={0} aria-valuemax={jobs.length} aria-valuenow={done.length} style={{ display: 'flex', height: 8, borderRadius: 2, background: 'var(--sel)', overflow: 'hidden' }}>
          <div style={{ width: pct(done.length, jobs.length), background: 'var(--brand)' }} />
          {fail.length > 0 && <div style={{ width: pct(fail.length, jobs.length), marginLeft: 2, background: 'var(--warn-fill)' }} />}
        </div>
        <dl style={{ margin: 0, display: 'flex', alignItems: 'center', fontSize: 14, lineHeight: '20px' }}>
          <div style={{ display: 'flex', gap: 6, paddingRight: 20 }}><dt className="muted">찾은 영수증</dt><dd style={{ margin: 0, fontWeight: 600, color: 'var(--ink)' }}>{found}장</dd></div>
          {fail.length > 0 && <div style={{ display: 'flex', gap: 6, padding: '0 20px', borderLeft: '1px solid var(--line08)' }}><dt className="muted">못 읽은 쪽</dt><dd className="s-warn" style={{ margin: 0, fontWeight: 600 }}>{fail.length}쪽</dd></div>}
        </dl>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 7fr) minmax(0, 5fr)', gap: 24, alignItems: 'start' }}>
        <section className="panel" aria-labelledby="h-page" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <div>
              <h2 id="h-page" className="ttl" style={h2}>방금 읽은 쪽</h2>
              {last && <p className="muted" style={{ margin: '2px 0 0', fontSize: 13, lineHeight: '18px' }}>{last.fileName} {last.location.page}쪽</p>}
            </div>
            {running && <span className="st s-info">읽는 중</span>}
          </div>
          {last?.res ? <PageImage job={last} /> : <div style={{ aspectRatio: '16 / 9', borderRadius: 4, background: 'var(--ph)' }} />}
        </section>
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <Unread jobs={jobs} running={running} onRetry={onRetry} />
          <section className="panel" aria-labelledby="h-files" style={{ overflow: 'clip' }}>
            <div style={{ padding: '18px 24px' }}><h2 id="h-files" className="ttl" style={h2}>파일별 진행</h2></div>
            <table className="tbl" style={{ borderTop: '1px solid var(--line08)' }}>
              <thead><tr>
                <th scope="col" style={{ width: '40%' }}>파일</th>
                <th scope="col" className="num" style={{ width: '12%' }}>쪽</th>
                <th scope="col" className="num" style={{ width: '12%' }}>찾음</th>
                <th scope="col" style={{ width: '20%' }}>읽기</th>
                <th scope="col" style={{ width: '16%' }}>상태</th>
              </tr></thead>
              <tbody>
                {byFile.map(({ name, list }) => {
                  const d = list.filter((j) => j.status === 'done').length;
                  const f = list.filter((j) => j.status === 'fail').length;
                  const busy = list.some((j) => j.status === 'run');
                  return (
                    <tr key={name}>
                      <td style={{ color: 'var(--ink)', whiteSpace: 'normal' }}>{name}</td>
                      <td className="num">{d} / {list.length}</td>
                      <td className="num">{list.reduce((s, j) => s + (j.res?.receipts.length ?? 0), 0)}</td>
                      <td><div style={{ width: 96, height: 4, borderRadius: 1, background: 'var(--sel)' }}><div style={{ width: pct(d, list.length), height: 4, borderRadius: 1, background: 'var(--brand)' }} /></div></td>
                      <td>{busy ? <span className="st s-info">진행 중</span> : f ? <span className="st s-warn">못 읽음 {f}</span> : d === list.length ? <span className="st s-ok">완료</span> : <span className="st s-mute">대기</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      </div>

    </>
  );
}

/** 못 읽은 쪽과 남은 쪽: 다시 읽기 */
export function Unread({ jobs, running, onRetry }: { jobs: Job[]; running: boolean; onRetry: (j: Job[]) => void }) {
  const fail = jobs.filter((j) => j.status === 'fail');
  const left = running ? [] : jobs.filter((j) => j.status === 'wait');
  if (!fail.length && !left.length) return null;
  return (
    <section className="panel" aria-labelledby="h-fail" style={{ padding: 24, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <h2 id="h-fail" className="ttl" style={h2}>못 읽은 쪽</h2>
        <button type="button" className="btn line" disabled={running} onClick={() => onRetry([...fail, ...left])}><RotateCw {...ic} />모두 다시 읽기</button>
      </div>
      <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>
        {left.length > 0 && (
          <li style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--line08)', fontSize: 14, lineHeight: '20px' }}>
            <span style={{ flex: 1 }}>멈춰서 읽지 않은 쪽 {left.length}개</span>
          </li>
        )}
        {fail.map((j) => (
          <li key={j.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '2px 12px', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line08)' }}>
            <span style={{ minWidth: 0, fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>{j.fileName} {j.location.page}쪽{j.location.imageIndex > 1 ? ` 이미지 ${j.location.imageIndex}` : ''}</span>
            <button type="button" className="btn line" disabled={running} onClick={() => onRetry([j])}>다시 읽기</button>
            <span className="s-warn" style={{ gridColumn: '1 / 3', fontSize: 13, lineHeight: '18px' }}>{j.error}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
