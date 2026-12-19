import { useState } from 'react';
import { useNavigate, Link } from 'react-router';
import { Root } from '../lib/theme';
import { signIn, demoLogin } from '../lib/session';
import { supabase } from '../lib/supabase';

/** 웹 첫 화면: 사원/관리자 로그인 */
export default function Start() {
  const go = useNavigate();
  const [role, setRole] = useState<'employee' | 'admin'>('employee');
  const [id, setId] = useState(''); const [pw, setPw] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  async function after() {
    // 관리자는 모든 프로필을 볼 수 있어서 본인 행으로 좁혀야 한다 (안 좁히면 여러 행이라 실패해 /w로 감)
    const { data: u } = await supabase.auth.getUser();
    const { data } = await supabase.from('profiles').select('role').eq('id', u.user?.id ?? '').single();
    go(data?.role === 'admin' ? '/admin' : '/w'); // 관리자 계정은 탭과 상관없이 관리자 화면
  }
  async function run(f: () => Promise<void>) {
    setBusy(true); setErr('');
    try { await f(); await after(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Root className="web hero" style={{ width: '100%', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="topbar">
        <Link to="/" className="brand"><span className="logo" role="img" aria-label="enscape"></span>재무팀</Link>
        <span style={{ flex: 1 }} />
        <Link to="/m" className="btn line" style={{ color: 'var(--hero-ink)' }}>모바일 앱</Link>
      </header>
      <main style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 420px', alignItems: 'center', gap: 80, padding: '48px 120px 72px' }}>
        <section aria-labelledby="h-prod">
          <h1 id="h-prod" style={{ margin: 0 }}><span className="logo-full" role="img" aria-label="enscape Machine Vision & AI Lab" style={{ width: 480, height: 106 }} /></h1>
        </section>
        <form className="login" aria-labelledby="h-login" style={{ padding: 28, display: 'flex', flexDirection: 'column' }} onSubmit={(e) => { e.preventDefault(); run(() => signIn(id, pw)); }}>
          <h2 id="h-login" className="ttl" style={{ margin: 0, fontSize: 20, lineHeight: '28px' }}>로그인</h2>
          <div className="seg" role="tablist" aria-label="사용자 구분" style={{ marginTop: 16, display: 'flex' }}>
            <button type="button" role="tab" aria-selected={role === 'employee'} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setRole('employee')}>일반 사원</button>
            <button type="button" role="tab" aria-selected={role === 'admin'} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setRole('admin')}>관리자</button>
          </div>
          <label style={{ marginTop: 20, fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-2)' }}>사번
            <input className="inp" style={{ marginTop: 8 }} placeholder="예: 20240002" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" />
          </label>
          <label style={{ marginTop: 16, fontSize: 14, lineHeight: '20px', fontWeight: 500, color: 'var(--ink-2)' }}>비밀번호
            <input className="inp" type="password" style={{ marginTop: 8 }} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </label>
          {err && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--bad-ink)' }}>{err}</p>}
          <button type="submit" className="btn pri" disabled={busy} style={{ marginTop: 24, width: '100%' }}>로그인</button>
          <div style={{ margin: '24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
            <hr className="hr" style={{ flex: 1 }} /><span className="muted" style={{ fontSize: 13, lineHeight: '18px' }}>또는</span><hr className="hr" style={{ flex: 1 }} />
          </div>
          <button type="button" className="btn line" disabled={busy} style={{ width: '100%' }} onClick={() => run(() => demoLogin(role))}>
            {role === 'admin' ? '관리자 데모로 보기' : '사원 데모로 보기'}
          </button>
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 13, lineHeight: '18px' }}>
            <Link to="/m/signup" style={{ fontWeight: 600 }}>회원가입</Link>
            <span className="muted">가상 데이터</span>
          </div>
        </form>
      </main>
    </Root>
  );
}
