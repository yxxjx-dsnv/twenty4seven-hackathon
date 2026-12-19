import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, ChevronLeft } from 'lucide-react';
import { Root } from '../../lib/theme';
import { signUp } from '../../lib/session';
import { I } from './ui';

function Box({ on, set, id }: { on: boolean; set: (v: boolean) => void; id: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-labelledby={id} onClick={() => set(!on)} style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, padding: 0, border: 0, borderRadius: 4, background: on ? 'var(--brand)' : 'transparent', boxShadow: on ? 'none' : 'inset 0 0 0 1.5px var(--line24)', color: 'var(--on-fill)', cursor: 'pointer' }}>
      {on && <Check {...I} />}
    </button>
  );
}

export default function Signup() {
  const nav = useNavigate();
  const [empNo, setEmpNo] = useState('');
  const [depts, setDepts] = useState<string[] | null>(null); // 같은 이름이 여러 부서일 때
  const [dept, setDept] = useState('');
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [agree, setAgree] = useState(false);
  const [loc, setLoc] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const pwOk = pw.length >= 8 && /[a-zA-Z]/.test(pw) && /\d/.test(pw);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (!/^\d{6,8}$/.test(empNo.trim())) return setErr('사번은 숫자 6~8자리로 입력해 주세요');
    if (depts && !dept) return setErr('부서를 선택해 주세요');
    if (!pwOk) return setErr('비밀번호는 8자 이상, 영문과 숫자를 넣어 주세요');
    if (pw !== pw2) return setErr('비밀번호가 서로 달라요');
    if (!agree) return setErr('개인정보 수집과 이용에 동의해 주세요');
    setBusy(true);
    try {
      const r = await signUp(empNo, name, '', pw, dept || undefined);
      if (r.needDept) { setDepts(r.needDept); setErr('같은 이름이 여러 부서에 있습니다. 부서를 선택해 주세요'); return; }
      localStorage.setItem('t47-save-location', loc ? '1' : '0');
      localStorage.setItem('t47-onboard', 'pending');
      nav('/m/welcome', { replace: true });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Root className="mobile-frame" style={{ minHeight: '100vh', overflow: 'hidden', padding: '44px 20px 124px' }}>
      <form onSubmit={submit}>
        <header style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', height: 56 }}>
          <Link to="/m/login" aria-label="뒤로" style={{ justifySelf: 'start', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, marginLeft: -11, color: 'var(--ink)' }}><ChevronLeft {...I} /></Link>
          <h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>회원가입</h1>
          <span />
        </header>

        <div style={{ marginTop: 16 }}>
          <label htmlFor="l-no" className="lbl">사번</label>
          <input id="l-no" className="inp mono" inputMode="numeric" maxLength={8} placeholder="숫자 6~8자리" value={empNo} onChange={(e) => setEmpNo(e.target.value.replace(/\D/g, ''))} required style={{ marginTop: 8 }} />
        </div>

        <div style={{ marginTop: 20 }}>
          <label htmlFor="l-name" className="lbl">이름</label>
          <input id="l-name" className="inp" value={name} onChange={(e) => { setName(e.target.value); setDepts(null); setDept(''); }} required style={{ marginTop: 8 }} />
          <div className="st s-mute" style={{ display: 'flex', marginTop: 8 }}>회사 조직도에 있는 이름으로 확인합니다</div>
          {depts && (
            <div role="radiogroup" aria-label="부서" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {depts.map((d) => <button key={d} type="button" role="radio" aria-checked={dept === d} className="chip" aria-pressed={dept === d} onClick={() => setDept(d)}>{d}</button>)}
            </div>
          )}
        </div>
        <div style={{ marginTop: 20 }}>
          <label htmlFor="l-pw" className="lbl">비밀번호</label>
          <input id="l-pw" className="inp" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required style={{ marginTop: 8 }} />
          <div className={`st ${pwOk ? 's-ok' : 's-mute'}`} style={{ display: 'flex', marginTop: 8 }}>8자 이상, 영문과 숫자 포함</div>
        </div>
        <div style={{ marginTop: 20 }}>
          <label htmlFor="l-pw2" className="lbl">비밀번호 확인</label>
          <input id="l-pw2" className={`inp${pw2 && pw2 !== pw ? ' err' : ''}`} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required style={{ marginTop: 8 }} />
        </div>

        <section aria-labelledby="l-terms" style={{ marginTop: 32 }}>
          <h2 id="l-terms" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>약관 동의</h2>
          <ul className="panel" style={{ margin: '12px 0 0', padding: '0 16px', listStyle: 'none' }}>
            <li style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0', borderBottom: '1px solid var(--line08)' }}>
              <Box on={agree} set={setAgree} id="t1" />
              <span id="t1" style={{ flex: 1, minWidth: 0, color: 'var(--ink)' }}>개인정보 수집과 이용 <span className="muted" style={{ fontSize: 14 }}>필수</span></span>
            </li>
            <li style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '16px 0' }}>
              <span style={{ marginTop: 2 }}><Box on={loc} set={setLoc} id="t2" /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span id="t2" style={{ color: 'var(--ink)' }}>위치 정보 이용 <span className="muted" style={{ fontSize: 14 }}>선택</span></span>
                <span className="muted" style={{ marginTop: 2, fontSize: 13, lineHeight: '18px' }}>영수증을 찍은 곳을 지도와 기록 검색에 씁니다</span>
              </span>
            </li>
          </ul>
        </section>
        {err && <p role="alert" className="s-bad" style={{ margin: '16px 0 0', fontSize: 14, lineHeight: '20px' }}>{err}</p>}

        <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 390, bottom: 0, padding: '16px 20px 24px', background: 'var(--bg)', borderTop: '1px solid var(--line08)' }}>
          <button type="submit" className="btn btn-m pri" disabled={busy} style={{ display: 'flex' }}>가입하고 시작하기</button>
        </div>
      </form>
    </Root>
  );
}
