import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { clearHand, dropHand, handFiles, hasHandFile, queueLeft, queueTotal, takeHandFile } from '../../lib/handoff';
import { findReceipt, type Box } from '../../lib/detect';
import { erpVehicles, type Vehicle } from '../../lib/erp';
import { Link, useNavigate } from 'react-router';
import { Camera, Check, ChevronLeft, ChevronRight, Image, Layers, PenLine, RotateCcw, X } from 'lucide-react';
import { formatBizNo, isValidBizNo, normalizeBizNo } from '@t47/core';
import { MobileShell } from '../../layouts/MobileShell';
import { supabase } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { aiLabel, blackout, firstAi, recognize, shrink, type RecognizeResult, type RecognizedReceipt } from '../../lib/recognize';
import { sha256Hex, dHash } from '../../lib/hash';
import { won, day, today } from '../../lib/fmt';
import { AccountSheet, AttendeesSheet, DupSheet, ProjectSheet, PurposeSheet, splitAcct, bare, type Acct, type Companion, type DupHit, type Proj, type Recent } from './register/Sheets';

type Step = 'camera' | 'reading' | 'retake' | 'confirm' | 'done';
type SheetKey = 'purpose' | 'account' | 'attendees' | 'project' | 'dup' | 'image';
interface Form { bizNo: string; merchant: string; merchantKo: string; date: string; time: string; approval: string; total: number | null; supply: number | null; exempt: number | null; other: number | null; vat: number | null; foreign: string; currency: string }

const EMPTY: Form = { bizNo: '', merchant: '', merchantKo: '', date: today(), time: '', approval: '', total: null, supply: null, exempt: null, other: null, vat: null, foreign: '', currency: 'KRW' };
const I = { size: 18, strokeWidth: 1.5 } as const;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const num = (s: string) => { const d = s.replace(/\D/g, ''); return d ? Number(d) : null; };
const nz = (n: number | null) => n ?? 0;
// 사원 웹에서 들어오면(?from=w) 나갈 때 웹으로 돌아간다
const exitTo = () => (new URLSearchParams(location.search).get('from') === 'w' ? '/w' : '/m');

function fromReceipt(r: RecognizedReceipt): Form {
  const foreign = !!r.currency && r.currency !== 'KRW';
  return {
    bizNo: formatBizNo(r.bizNo) ?? r.bizNo ?? '', merchant: r.merchantName ?? '', merchantKo: r.merchantNameKo ?? '',
    date: r.payDate ?? '', time: (r.payTime ?? '').slice(0, 5), approval: r.approvalNo ?? '', total: r.total,
    supply: foreign ? null : r.taxableSupply, exempt: foreign ? null : r.exempt, other: foreign ? null : r.other,
    vat: foreign ? 0 : r.vat ?? (r.vatStatus === 'not_shown' ? 0 : null),
    foreign: r.foreignTotal != null ? String(r.foreignTotal) : '', currency: r.currency ?? 'KRW',
  };
}

/** AI 검증(checks)과 못 읽은 칸 → 다시 볼 칸 */
function flagged(r: RecognizedReceipt | null) {
  const s = new Set<string>();
  if (!r) return s;
  for (const c of r.checks ?? []) {
    if (c.startsWith('사업자번호')) s.add('bizNo');
    else if (c.startsWith('결제금액')) s.add('total');
    else if (c.startsWith('공급가액+')) ['total', 'supply', 'vat', 'exempt', 'other'].forEach((k) => s.add(k));
    else if (c.startsWith('부가세')) { s.add('vat'); s.add('supply'); }
  }
  if (!r.merchantName) s.add('merchant');
  if (!r.payDate) s.add('date');
  if (r.total == null && r.currency === 'KRW') s.add('total');
  return s;
}

const css = `
.rg label.inp:focus-within{border-color:var(--brand)}
.rg-bar{animation:rg-bar 1.2s ease-in-out infinite}
@keyframes rg-bar{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@media (prefers-reduced-motion: reduce){.rg-bar{animation:none}}
`;
const fixedBar: CSSProperties = { position: 'fixed', zIndex: 10, left: '50%', transform: 'translateX(-50%)', bottom: 0, width: '100%', maxWidth: 390, boxSizing: 'border-box' };
const header: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', height: 56 };
const iconLink: CSSProperties = { justifySelf: 'start', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, marginLeft: -11, padding: 0, border: 0, background: 'transparent', color: 'var(--ink)', cursor: 'pointer' };
const textBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0, border: 0, background: 'transparent', font: 'inherit', fontWeight: 600, color: 'var(--brand-ink)', cursor: 'pointer' };
const photoBox: CSSProperties = { position: 'relative', borderRadius: 12, background: '#2E3A4D', overflow: 'hidden' };
const fit: CSSProperties = { width: '100%', height: '100%', objectFit: 'contain', display: 'block' };

export default function Page() {
  return <MobileShell tab={false}><style>{css}</style><Register /></MobileShell>;
}

function Register() {
  const nav = useNavigate();
  const { session, profile } = useSession();
  // 홈에서 고른 사진이 있으면 카메라를 켜지 않고 바로 읽기부터
  const [step, setStep] = useState<Step>(() => (hasHandFile() ? 'reading' : 'camera'));
  const [nth, setNth] = useState<{ i: number; n: number } | null>(null);
  const [sheets, setSheets] = useState<SheetKey[]>([]);
  const push = (s: SheetKey) => setSheets((x) => [...x, s]);
  const pop = () => setSheets((x) => x.slice(0, -1));

  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [hashes, setHashes] = useState<{ sha: string; ph: string } | null>(null);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [res, setRes] = useState<RecognizeResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);

  const [f, setF] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [memo, setMemo] = useState('');
  const [acct, setAcct] = useState<Acct>(null);
  const [companions, setCompanions] = useState<Companion[]>([]);
  const [project, setProject] = useState<Proj>(null);
  const [vehicle, setVehicle] = useState('');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  useEffect(() => { erpVehicles().then((v) => setVehicles(v ?? [])); }, []);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [dups, setDups] = useState<DupHit[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: string; month: number; monthTotal: number } | null>(null);

  useEffect(() => {
    supabase.from('mobile_receipts').select('purpose, account, sub_account, project_code, companions').order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => setRecent((data ?? []) as Recent[]));
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  // 홈의 찍기나 앨범 버튼에서 바로 고른 사진이면 촬영 화면 없이 읽기부터
  useEffect(() => { openNext(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const r = res?.receipts[0] ?? null;
  const foreign = f.currency !== 'KRW';
  const flags = useMemo(() => flagged(r), [r]);
  const bad = (k: string) => flags.has(k) && !touched.has(k);
  // AI가 애매하다고 표시한 칸은 사용자가 눌러 보거나 고쳐야 등록된다 (재무팀 요건: 인식 결과는 반드시 사람이 확인)
  const ok = (k: string) => setTouched((t) => (t.has(k) ? t : new Set(t).add(k)));
  const unchecked = [...flags].filter((k) => !touched.has(k)).length;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((x) => ({ ...x, [k]: v })); setTouched((t) => new Set(t).add(k)); };

  // 같은 영수증 미리 확인 (입력이 바뀌면 다시)
  const dupArgs = () => ({
    p_used_at: f.date, p_amount: f.total, p_merchant: f.merchant.trim(), p_approval_no: f.approval.trim() || null,
    p_used_time: f.time || null, p_image_hash: hashes?.sha ?? null, p_image_phash: hashes?.ph ?? null,
  });
  useEffect(() => {
    if (step !== 'confirm' || !f.date || f.total == null || !f.merchant.trim()) { setDups(null); return; }
    const t = setTimeout(async () => { const { data } = await supabase.rpc('find_duplicate_receipts', dupArgs()); setDups((data ?? []) as DupHit[]); }, 500);
    return () => clearTimeout(t);
  }, [step, f.date, f.total, f.merchant, f.approval, f.time, hashes]); // eslint-disable-line react-hooks/exhaustive-deps

  function reset() {
    run.current++;
    setFile(null); setUrl(null); setHashes(null); setRes(null); setErr(null); setF(EMPTY); setTouched(new Set());
    setMemo(''); setAcct(null); setCompanions([]); setProject(null); setVehicle(''); setDups(null); setSaved(null); setSheets([]); setNth(null); setStep('camera');
  }

  /** 묶음의 다음 장을 연다 (미리 읽어 둔 결과를 쓴다). 남은 게 없으면 false */
  function openNext() {
    const x = takeHandFile(); if (!x) return false;
    const n = queueTotal();
    reset(); setNth(n > 1 ? { i: n - queueLeft(), n } : null); pick(x.file, x.res);
    return true;
  }

  async function pick(file: File, pre?: Promise<RecognizeResult>) {
    const id = ++run.current;
    setFile(file); setUrl(URL.createObjectURL(file)); setErr(null); setRes(null); setStep('reading');
    if (localStorage.getItem('t47-save-location') !== '0') navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { timeout: 8000, maximumAge: 600000 });
    Promise.all([sha256Hex(file), dHash(file)]).then(([sha, ph]) => run.current === id && setHashes({ sha, ph })).catch(() => {});
    try {
      const out = await (pre ?? recognize(file));
      if (run.current !== id) return;
      setRes(out);
      // 카드번호가 보이지 않게 미리보기도 가린 사진으로 바꾼다
      if (out.cardBoxes?.length) blackout((await shrink(file)).blob, out.cardBoxes).then((b) => run.current === id && setUrl(URL.createObjectURL(b))).catch(() => {});
      if (!out.receipts.length) { setStep('retake'); return; }
      setF(fromReceipt(out.receipts[0])); setTouched(new Set()); setStep('confirm');
    } catch (e) {
      if (run.current !== id) return;
      setErr(e instanceof Error ? e.message : '인식 실패'); setStep('retake');
    }
  }

  function manual() { setErr(null); setRes(null); setF(EMPTY); setTouched(new Set()); setStep('confirm'); }

  const calcShown = !foreign && (f.supply != null || nz(f.vat) > 0);
  const sum = nz(f.supply) + nz(f.vat) + nz(f.exempt) + nz(f.other);
  const calcOk = !calcShown || (f.total != null && sum === f.total);
  const expense = f.total == null ? null : f.total - (foreign ? 0 : nz(f.vat));
  const blocker = !f.merchant.trim() ? '거래처를 넣어 주세요'
    : !f.date ? '결제일자를 넣어 주세요'
    : f.total == null ? (foreign ? '원화 결제금액을 넣어 주세요' : '총 결제금액을 넣어 주세요')
    : !calcOk ? '금액 합계를 확인해 주세요'
    : unchecked ? `빨간 칸 ${unchecked}개를 눌러 확인해 주세요` : null;

  async function save(force = false) {
    if (blocker || saving || !session) return;
    if (!profile) { setErr('프로필을 불러오지 못했습니다. 다시 로그인해 주세요'); return; }
    setSaving(true); setErr(null);
    try {
      if (!force) {
        const { data, error } = await supabase.rpc('find_duplicate_receipts', dupArgs());
        if (error) throw error;
        if (data?.length) { setDups(data as DupHit[]); push('dup'); return; }
      }
      let image_path: string | null = null;
      if (file) {
        const blob = await blackout((await shrink(file)).blob, res?.cardBoxes);
        const path = `${session.user.id}/mobile/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        image_path = path;
      }
      const dupNote = force && dups?.length ? [`중복 의심: ${[...new Set(dups.map((d) => d.reason))].join(', ')}`] : [];
      const row = {
        emp_no: profile.emp_no, dept: profile.dept,
        used_at: f.date, used_time: f.time || null,
        merchant: f.merchant.trim(), merchant_name_ko: foreign ? f.merchantKo.trim() || null : null, biz_no: normalizeBizNo(f.bizNo),
        amount: f.total!, supply: foreign ? null : f.supply, vat: foreign ? 0 : f.vat, exempt: foreign ? null : f.exempt, other: foreign ? null : f.other,
        foreign_amount: foreign && f.foreign ? Number(f.foreign.replace(/[^\d.]/g, '')) || null : null,
        currency: f.currency, country: r?.country || (foreign ? null : 'KR'), items: foreign ? r?.items ?? [] : [],
        approval_no: f.approval.trim() || null, merchant_address: r?.merchantAddress ?? null, city: r?.city ?? null,
        lat: pos?.lat ?? null, lng: pos?.lng ?? null,
        account: acct?.account ?? null, sub_account: acct?.sub ?? null, purpose: memo.trim() || null, project_code: project?.code ?? null, project_name: project?.name ?? null, companions,
        vehicle: carCost(acct?.sub) && vehicle ? vehicle : null,
        image_path, image_hash: hashes?.sha ?? null, image_phash: hashes?.ph ?? null,
        ai_provider: res?.provider ?? null, ai_checks: [...(r?.checks ?? []), ...dupNote], ocr: r ?? null,
        confirmed_at: new Date().toISOString(),
      };
      if (!row.country) delete (row as Partial<typeof row>).country;
      const { data, error } = await supabase.from('mobile_receipts').insert(row).select('id').single();
      if (error) throw error;
      const m0 = f.date.slice(0, 7), m = Number(m0.slice(5));
      const next = m === 12 ? `${Number(m0.slice(0, 4)) + 1}-01-01` : `${m0.slice(0, 5)}${String(m + 1).padStart(2, '0')}-01`;
      const { data: ms } = await supabase.from('mobile_receipts').select('expense_amount').gte('used_at', `${m0}-01`).lt('used_at', next);
      setSaved({ id: data.id, month: m, monthTotal: (ms ?? []).reduce((a, x) => a + (x.expense_amount ?? 0), 0) });
      setSheets([]); setStep('done'); window.scrollTo(0, 0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
    } finally { setSaving(false); }
  }

  const top = sheets[sheets.length - 1];
  const me = { emp_no: profile?.emp_no ?? '', name: profile?.name ?? '나' };
  const sheet = (() => {
    switch (top) {
      case 'purpose': return <PurposeSheet memo={memo} setMemo={setMemo} acct={acct} setAcct={setAcct} recent={recent} people={companions.length + 1} project={project} onAttendees={() => push('attendees')} onProject={() => push('project')} onClose={pop} />;
      case 'account': return <AccountSheet value={acct} recent={recent} onPick={(a) => { setAcct(a); pop(); }} onClose={pop} />;
      case 'attendees': return <AttendeesSheet me={me} value={companions} total={f.total} recent={recent} onPick={(c) => { setCompanions(c); pop(); }} onClose={pop} />;
      case 'project': return <ProjectSheet value={project} recent={recent} onPick={(p) => { setProject(p); pop(); }} onClose={pop} />;
      case 'dup': return dups?.length ? <DupSheet hits={dups} url={url} now={{ date: f.date, time: f.time, amount: f.total, merchant: f.merchant }} busy={saving} onForce={() => save(true)} onClose={pop} /> : null;
      case 'image': return url ? (
        <button type="button" aria-label="닫기" onClick={pop} style={{ position: 'fixed', inset: 0, zIndex: 30, padding: 16, border: 0, background: 'rgba(0,0,0,.88)', cursor: 'zoom-out' }}>
          <img src={url} alt="영수증 원본" style={fit} />
        </button>
      ) : null;
      default: return null;
    }
  })();

  let body: ReactNode;
  if (step === 'camera') body = <CameraStep onPick={(x) => pick(x)} onQueue={(x) => handFiles([x])} onStart={openNext} onBack={() => { clearHand(); nav(exitTo()); }} />;
  else if (step === 'reading') body = (
    <div style={{ padding: '44px 20px 24px' }}>
      <header style={header}>
        <button type="button" onClick={reset} style={{ ...textBtn, justifySelf: 'start', fontWeight: 500 }}>취소</button>
        <h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>자동 인식 중</h1>
        <span />
      </header>
      <div aria-label="찍힌 영수증" style={{ ...photoBox, marginTop: 12, height: 296 }}>{url && <img src={url} alt="" style={fit} />}</div>
      <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: '20px' }}><span className="muted">인식 AI</span> <b style={{ fontWeight: 600 }}>{firstAi}</b></p>
      <ul className="panel" aria-label="읽는 항목" style={{ margin: '16px 0 0', padding: '4px 20px', listStyle: 'none' }}>
        {['사업자번호', '거래처', '결제일자', '승인번호', '금액'].map((k, i) => (
          <li key={k} style={{ display: 'grid', gridTemplateColumns: '80px 1fr', alignItems: 'center', gap: 12, height: 52, borderTop: i ? '1px solid var(--line08)' : 0 }}>
            <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>{k}</span>
            <span className="muted">읽는 중</span>
          </li>
        ))}
        <li style={{ padding: '0 0 14px' }}>
          <div role="progressbar" aria-label="영수증 읽는 중" style={{ height: 4, borderRadius: 1, background: 'var(--sel)', overflow: 'hidden' }}><div className="rg-bar" style={{ width: '40%', height: '100%', background: 'var(--brand)' }} /></div>
        </li>
      </ul>
      <p style={{ margin: '24px 0 0', textAlign: 'center', fontSize: 14, lineHeight: '20px' }}>
        <button type="button" onClick={() => push('purpose')} style={{ ...textBtn, gap: 6 }}><PenLine {...I} />{memo ? memo : '사용 목적 먼저 남기기'}</button>
      </p>
    </div>
  );
  else if (step === 'retake') body = (
    <div style={{ minHeight: '100vh', paddingBottom: 140 }}>
      <header style={{ display: 'flex', alignItems: 'center', height: 56, padding: '0 20px 0 8px' }}>
        <button type="button" aria-label="촬영으로 돌아가기" onClick={reset} style={{ ...iconLink, marginLeft: 0 }}><ChevronLeft {...I} /></button>
      </header>
      <main style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '0 20px' }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>다시 찍어 주세요</h1>
        <figure style={{ ...photoBox, height: 304, margin: 0, borderRadius: 18 }}>{url && <img src={url} alt="찍힌 사진" style={fit} />}</figure>
        <ul className="panel" aria-label="자동 인식 결과" style={{ listStyle: 'none', margin: 0, padding: '4px 20px' }}>
          <li style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
            <span className="s-bad" style={{ flex: 'none', display: 'flex' }}><X {...I} /></span>
            <span style={{ fontWeight: 500, color: 'var(--ink)' }}>영수증</span>
            <span className="s-bad" style={{ marginLeft: 'auto', fontSize: 14, lineHeight: '20px', fontWeight: 500, textAlign: 'right' }}>{err ?? '사진에서 찾지 못함'}</span>
          </li>
        </ul>
        <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 14, lineHeight: '20px' }}><Camera {...I} />빛 반사를 피해 영수증 전체가 들어오게</p>
      </main>
      <div style={{ ...fixedBar, padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <button type="button" className="btn btn-m pri" onClick={reset}>다시 찍기</button>
        <button type="button" onClick={manual} style={{ ...textBtn, justifyContent: 'center', height: 44, fontSize: 16, lineHeight: '24px' }}>직접 입력</button>
        {queueLeft() > 0 && <button type="button" onClick={openNext} style={{ ...textBtn, justifyContent: 'center', height: 44, fontSize: 16, lineHeight: '24px' }}>이 장 건너뛰기</button>}
      </div>
    </div>
  );
  else if (step === 'confirm') body = (
    <Confirm f={f} set={set} bad={bad} ok={ok} flags={flags} r={r} count={res?.receipts.length ?? 0} url={url} foreign={foreign}
      calcShown={calcShown} sum={sum} calcOk={calcOk} expense={expense} dups={dups} me={me} companions={companions} acct={acct} project={project} vehicle={vehicle} setVehicle={setVehicle} vehicles={vehicles}
      memo={memo} setMemo={setMemo} blocker={blocker} saving={saving} err={err}
      nth={nth} onClose={() => { clearHand(); nav(exitTo()); }} onRetake={reset} onSheet={push} onSave={() => save(false)} />
  );
  else body = saved && (
    <Done f={f} url={url} expense={expense} calcShown={calcShown} sum={sum} foreign={foreign} acct={acct} memo={memo} me={me} companions={companions} project={project} saved={saved} onAgain={reset} left={queueLeft()} nth={nth} onNext={openNext} />
  );

  return <div className="rg">{body}{sheet}</div>;
}

/* ---------- 1. 촬영 ---------- */
function CameraStep({ onPick, onQueue, onStart, onBack }: { onPick: (f: File) => void; onQueue: (f: File) => void; onStart: () => void; onBack: () => void }) {
  // 여러 장: 찍을 때마다 쌓아 두고 뒤에서 읽기 시작, 다 찍은 뒤 한 장씩 확인한다
  const [many, setMany] = useState(false);
  const [shots, setShots] = useState<{ f: File; url: string }[]>([]);
  const got = (x: File) => { if (many) { onQueue(x); setShots((a) => [...a, { f: x, url: URL.createObjectURL(x) }]); } else onPick(x); };
  const drop = (x: { f: File; url: string }) => { dropHand(x.f); URL.revokeObjectURL(x.url); setShots((a) => a.filter((y) => y !== x)); };
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fs = [...(e.target.files ?? [])]; e.target.value = '';
    if (fs.length > 1 || (many && fs.length)) { fs.forEach(onQueue); onStart(); } else if (fs[0]) onPick(fs[0]);
  };
  // 실시간 카메라 (https와 권한 필요). 안 되면 셔터가 기본 카메라 앱을 연다
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null, gone = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => { if (gone) { s.getTracks().forEach((t) => t.stop()); return; } stream = s; if (video.current) video.current.srcObject = s; setLive(true); })
      .catch(() => setLive(false));
    if (!navigator.mediaDevices?.getUserMedia) setLive(false);
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  // 화면 가운데 영수증을 찾아 초록 테두리로 감싼다. found는 영상 원본 좌표, view는 화면 좌표
  const found = useRef<Box | null>(null);
  const [view, setView] = useState<Box | null>(null);
  useEffect(() => {
    if (!live) return;
    const SW = 160, small = document.createElement('canvas'), ctx = small.getContext('2d', { willReadFrequently: true })!;
    let hits = 0, miss = 0, sm: Box | null = null;
    const id = setInterval(() => {
      const v = video.current; if (!v || !v.videoWidth) return;
      const sh = Math.round(SW * v.videoHeight / v.videoWidth);
      small.width = SW; small.height = sh;
      ctx.drawImage(v, 0, 0, SW, sh);
      const px = ctx.getImageData(0, 0, SW, sh).data, g = new Uint8Array(SW * sh);
      for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
      const b = findReceipt(g, SW, sh);
      if (!b) {
        hits = 0;
        // 한두 번 놓친 건 무시한다. 0.6초(세 번) 연속 못 찾을 때만 지운다
        if (++miss >= 3) { sm = null; found.current = null; setView(null); }
        return;
      }
      miss = 0; hits++;
      const k = v.videoWidth / SW, raw = { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k };
      // 떨림 줄이기: 새 위치를 그대로 쓰지 않고 조금씩 따라간다 (멀리 옮겨 가면 빨리)
      const far = !!sm && (Math.abs(raw.x + raw.w / 2 - (sm.x + sm.w / 2)) > sm.w / 2 || Math.abs(raw.y + raw.h / 2 - (sm.y + sm.h / 2)) > sm.h / 2);
      const a = far ? 0.6 : 0.3;
      sm = sm ? { x: sm.x + (raw.x - sm.x) * a, y: sm.y + (raw.y - sm.y) * a, w: sm.w + (raw.w - sm.w) * a, h: sm.h + (raw.h - sm.h) * a } : raw;
      if (!found.current && hits < 2) return; // 처음에는 두 번 연속 잡혀야 표시
      found.current = sm;
      // object-fit: cover 로 잘려 보이는 만큼 환산
      const s = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
      const ox = (v.clientWidth - v.videoWidth * s) / 2, oy = (v.clientHeight - v.videoHeight * s) / 2;
      const f = found.current, top = v.offsetTop;
      // 화면에 보이는 카메라 영역 밖(위 제목줄, 아래 버튼줄)으로는 그리지 않는다
      const x0 = Math.max(0, f.x * s + ox), y0 = Math.max(top, f.y * s + oy + top);
      const x1 = Math.min(v.clientWidth, (f.x + f.w) * s + ox), y1 = Math.min(top + v.clientHeight, (f.y + f.h) * s + oy + top);
      setView(x1 - x0 > 40 && y1 - y0 > 40 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null);
    }, 200);
    return () => clearInterval(id);
  }, [live]);
  const shoot = () => {
    const v = video.current; if (!v || !v.videoWidth) return;
    // 잡힌 영수증만 (여백 4%) 잘라 보낸다. 못 잡았으면 가운데 안내 틀 영역
    const s = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
    const ox = (v.clientWidth - v.videoWidth * s) / 2, oy = (v.clientHeight - v.videoHeight * s) / 2;
    const r = found.current ?? { x: (55 - ox) / s, y: (30 - oy) / s, w: (v.clientWidth - 110) / s, h: (v.clientHeight - 60) / s };
    const m = Math.max(r.w, r.h) * 0.04;
    const x = Math.max(0, r.x - m), y = Math.max(0, r.y - m);
    const w = Math.min(v.videoWidth - x, r.w + 2 * m), h = Math.min(v.videoHeight - y, r.h + 2 * m);
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
    c.getContext('2d')!.drawImage(v, x, y, w, h, 0, 0, c.width, c.height);
    c.toBlob((b) => b && got(new File([b], `receipt-${Date.now()}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', 0.92);
  };
  const corner = (s: CSSProperties): CSSProperties => ({ position: 'absolute', width: 28, height: 28, borderColor: 'var(--white)', borderStyle: 'solid', borderWidth: 0, ...s });
  return (
    <div style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', background: '#2E3A4D', color: 'var(--on-fill)' }}>
      <header style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 100, padding: '44px 20px 0', boxSizing: 'border-box', background: 'var(--nav)' }}>
        <div style={header}>
          <button type="button" aria-label="뒤로" onClick={onBack} style={{ ...iconLink, color: 'var(--on-fill)' }}><ChevronLeft {...I} /></button>
          <h1 style={{ margin: 0, fontSize: 16, lineHeight: '24px', fontWeight: 600, color: 'var(--on-fill)' }}>영수증 촬영</h1>
          <span />
        </div>
      </header>
      <video ref={video} autoPlay playsInline muted aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 100, bottom: 204, width: '100%', height: 'calc(100% - 304px)', objectFit: 'cover', display: live ? 'block' : 'none' }} />
      {live === false && <p style={{ position: 'absolute', left: 32, right: 32, top: '42%', margin: 0, textAlign: 'center', fontSize: 14, lineHeight: '20px', color: 'var(--on-dark-2)' }}>카메라 권한이 없어 아래 버튼으로 휴대폰 카메라를 엽니다</p>}
      {view && <div aria-hidden="true" style={{ position: 'absolute', left: view.x, top: view.y, width: view.w, height: view.h, border: '3px solid #22C55E', borderRadius: 10, boxShadow: '0 0 0 9999px rgba(0,0,0,.28)', transition: 'left .2s linear, top .2s linear, width .2s linear, height .2s linear', pointerEvents: 'none' }} />}
      {live && <p role="status" style={{ position: 'absolute', left: 0, right: 0, bottom: 216, margin: 0, textAlign: 'center', fontSize: 14, lineHeight: '20px', fontWeight: 600, color: view ? '#4ADE80' : 'var(--on-dark-2)' }}>{view ? '영수증 인식됨' : '영수증을 가운데에 맞춰 주세요'}</p>}
      <div aria-hidden="true" style={{ position: 'absolute', left: 65, right: 65, top: 140, bottom: 244, opacity: view ? 0 : 1, transition: 'opacity .2s' }}>
        <span style={corner({ left: -10, top: -10, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 })} />
        <span style={corner({ right: -10, top: -10, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 })} />
        <span style={corner({ left: -10, bottom: -10, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 })} />
        <span style={corner({ right: -10, bottom: -10, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 })} />
      </div>
      <div style={{ ...fixedBar, height: 204, padding: '20px 32px 0', background: 'var(--nav)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
          <label style={{ justifySelf: 'start', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontSize: 12, lineHeight: '16px', color: 'var(--on-dark-2)', cursor: 'pointer' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: 12, background: 'rgba(255,255,255,.12)', color: 'var(--on-fill)' }}><Image {...I} /></span>앨범
            <input type="file" accept="image/*" multiple onChange={take} hidden />
          </label>
          {live !== false ? (
            <button type="button" aria-label="지금 찍기" onClick={shoot} disabled={!live} style={{ position: 'relative', display: 'block', width: 76, height: 76, padding: 0, border: 0, background: 'transparent', cursor: 'pointer' }}>
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: 'inset 0 0 0 4px var(--on-fill)' }} />
              <span style={{ position: 'absolute', left: 9, top: 9, width: 58, height: 58, borderRadius: '50%', background: 'var(--white)' }} />
            </button>
          ) : (
            <label aria-label="지금 찍기" style={{ position: 'relative', display: 'block', width: 76, height: 76, cursor: 'pointer' }}>
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: 'inset 0 0 0 4px var(--on-fill)' }} />
              <span style={{ position: 'absolute', left: 9, top: 9, width: 58, height: 58, borderRadius: '50%', background: 'var(--surface)' }} />
              <input type="file" accept="image/*" capture="environment" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; fs.forEach(got); }} hidden />
            </label>
          )}
          {shots.length > 0 ? (
            <button type="button" onClick={onStart} style={{ justifySelf: 'end', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, border: 0, background: 'transparent', fontSize: 12, lineHeight: '16px', color: 'var(--on-fill)', cursor: 'pointer' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: 12, background: 'var(--white)', color: 'var(--ink)', fontSize: 18, fontWeight: 600 }}>{shots.length}</span>확인하기
            </button>
          ) : (
            <button type="button" aria-pressed={many} onClick={() => setMany((m) => !m)} style={{ justifySelf: 'end', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, border: 0, background: 'transparent', fontSize: 12, lineHeight: '16px', color: many ? 'var(--on-fill)' : 'var(--on-dark-2)', cursor: 'pointer' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: 12, background: many ? 'var(--white)' : 'rgba(255,255,255,.12)', color: many ? 'var(--ink)' : 'var(--on-fill)' }}><Layers {...I} /></span>여러 장
            </button>
          )}
        </div>
        {/* 여러 장: 찍은 사진을 아래에 늘어놓는다. 잘못 찍은 장은 빼고 다시 찍는다 */}
        {shots.length > 0 && (
          <ul aria-label="찍은 사진" style={{ display: 'flex', gap: 8, listStyle: 'none', margin: '16px -32px 0', padding: '4px 32px', overflowX: 'auto' }}>
            {shots.map((x, i) => (
              <li key={x.url} style={{ position: 'relative', flex: 'none', width: 44, height: 58 }}>
                <img src={x.url} alt={`${i + 1}번째 사진`} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6, display: 'block' }} />
                <button type="button" aria-label={`${i + 1}번째 사진 빼기`} onClick={() => drop(x)} style={{ position: 'absolute', top: -6, right: -6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0, border: 0, borderRadius: '50%', background: 'var(--white)', color: 'var(--ink)', cursor: 'pointer' }}><X size={14} strokeWidth={2} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- 3. 내용 확인 ---------- */
function Row({ label, bad, onTap, children }: { label: ReactNode; bad?: boolean; onTap?: () => void; children: ReactNode }) {
  return (
    <div className={bad ? 'hl-bad' : undefined} onClickCapture={bad ? onTap : undefined} onFocusCapture={bad ? onTap : undefined} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: -4, padding: 4, borderRadius: 14 }}>
      <span className="lbl">{label}</span>{children}
    </div>
  );
}
function Money({ value, onChange, bold, unit = '원', invalid }: { value: number | null; onChange: (n: number | null) => void; bold?: boolean; unit?: string; invalid?: boolean }) {
  return (
    <label className={`inp${invalid ? ' err' : ''}`} style={{ width: 168, flex: 'none', gap: 4 }}>
      <input inputMode="numeric" value={won(value)} onChange={(e) => onChange(num(e.target.value))} style={{ ...bare, textAlign: 'right', fontWeight: bold ? 600 : 400 }} />
      <span className="muted">{unit}</span>
    </label>
  );
}
const section = (id: string, t: string) => <h3 id={id} className="ttl" style={{ margin: 0, fontSize: 18, lineHeight: '26px' }}>{t}</h3>;
const hint: CSSProperties = { marginTop: 8, display: 'flex', alignItems: 'center', gap: 4, fontSize: 14, lineHeight: '20px', fontWeight: 500 };

function Confirm(p: {
  f: Form; set: <K extends keyof Form>(k: K, v: Form[K]) => void; bad: (k: string) => boolean; ok: (k: string) => void; flags: Set<string>; r: RecognizedReceipt | null; count: number; url: string | null; foreign: boolean;
  calcShown: boolean; sum: number; calcOk: boolean; expense: number | null; dups: DupHit[] | null; me: { name: string }; companions: Companion[]; acct: Acct; project: Proj; vehicle: string; setVehicle: (v: string) => void; vehicles: Vehicle[];
  memo: string; setMemo: (s: string) => void; blocker: string | null; saving: boolean; err: string | null;
  nth: { i: number; n: number } | null; onClose: () => void; onRetake: () => void; onSheet: (k: SheetKey) => void; onSave: () => void;
}) {
  const { f, set, bad, ok, r, foreign } = p;
  const people = p.companions.length + 1;
  const wd = f.date ? DOW[new Date(f.date + 'T00:00:00').getDay()] : null;
  const toCheck = [...p.flags].filter(bad).length;
  const [pre, name] = p.acct ? splitAcct(p.acct.account) : ['', ''];
  return (
    <div style={{ padding: '44px 20px 160px' }}>
      <header style={header}>
        <button type="button" aria-label="닫기" onClick={p.onClose} style={iconLink}><X {...I} /></button>
        <h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>내용 확인{p.nth && <span className="muted" style={{ marginLeft: 6, fontWeight: 500 }}>{p.nth.i}/{p.nth.n}</span>}</h1>
        <button type="button" onClick={p.onRetake} style={{ ...textBtn, justifySelf: 'end', fontSize: 14, lineHeight: '20px' }}><RotateCcw {...I} />다시 찍기</button>
      </header>

      <section aria-label="영수증" style={{ marginTop: 8, display: 'flex', gap: 16 }}>
        <button type="button" aria-label="영수증 크게 보기" disabled={!p.url} onClick={() => p.onSheet('image')} style={{ ...photoBox, flex: 'none', width: 112, height: 144, padding: 0, border: 0, cursor: p.url ? 'zoom-in' : 'default' }}>
          {p.url && <img src={p.url} alt="" style={{ ...fit, objectFit: 'cover' }} />}
        </button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <h2 className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px', overflowWrap: 'anywhere' }}>{(foreign && f.merchantKo) || f.merchant || '새 영수증'}</h2>
          <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {!r ? <span className="tag s-mute">직접 입력</span> : toCheck ? <span className="tag s-warn">확인 {toCheck}칸</span> : <span className="tag s-ok">모두 읽음</span>}
            {foreign && <span className="tag s-info">해외 {f.currency}</span>}
          </div>
          {r?.provider && <span style={{ marginTop: 8, fontSize: 14, lineHeight: '20px' }}><span className="muted">인식 AI</span> <b style={{ fontWeight: 600 }}>{aiLabel(r.provider)}</b></span>}
          {p.count > 1 && <span className="muted" style={{ marginTop: 8, fontSize: 14, lineHeight: '20px' }}>사진에서 {p.count}장 중 가운데 영수증을 불러왔습니다</span>}
          {p.url && <button type="button" onClick={() => p.onSheet('image')} style={{ ...textBtn, marginTop: 'auto', fontSize: 14, lineHeight: '20px' }}>영수증 크게 보기</button>}
        </div>
      </section>

      {/* AI가 오늘 날짜를 몰라 '미래 일자'라고 적는 메모는 뺀다 */}
      {r && r.readNotes.some((n) => !n.includes('미래')) && (
        <ul className="s-warn" style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: 14, lineHeight: '20px' }}>{r.readNotes.filter((n) => !n.includes('미래')).map((n) => <li key={n}>{n}</li>)}</ul>
      )}

      <div className="panel" style={{ marginTop: 20, padding: 20 }}>
        <section aria-labelledby="s1">
          {section('s1', '거래 정보')}
          <div className={bad('bizNo') ? 'hl-bad' : undefined} onClickCapture={() => ok('bizNo')} onFocusCapture={() => ok('bizNo')} style={{ marginTop: 12, padding: 4, margin: '12px -4px 0', borderRadius: 14 }}>
            <label className="lbl" htmlFor="f-biz">사업자등록번호</label>
            <input id="f-biz" className="inp mono" inputMode="numeric" value={f.bizNo} onChange={(e) => set('bizNo', e.target.value)} onBlur={() => set('bizNo', formatBizNo(f.bizNo) ?? f.bizNo)} style={{ marginTop: 8 }} />
            {f.bizNo ? (isValidBizNo(f.bizNo)
              ? <div className="s-ok" style={hint}><Check {...I} />유효한 번호</div>
              : <div className="s-bad" style={hint}><X {...I} />번호를 확인해 주세요</div>)
              : r && !r.bizNoPrinted && !foreign && <div className="muted" style={hint}>영수증에 없음</div>}
          </div>
          <div className={bad('merchant') ? 'hl-bad' : undefined} onClickCapture={() => ok('merchant')} onFocusCapture={() => ok('merchant')} style={{ margin: '16px -4px 0', padding: 4, borderRadius: 14 }}>
            <label className="lbl" htmlFor="f-m">거래처</label>
            <input id="f-m" className="inp" value={f.merchant} onChange={(e) => set('merchant', e.target.value)} style={{ marginTop: 8 }} />
          </div>
          {foreign && (
            <div style={{ marginTop: 20 }}>
              <label className="lbl" htmlFor="f-mko">거래처 한국어</label>
              <input id="f-mko" className="inp" value={f.merchantKo} onChange={(e) => set('merchantKo', e.target.value)} style={{ marginTop: 8 }} />
            </div>
          )}
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <div className={bad('date') ? 'hl-bad' : undefined} onClickCapture={() => ok('date')} onFocusCapture={() => ok('date')} style={{ margin: -4, padding: 4, borderRadius: 14 }}>
              <label className="lbl" htmlFor="f-d">결제일자</label>
              <input id="f-d" className="inp" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} style={{ marginTop: 8, padding: '0 12px', minWidth: 0, boxSizing: 'border-box' }} />
              {wd && <div className="muted" style={{ marginTop: 8, fontSize: 14, lineHeight: '20px' }}>{wd}요일</div>}
            </div>
            <div style={{ margin: -4, padding: 4 }}>
              <label className="lbl" htmlFor="f-t">결제시각</label>
              <input id="f-t" className="inp" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} style={{ marginTop: 8, padding: '0 12px', minWidth: 0, boxSizing: 'border-box' }} />
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <label className="lbl" htmlFor="f-a">승인번호</label>
            <input id="f-a" className="inp mono" inputMode="numeric" value={f.approval} onChange={(e) => set('approval', e.target.value)} style={{ marginTop: 8 }} />
            {!f.approval.trim()
              ? <div className="muted" style={hint}>현금 결제나 해외 영수증은 비워 둘 수 있습니다</div>
              : p.dups && (p.dups.length
                ? <div className="s-bad" style={hint}><X {...I} />같은 영수증 {p.dups.length}건</div>
                : <div className="s-ok" style={hint}><Check {...I} />중복 없음</div>)}
          </div>
        </section>

        <hr className="hr" style={{ margin: '20px 0' }} />

        <section aria-labelledby="s2">
          {section('s2', '금액')}
          {foreign ? (
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Row label="외화 금액">
                <label className="inp" style={{ width: 168, flex: 'none', gap: 4 }}>
                  <input inputMode="decimal" value={f.foreign} onChange={(e) => set('foreign', e.target.value.replace(/[^\d.,]/g, ''))} style={{ ...bare, textAlign: 'right', fontWeight: 600 }} />
                  <span className="muted">{f.currency}</span>
                </label>
              </Row>
              <Row label="원화 결제금액" bad={bad('total') || f.total == null} onTap={() => ok('total')}><Money value={f.total} onChange={(n) => set('total', n)} bold /></Row>
              <Row label="부가세"><div className="inp ro" style={{ width: 168, flex: 'none', justifyContent: 'flex-end', gap: 4 }}>0<span className="muted">원</span></div></Row>
              {r && r.items.length > 0 && (
                <ul aria-label="품목" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, fontSize: 14, lineHeight: '20px' }}>
                  {r.items.map((it, i) => (
                    <li key={i} style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: i ? '1px solid var(--line08)' : 0 }}>
                      <span style={{ flex: 1, minWidth: 0 }}><span style={{ color: 'var(--ink)' }}>{it.nameKo || it.name}</span>{it.nameKo && <span className="muted" style={{ display: 'block' }}>{it.name}</span>}</span>
                      {it.amount != null && <span className="mono">{it.amount.toLocaleString('ko-KR')}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Row label="총 결제금액" bad={bad('total')} onTap={() => ok('total')}><Money value={f.total} onChange={(n) => set('total', n)} bold /></Row>
                <Row label="과세 공급가액" bad={bad('supply')} onTap={() => ok('supply')}><Money value={f.supply} onChange={(n) => set('supply', n)} /></Row>
                <Row label="면세 금액" bad={bad('exempt')} onTap={() => ok('exempt')}><Money value={f.exempt} onChange={(n) => set('exempt', n)} /></Row>
                <Row label={<>기타 제외{r?.otherNote && <span className="muted" style={{ display: 'block', fontSize: 13, lineHeight: '18px', fontWeight: 400 }}>{r.otherNote}</span>}</>} bad={bad('other')} onTap={() => ok('other')}><Money value={f.other} onChange={(n) => set('other', n)} /></Row>
                <Row label="부가세" bad={bad('vat')} onTap={() => ok('vat')}><Money value={f.vat} onChange={(n) => set('vat', n)} invalid={!p.calcOk} /></Row>
              </div>
              {p.calcShown && (
                <div className="calc" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
                  <span>{won(nz(f.supply))} + {won(nz(f.vat))} + {won(nz(f.exempt))} + {won(nz(f.other))} = {won(p.sum)}</span>
                  {p.calcOk
                    ? <span className="eq" style={{ display: 'inline-flex' }} aria-label="맞음"><Check {...I} /></span>
                    : <span className="neq" style={{ display: 'flex', gap: 8 }}><span>≠ {won(f.total)}</span>{f.total != null && <span>{won(Math.abs(f.total - p.sum))}원 차이</span>}</span>}
                </div>
              )}
            </>
          )}
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span className="lbl">비용처리 금액</span>
            <div className="inp ro" style={{ width: 168, flex: 'none', justifyContent: 'flex-end', gap: 4, fontWeight: 600, color: p.expense == null ? 'var(--ink-3)' : 'var(--ink)' }}>
              {p.expense == null ? <span style={{ fontSize: 14, fontWeight: 400 }}>총액 입력 후 계산</span> : <>{won(p.expense)}<span className="muted" style={{ fontWeight: 400 }}>원</span></>}
            </div>
          </div>
        </section>

        <hr className="hr" style={{ margin: '20px 0' }} />

        <section aria-labelledby="s3">
          {section('s3', '사용 정보')}
          <button type="button" onClick={() => p.onSheet('attendees')} style={{ marginTop: 16, display: 'block', width: '100%', padding: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span className="lbl">동반 인원 <span className="muted" style={{ fontWeight: 400 }}>{people}명</span></span>
              <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 14, lineHeight: '20px' }}>{f.total != null && people > 1 && `1인당 ${won(Math.round(f.total / people))}원`}<ChevronRight {...I} /></span>
            </div>
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <span className="chip" style={{ padding: '0 8px' }}>{p.me.name}<span className="muted">나</span></span>
              {p.companions.map((c, i) => <span key={i} className="chip" style={{ padding: '0 8px' }}>{c.name}<span className="muted">{c.external ? '외부' : c.dept}</span></span>)}
            </div>
          </button>
          <div style={{ marginTop: 20 }}>
            <span className="lbl">사용 목적</span>
            <button type="button" className="inp" onClick={() => p.onSheet('account')} style={{ marginTop: 8, cursor: 'pointer', textAlign: 'left' }}>
              {p.acct ? <><span className="muted">{pre}</span><span style={{ flex: 1 }}>{name} › {p.acct.sub}</span></> : <span className="muted" style={{ flex: 1 }}>계정과목과 세목 고르기</span>}
              <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
            </button>
          </div>
          <div style={{ marginTop: 20 }}>
            <span className="lbl">프로젝트</span>
            <button type="button" className="inp" onClick={() => p.onSheet('project')} style={{ marginTop: 8, cursor: 'pointer', textAlign: 'left' }}>
              {p.project ? <><span className="muted mono">{p.project.code}</span><span style={{ flex: 1 }}>{p.project.name}</span></> : <span className="muted" style={{ flex: 1 }}>프로젝트 고르기</span>}
              <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
            </button>
          </div>
          {carCost(p.acct?.sub) && (
            <div style={{ marginTop: 20 }}>
              <label className="lbl" htmlFor="f-car">법인차량</label>
              <select id="f-car" className="inp" value={p.vehicle} onChange={(e) => p.setVehicle(e.target.value)} style={{ marginTop: 8 }}>
                <option value="">개인 차량 또는 해당 없음</option>
                {p.vehicles.map((v) => <option key={v.plate_number} value={v.plate_number}>{v.plate_number} {v.manufacturer} {v.model}</option>)}
              </select>
            </div>
          )}
          <div style={{ marginTop: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <label className="lbl" htmlFor="f-memo">메모</label>
              <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>선택</span>
            </div>
            <input id="f-memo" className="inp" placeholder="예: 한빛건축 미팅 후 식사" value={p.memo} onChange={(e) => p.setMemo(e.target.value)} style={{ marginTop: 8 }} />
          </div>
        </section>
      </div>

      <div style={{ ...fixedBar, padding: '12px 20px 24px', background: 'var(--bg)', borderTop: '1px solid var(--line08)' }}>
        {(p.err || p.blocker) && <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><span className={`st ${p.err ? 's-bad' : 's-warn'}`} style={{ whiteSpace: 'normal', textAlign: 'center' }}>{p.err ?? p.blocker}</span></div>}
        <button type="button" className="btn btn-m pri" disabled={!!p.blocker || p.saving} onClick={p.onSave} style={{ opacity: p.blocker ? 0.4 : 1, cursor: p.blocker ? 'default' : 'pointer' }}>{p.saving ? '등록 중' : '확인하고 등록'}</button>
      </div>
    </div>
  );
}

/* ---------- 9. 완료 ---------- */
function Done(p: { f: Form; url: string | null; expense: number | null; calcShown: boolean; sum: number; foreign: boolean; acct: Acct; memo: string; me: { name: string }; companions: Companion[]; project: Proj; left: number; nth: { i: number; n: number } | null; onNext: () => void; saved: { id: string; month: number; monthTotal: number }; onAgain: () => void }) {
  const { f } = p;
  const dt = { fontSize: 14, lineHeight: '20px' } as const;
  return (
    <div style={{ minHeight: '100vh', paddingBottom: 140 }}>
      <main style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '72px 20px 0' }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>등록했습니다{p.nth && <span className="muted" style={{ marginLeft: 8, fontSize: 16, fontWeight: 500 }}>{p.nth.i}/{p.nth.n}</span>}</h1>
        <section className="panel" aria-label="등록한 영수증" style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 20 }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ ...photoBox, flex: 'none', width: 88, height: 133 }}>{p.url && <img src={p.url} alt="" style={{ ...fit, objectFit: 'cover' }} />}</div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <span className="ttl" style={{ fontSize: 18, lineHeight: '26px', overflowWrap: 'anywhere' }}>{(p.foreign && f.merchantKo) || f.merchant}</span>
              <span className="muted" style={dt}>{day(f.date)} {f.time}</span>
              <span className="muted" style={{ ...dt, marginTop: 'auto' }}>비용처리</span>
              <span className="ttl" style={{ fontSize: 28, lineHeight: '36px' }}>{won(p.expense)}원</span>
            </div>
          </div>
          {p.calcShown && <div className="calc"><span>{won(nz(f.supply))} + {won(nz(f.vat))} + {won(nz(f.exempt))} + {won(nz(f.other))} = {won(p.sum)}</span><span className="eq" style={{ display: 'inline-flex' }}><Check {...I} /></span></div>}
          <div className="hr" />
          <dl style={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', gap: '12px 16px', alignItems: 'baseline', margin: 0 }}>
            <dt className="muted" style={dt}>사용 목적</dt>
            <dd style={{ margin: 0, color: 'var(--ink)' }}>{p.acct ? `${p.acct.account} › ${p.acct.sub}` : <span className="muted">없음</span>}{p.memo && <span className="muted" style={{ display: 'block', ...dt }}>{p.memo}</span>}</dd>
            <dt className="muted" style={dt}>동반 인원</dt>
            <dd style={{ margin: 0, color: 'var(--ink)' }}>{p.companions.length + 1}명 <span className="muted" style={dt}>{[p.me.name, ...p.companions.map((c) => c.name)].join(', ')}</span></dd>
            <dt className="muted" style={dt}>프로젝트</dt>
            <dd style={{ margin: 0, color: 'var(--ink)' }}>{p.project ? <><span className="mono" style={{ fontSize: 14 }}>{p.project.code}</span> {p.project.name}</> : <span className="muted">없음</span>}</dd>
            <dt className="muted" style={dt}>상태</dt>
            <dd style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span className="st s-info">등록됨</span>
              <Link to={`/m/r/${p.saved.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, ...dt, fontWeight: 600 }}><PenLine {...I} />고치기</Link>
            </dd>
          </dl>
        </section>
        <Link to="/m/monthly" className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 12px 16px 20px', color: 'var(--ink-2)' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 500, color: 'var(--ink)' }}>{p.saved.month}월 정리</span>
            <span className="muted" style={{ display: 'block', ...dt }}>비용처리 {won(p.saved.monthTotal)}원</span>
          </span>
          <span className="muted" style={{ flex: 'none', display: 'flex' }}><ChevronRight {...I} /></span>
        </Link>
      </main>
      <div style={{ ...fixedBar, padding: '0 20px 24px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {p.left > 0
          ? <button type="button" className="btn btn-m pri" onClick={p.onNext}>다음 영수증 확인<span style={{ fontWeight: 500, opacity: 0.8 }}>{p.left}장 남음</span></button>
          : <button type="button" className="btn btn-m pri" onClick={p.onAgain}><Camera {...I} />한 장 더</button>}
        <Link to={exitTo() === '/w' ? '/w' : `/m/history?ym=${f.date.slice(0, 7)}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 44, fontSize: 16, lineHeight: '24px', fontWeight: 600 }}>기록 보기</Link>
      </div>
    </div>
  );
}

/** 차량 비용 세목이면 법인차량을 고른다 */
const carCost = (sub?: string | null) => !!sub && /유류|주차|통행/.test(sub);
