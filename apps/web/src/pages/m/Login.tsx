import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Root } from '../../lib/theme';
import { signIn, demoLogin, useSession } from '../../lib/session';

export default function Login() {
  const { session, loading } = useSession();
  const nav = useNavigate();
  const [role, setRole] = useState<'employee' | 'admin'>('employee');
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && session && !busy) return <Navigate to="/m" replace />;

  async function run(f: () => Promise<void>) {
    setErr(''); setBusy(true);
    try { await f(); nav(role === 'admin' ? '/admin' : '/m'); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); run(() => signIn(id, pw)); };

  return (
    <Root className="mobile-frame" style={{ minHeight: '100vh', overflow: 'hidden', padding: '44px 20px 0' }}>
      <form onSubmit={submit}>
        <header style={{ paddingTop: 48 }}>
          <div className="brand" style={{ gap: 12, fontSize: 22, lineHeight: '32px' }}><span className="logo" role="img" aria-label="enscape" style={{ width: 184, height: 26 }} />영수증</div>
        </header>

        <div style={{ marginTop: 40 }}>
          <div className="seg" role="tablist" aria-label="로그인 구분" style={{ display: 'flex' }}>
            <button type="button" role="tab" aria-selected={role === 'employee'} onClick={() => setRole('employee')} style={{ flex: 1, justifyContent: 'center' }}>개인</button>
            <button type="button" role="tab" aria-selected={role === 'admin'} onClick={() => setRole('admin')} style={{ flex: 1, justifyContent: 'center' }}>관리자</button>
          </div>
        </div>

        <div style={{ marginTop: 28 }}>
          <label htmlFor="l-id" className="lbl">사번</label>
          <input id="l-id" className="inp mono" autoComplete="username" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} required style={{ marginTop: 8 }} />
        </div>
        <div style={{ marginTop: 20 }}>
          <label htmlFor="l-pw" className="lbl">비밀번호</label>
          <input id="l-pw" className="inp" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required style={{ marginTop: 8 }} />
        </div>
        {err && <p role="alert" className="s-bad" style={{ margin: '12px 0 0', fontSize: 14, lineHeight: '20px' }}>{err}</p>}

        <div style={{ position: 'absolute', left: 20, right: 20, bottom: 32 }}>
          <button type="submit" className="btn btn-m pri" disabled={busy} style={{ display: 'flex' }}>로그인</button>
          <button type="button" className="btn btn-m sec" disabled={busy} onClick={() => run(() => demoLogin(role))} style={{ display: 'flex', marginTop: 8 }}>데모로 보기</button>
          <p style={{ margin: '16px 0 0', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, fontSize: 14, lineHeight: '20px' }}>
            <Link to="/m/signup" className="muted">회원가입</Link>
          </p>
        </div>
      </form>
    </Root>
  );
}
