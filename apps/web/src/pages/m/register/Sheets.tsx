import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, PenLine, Plus, Search, X } from 'lucide-react';
import { Link } from 'react-router';
import { supabase } from '../../../lib/supabase';
import { erpAccounts, erpPeople, erpProjects } from '../../../lib/erp';
import { won, day } from '../../../lib/fmt';

export type Acct = { account: string; sub: string } | null;
export type Proj = { code: string; name: string } | null;
export type Companion = { emp_no?: string; name: string; dept?: string; company?: string; external?: boolean };
export interface Recent { purpose: string | null; account: string | null; sub_account: string | null; project_code: string | null; companions: Companion[] }
export interface DupHit { id: string; used_at: string; used_time: string | null; merchant: string; amount: number; image_path: string | null; reason: string }

const I = { size: 18, strokeWidth: 1.5 } as const;
const iconBtn: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, padding: 0, border: 0, borderRadius: 12, background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer' };
const rowBtn: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', height: 52, padding: 0, border: 0, background: 'transparent', font: 'inherit', color: 'var(--ink)', textAlign: 'left', cursor: 'pointer' };
export const bare: CSSProperties = { flex: 1, minWidth: 0, width: '100%', padding: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', outline: 'none' };

/** '(판)복리후생비' → ['(판)', '복리후생비'] */
export const splitAcct = (a: string) => { const m = a.match(/^(\(.\))(.*)$/); return m ? [m[1], m[2]] : ['', a]; };

export function Sheet({ title, onClose, tall, children }: { title: string; onClose: () => void; tall?: boolean; children: ReactNode }) {
  return (
    <>
      <div className="scrim" style={{ position: 'fixed', zIndex: 19 }} onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}
        style={{ position: 'fixed', zIndex: 20, left: '50%', right: 'auto', transform: 'translateX(-50%)', width: '100%', maxWidth: 390, boxSizing: 'border-box', top: tall ? 120 : undefined, maxHeight: 'calc(100vh - 48px)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div className="grab" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
          <h2 className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>{title}</h2>
          <button type="button" aria-label="닫기" onClick={onClose} style={{ ...iconBtn, margin: '0 -8px 0 auto' }}><X {...I} /></button>
        </div>
        {children}
      </section>
    </>
  );
}

/* ---------- 사용 목적 먼저 남기기 (인식 중) ---------- */
export function PurposeSheet({ memo, setMemo, acct, setAcct, recent, people, project, onAttendees, onProject, onClose }: {
  memo: string; setMemo: (s: string) => void; acct: Acct; setAcct: (a: Acct) => void; recent: Recent[];
  people: number; project: Proj; onAttendees: () => void; onProject: () => void; onClose: () => void;
}) {
  const chips = useMemo(() => {
    const seen = new Map<string, Recent>();
    for (const r of recent) if (r.purpose && !seen.has(r.purpose)) seen.set(r.purpose, r);
    return [...seen.values()].slice(0, 5);
  }, [recent]);
  const pressed = chips.find((c) => c.purpose === memo);
  return (
    <Sheet title="어디에 쓰셨나요?" onClose={onClose}>
      {chips.length > 0 && (
        <div role="group" aria-label="최근 쓴 목적" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          {chips.map((c) => (
            <button key={c.purpose} type="button" className="chip" aria-pressed={c === pressed}
              onClick={() => { setMemo(c.purpose!); if (c.account && c.sub_account) setAcct({ account: c.account, sub: c.sub_account }); }}>{c.purpose}</button>
          ))}
        </div>
      )}
      {pressed && acct && <p className="muted" style={{ margin: '12px 0 0', fontSize: 14, lineHeight: '20px' }}>{pressed.purpose} → <span style={{ color: 'var(--ink-2)', fontWeight: 500 }}>{acct.account} › {acct.sub}</span></p>}
      <label className="inp" style={{ marginTop: 16 }}>
        <span className="muted" style={{ display: 'inline-flex' }}><PenLine {...I} /></span>
        <input aria-label="메모" placeholder="사용 목적 메모" value={memo} onChange={(e) => setMemo(e.target.value)} style={bare} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', marginTop: 12, borderRadius: 12, background: 'var(--inp-bg)', boxShadow: 'inset 0 0 0 1px var(--inp-line)' }}>
        <button type="button" onClick={onAttendees} style={{ ...rowBtn, height: 48, gap: 8, padding: '0 8px 0 16px' }}>
          <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>함께한 사람</span>
          <span style={{ marginLeft: 'auto', fontWeight: 600 }}>{people}명</span>
          <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
        </button>
        <button type="button" onClick={onProject} style={{ ...rowBtn, height: 48, gap: 8, padding: '0 8px 0 16px', borderLeft: '1px solid var(--line-sel)' }}>
          <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>프로젝트</span>
          <span className="mono" style={{ marginLeft: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{project?.code ?? '없음'}</span>
          <span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span>
        </button>
      </div>
      <button type="button" className="btn btn-m pri" style={{ marginTop: 24 }} onClick={onClose}>다음</button>
    </Sheet>
  );
}

/* ---------- 계정과목과 세목 ---------- */
const PREFIX = ['(제)', '(판)', '(경)'];

export function AccountSheet({ value, recent, onPick, onClose }: { value: Acct; recent: Recent[]; onPick: (a: Acct) => void; onClose: () => void }) {
  const [rows, setRows] = useState<{ account: string; sub_account: string }[]>([]);
  useEffect(() => {
    erpAccounts().then((erp) => erp?.length ? setRows(erp)
      : supabase.from('accounts').select('account, sub_account').not('sub_account', 'is', null).order('id').then(({ data }) => setRows((data ?? []) as typeof rows)));
  }, []);
  const frequent = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of recent) if (r.account && r.sub_account) { const k = `${r.account}\t${r.sub_account}`; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => { const [account, sub] = k.split('\t'); return { account, sub }; });
  }, [recent]);
  const [sel, setSel] = useState<Acct>(value);
  const [prefix, setPrefix] = useState(splitAcct(value?.account ?? frequent[0]?.account ?? '(판)')[0] || '(판)');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(value?.account ?? null);
  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.account.startsWith(prefix) || (q && !(r.account + r.sub_account).includes(q.trim()))) continue;
      const g = m.get(r.account); if (g) g.push(r.sub_account); else m.set(r.account, [r.sub_account]);
    }
    return [...m];
  }, [rows, prefix, q]);
  const same = (a: Acct, b: Acct) => !!a && !!b && a.account === b.account && a.sub === b.sub;

  return (
    <Sheet title="사용 목적" onClose={onClose} tall>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: 14, lineHeight: '20px' }}>
        <span className="muted">비용구분</span>
        <div className="seg" role="tablist" aria-label="비용구분">
          {PREFIX.map((p) => <button key={p} type="button" role="tab" aria-selected={p === prefix} onClick={() => setPrefix(p)}>{p}</button>)}
        </div>
      </div>
      <label className="inp" role="search" style={{ marginTop: 12 }}>
        <span className="muted" style={{ display: 'flex' }}><Search {...I} /></span>
        <input aria-label="과목 또는 세목 찾기" placeholder="과목 또는 세목 찾기" value={q} onChange={(e) => setQ(e.target.value)} style={bare} />
      </label>
      {frequent.length > 0 && !q && (
        <>
          <div className="muted" style={{ marginTop: 16, fontSize: 14, lineHeight: '20px' }}>자주 쓰는</div>
          <div role="group" aria-label="자주 쓰는 계정" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {frequent.map((f) => (
              <button key={f.account + f.sub} type="button" className="chip" aria-pressed={same(sel, f)}
                onClick={() => { setSel(f); setPrefix(splitAcct(f.account)[0]); setOpen(f.account); }}>{splitAcct(f.account)[1]} › {f.sub}</button>
            ))}
          </div>
        </>
      )}
      <div className="muted" style={{ marginTop: 20, fontSize: 14, lineHeight: '20px' }}>전체 과목</div>
      <ul role="tree" aria-label="전체 과목" style={{ listStyle: 'none', margin: '4px 0 0', padding: 0, flex: 1 }}>
        {groups.map(([account, subs], gi) => {
          const expanded = !!q || open === account;
          return (
            <li key={account} role="treeitem" aria-expanded={expanded} style={{ borderTop: gi ? '1px solid var(--line08)' : 0 }}>
              <button type="button" style={{ ...rowBtn, height: 48, fontWeight: 500 }} onClick={() => setOpen(expanded ? null : account)}>
                <span style={{ flex: 1 }}>{splitAcct(account)[1]}</span>
                <span className="muted" style={{ display: 'flex', width: 24, justifyContent: 'center', transform: expanded ? 'rotate(180deg)' : undefined }}><ChevronDown {...I} /></span>
              </button>
              {expanded && (
                <ul role="group" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {subs.map((sub) => {
                    const on = same(sel, { account, sub });
                    return (
                      <li key={sub} role="treeitem" aria-selected={on} style={{ marginLeft: 16, borderTop: '1px solid var(--line08)' }}>
                        <button type="button" onClick={() => setSel({ account, sub })} style={{ ...rowBtn, height: 48, color: on ? 'var(--brand-ink)' : 'var(--ink)', fontWeight: on ? 600 : 400 }}>
                          <span style={{ flex: 1 }}>{sub}</span>
                          {on && <span style={{ display: 'flex', width: 24, justifyContent: 'center' }}><Check {...I} /></span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div style={{ position: 'sticky', bottom: -24, margin: '0 -20px -24px', padding: '12px 20px 24px', borderTop: '1px solid var(--line08)', background: 'var(--modal)' }}>
        <button type="button" className="btn btn-m pri" disabled={!sel} style={{ opacity: sel ? 1 : 0.4 }} onClick={() => sel && onPick(sel)}>
          {sel ? `${sel.account} › ${sel.sub} 선택` : '세목을 골라 주세요'}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- 동반 인원 ---------- */
const avatar: CSSProperties = { flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: '50%', background: 'var(--sel)', color: 'var(--brand-ink)', fontSize: 12, lineHeight: '16px', fontWeight: 600 };
const chipX: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, padding: 0, border: 0, borderRadius: 4, background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer' };

export function AttendeesSheet({ me, value, total, recent, onPick, onClose }: {
  me: { emp_no: string; name: string }; value: Companion[]; total: number | null; recent: Recent[]; onPick: (c: Companion[]) => void; onClose: () => void;
}) {
  const [list, setList] = useState(value);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Companion[]>([]);
  const [ext, setExt] = useState(false);
  const [xName, setXName] = useState('');
  const [xCo, setXCo] = useState('');
  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const t = setTimeout(async () => {
      const term = q.trim(), org = await erpPeople();
      if (org) { setHits(org.filter((e) => e.name.includes(term) || e.dept.includes(term)).slice(0, 30)); return; }
      const { data } = await supabase.rpc('search_employees', { q: term });
      setHits(((data ?? []) as Companion[]).filter((e) => e.emp_no !== me.emp_no));
    }, 250);
    return () => clearTimeout(t);
  }, [q, me.emp_no]);
  // 조직도 API에는 사번이 없어 부서와 이름으로 구분한다
  const key = (c: Companion) => c.emp_no ?? `${c.dept}:${c.name}`;
  const has = (e: Companion) => list.some((c) => !c.external && key(c) === key(e));
  const toggle = (e: Companion) => setList((l) => (has(e) ? l.filter((c) => c.external || key(c) !== key(e)) : [...l, { emp_no: e.emp_no, name: e.name, dept: e.dept }]));
  const recentPeople = useMemo(() => {
    const m = new Map<string, Companion>();
    for (const r of recent) for (const c of r.companions ?? []) if (!c.external && c.emp_no !== me.emp_no && !m.has(key(c))) m.set(key(c), c);
    return [...m.values()].filter((c) => !has(c)).slice(0, 3);
  }, [recent, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = list.length + 1;
  const addExt = () => { if (!xName.trim()) return; setList((l) => [...l, { name: xName.trim(), company: xCo.trim() || undefined, external: true }]); setXName(''); setXCo(''); };

  return (
    <Sheet title="동반 인원" onClose={onClose} tall>
      <div role="list" aria-label="정한 사람" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <span role="listitem" className="chip">{me.name}<span className="muted">(나)</span></span>
        {list.map((c, i) => (
          <span key={i} role="listitem" className="chip" style={{ paddingRight: 4 }}>
            {c.name}{c.external && <span className="muted">외부</span>}
            <button type="button" aria-label={`${c.name} 빼기`} style={chipX} onClick={() => setList((l) => l.filter((_, j) => j !== i))}><X {...I} /></button>
          </span>
        ))}
      </div>
      <label className="inp" role="search" style={{ marginTop: 16, paddingRight: 4 }}>
        <span className="muted" style={{ display: 'flex' }}><Search {...I} /></span>
        <input aria-label="이름 또는 부서" placeholder="이름 또는 부서" value={q} onChange={(e) => setQ(e.target.value)} style={bare} />
        {q && <button type="button" aria-label="검색어 지우기" style={{ ...iconBtn, color: 'var(--ink-3)', borderRadius: 9 }} onClick={() => setQ('')}><X {...I} /></button>}
      </label>
      {hits.length > 0 && (
        <ul role="listbox" aria-label="사원 검색 결과" aria-multiselectable="true" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {hits.map((e, i) => {
            const on = has(e);
            return (
              <li key={e.emp_no} role="option" aria-selected={on} style={{ borderTop: i ? '1px solid var(--line08)' : 0 }}>
                <button type="button" style={{ ...rowBtn, color: on ? 'var(--brand-ink)' : 'var(--ink)' }} onClick={() => toggle(e)}>
                  <span aria-hidden="true" style={avatar}>{e.name.slice(-2)}</span>
                  <span style={{ fontWeight: on ? 600 : 500 }}>{e.name}</span>
                  <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>{e.dept}</span>
                  <span className={on ? '' : 'muted'} style={{ display: 'flex', width: 24, justifyContent: 'center', marginLeft: 'auto' }}>{on ? <Check {...I} /> : <Plus {...I} />}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q && hits.length === 0 && <p className="muted" style={{ margin: '12px 0 0', fontSize: 14, lineHeight: '20px' }}>찾는 사원이 없어요</p>}
      <div className="hr" style={{ marginTop: 8 }} />
      {recentPeople.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 56, flexWrap: 'wrap' }}>
            <span className="muted" style={{ flex: 1, fontSize: 14, lineHeight: '20px' }}>최근 함께한 사람</span>
            {recentPeople.map((c) => <button key={c.emp_no} type="button" className="chip" onClick={() => toggle(c)}><Plus {...I} />{c.name}</button>)}
          </div>
          <div className="hr" />
        </>
      )}
      <button type="button" aria-expanded={ext} aria-controls="ext-form" style={{ ...rowBtn, fontWeight: 500 }} onClick={() => setExt(!ext)}>
        <span style={{ display: 'flex', justifyContent: 'center', width: 32 }}><Plus {...I} /></span>
        <span>외부 인원 추가</span>
        <span className="muted" style={{ display: 'flex', width: 24, justifyContent: 'center', marginLeft: 'auto', transform: ext ? 'rotate(180deg)' : undefined }}><ChevronDown {...I} /></span>
      </button>
      {ext && (
        <div id="ext-form" style={{ display: 'flex', gap: 8 }}>
          <input className="inp" aria-label="이름" placeholder="이름" value={xName} onChange={(e) => setXName(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <input className="inp" aria-label="소속" placeholder="소속" value={xCo} onChange={(e) => setXCo(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="button" className="btn sec" style={{ flex: 'none', height: 48 }} onClick={addExt}>추가</button>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 'auto', paddingTop: 20 }}>
        {total != null && total > 0 && <div className="calc"><span>{won(total)}원 ÷ {n}명 = 1인당 {won(Math.round(total / n))}원</span></div>}
        <button type="button" className="btn btn-m pri" onClick={() => onPick(list)}>{n}명으로 정하기</button>
      </div>
    </Sheet>
  );
}

/* ---------- 프로젝트 ---------- */
export function ProjectSheet({ value, recent, onPick, onClose }: { value: Proj; recent: Recent[]; onPick: (p: Proj) => void; onClose: () => void }) {
  const [rows, setRows] = useState<{ code: string; name: string }[]>([]);
  const [q, setQ] = useState('');
  const [erp, setErp] = useState<{ code: string; name: string }[] | null>(null);
  useEffect(() => { supabase.from('projects').select('code, name').eq('active', true).order('code').then(({ data }) => setRows(data ?? [])); }, []);
  // ERP 프로젝트 검색 (2자부터). 안 되면 DB 목록에서 거른다
  useEffect(() => {
    const t = q.trim(); if (t.length < 2) { setErp(null); return; }
    const h = setTimeout(() => erpProjects(t).then(setErp), 250);
    return () => clearTimeout(h);
  }, [q]);
  const [sel, setSel] = useState<Proj>(value);
  const shown = erp ?? rows.filter((r) => !q.trim() || (r.code + r.name).toLowerCase().includes(q.trim().toLowerCase()));
  const recentRows = useMemo(() => {
    const codes = [...new Set(recent.map((r) => r.project_code).filter(Boolean))].slice(0, 2);
    return codes.map((c) => rows.find((r) => r.code === c)).filter((r): r is { code: string; name: string } => !!r);
  }, [recent, rows]);
  const item = (r: { code: string; name: string }, i: number) => {
    const on = sel?.code === r.code;
    return (
      <li key={r.code} role="option" aria-selected={on} style={{ borderTop: i ? '1px solid var(--line08)' : 0 }}>
        <button type="button" style={{ ...rowBtn, color: on ? 'var(--brand-ink)' : 'var(--ink)' }} onClick={() => setSel(on ? null : r)}>
          <span className="mono" style={{ flex: 'none', width: 92, fontSize: 14, lineHeight: '20px' }}>{r.code}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: on ? 600 : 500 }}>{r.name}</span>
          <span style={{ display: 'flex', width: 24, justifyContent: 'center' }}>{on && <Check {...I} />}</span>
        </button>
      </li>
    );
  };
  return (
    <Sheet title="프로젝트" onClose={onClose} tall>
      <label className="inp" role="search" style={{ marginTop: 12 }}>
        <span className="muted" style={{ display: 'flex' }}><Search {...I} /></span>
        <input aria-label="코드 또는 이름" placeholder="프로젝트 번호나 이름 (2자 이상)" value={q} onChange={(e) => setQ(e.target.value)} style={bare} />
      </label>
      {recentRows.length > 0 && !q && (
        <>
          <div className="muted" style={{ marginTop: 16, fontSize: 14, lineHeight: '20px' }}>최근</div>
          <ul role="listbox" aria-label="최근 프로젝트" style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>{recentRows.map(item)}</ul>
        </>
      )}
      <div className="muted" style={{ marginTop: 20, fontSize: 14, lineHeight: '20px' }}>{erp ? `ERP 검색 결과 ${erp.length}건` : '진행 중 프로젝트'}</div>
      <ul role="listbox" aria-label="진행 중 프로젝트" style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>{shown.map(item)}</ul>
      <div style={{ marginTop: 'auto', paddingTop: 12 }}>
        <button type="button" className="btn btn-m pri" onClick={() => onPick(sel)}>{sel ? `${sel.code} ${sel.name} 선택` : '프로젝트 없이 두기'}</button>
      </div>
    </Sheet>
  );
}

/* ---------- 중복 의심 ---------- */
const ph: CSSProperties = { position: 'relative', marginTop: 8, height: 200, borderRadius: 12, background: '#2E3A4D', overflow: 'hidden' };
const fit: CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' };

export function DupSheet({ hits, url, now, onForce, onClose, busy }: {
  hits: DupHit[]; url: string | null; now: { date: string; time: string; amount: number | null; merchant: string }; onForce: () => void; onClose: () => void; busy: boolean;
}) {
  const h = hits[0];
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    if (h.image_path) supabase.storage.from('receipts').createSignedUrl(h.image_path, 3600).then(({ data }) => setImg(data?.signedUrl ?? null));
  }, [h.image_path]);
  const at = `${h.used_at} ${h.used_time?.slice(0, 5) ?? ''}`.trim();
  const rows: [string, string, boolean][] = [
    ['결제일시', at, at === `${now.date} ${now.time}`.trim()],
    ['금액', `${won(h.amount)}원`, h.amount === now.amount],
    ['거래처', h.merchant, h.merchant.replace(/\s/g, '') === now.merchant.replace(/\s/g, '')],
  ];
  return (
    <Sheet title="같은 영수증이 있어요" onClose={onClose}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {[...new Set(hits.map((x) => x.reason))].map((r) => <span key={r} className="tag s-warn">{r}</span>)}
        {hits.length > 1 && <span className="muted" style={{ fontSize: 14, lineHeight: '24px' }}>외 {hits.length - 1}건</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 16 }}>
        <figure style={{ margin: 0 }}>
          <figcaption style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink)' }}>방금 찍은 사진</figcaption>
          <div style={ph}>{url && <img src={url} alt="방금 찍은 영수증" style={fit} />}</div>
        </figure>
        <figure style={{ margin: 0 }}>
          <figcaption style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink)' }}>{day(h.used_at)} 등록함</figcaption>
          <Link to={`/m/r/${h.id}`} aria-label="등록된 영수증 보기" style={{ ...ph, display: 'block', background: 'var(--ph)', boxShadow: 'inset 0 0 0 1px var(--line08)' }}>
            {img ? <img src={img} alt="등록된 영수증" style={fit} /> : <span className="muted" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>사진 없음</span>}
          </Link>
        </figure>
      </div>
      <dl style={{ margin: '12px 0 0' }}>
        {rows.map(([k, v, eq], i) => (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', alignItems: 'center', gap: 12, height: 44, borderTop: i ? '1px solid var(--line08)' : 0 }}>
            <dt className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>{k}</dt>
            <dd style={{ margin: 0, color: 'var(--ink)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</dd>
            <dd className={eq ? 'muted' : 's-bad'} style={{ margin: 0, display: 'inline-flex', gap: 6, fontSize: 14, lineHeight: '20px' }}><span className="mono" aria-hidden="true">{eq ? '=' : '≠'}</span>{eq ? '같음' : '다름'}</dd>
          </div>
        ))}
      </dl>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
        <button type="button" className="btn btn-m pri" onClick={onClose}>취소</button>
        <button type="button" className="btn btn-m line" disabled={busy} onClick={onForce}>{busy ? '등록 중' : '다른 결제예요, 그래도 등록'}</button>
      </div>
      <p className="muted" style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 13, lineHeight: '18px' }}>재무회계팀에 중복 의심으로 표시됩니다</p>
    </Sheet>
  );
}
