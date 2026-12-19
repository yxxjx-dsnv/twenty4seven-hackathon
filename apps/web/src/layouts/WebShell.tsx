import type { ReactNode } from 'react';
import { NavLink, Navigate, useNavigate } from 'react-router';
import { Root, ModeButton } from '../lib/theme';
import { useSession, signOut } from '../lib/session';

export interface NavItem { to: string; label: string; icon: ReactNode; count?: number; bottom?: boolean }

/** 웹 틀: 위 막대 + 왼쪽 메뉴. admin=true면 관리자만 들어온다 */
export function WebShell({ nav, admin = false, children }: { nav: NavItem[]; admin?: boolean; children: ReactNode }) {
  const { session, profile, loading } = useSession();
  const go = useNavigate();
  if (loading) return null;
  if (!session) return <Navigate to="/" replace />;
  if (admin && profile && profile.role !== 'admin') return <Navigate to="/w" replace />;
  const top = nav.filter((n) => !n.bottom), bottom = nav.filter((n) => n.bottom);
  const link = (n: NavItem) => (
    <NavLink key={n.to} to={n.to} end>
      {n.icon}{n.label}{n.count != null && <span className="cnt">{n.count}</span>}
    </NavLink>
  );
  return (
    <Root className="web" style={{ width: '100%', minHeight: '100vh', display: 'grid', gridTemplateColumns: '196px minmax(0, 1fr)', gridTemplateRows: '56px 1fr' }}>
      <header className="topbar" style={{ gridColumn: '1 / 3' }}>
        <a href="/" className="brand"><span className="logo" role="img" aria-label="enscape"></span>재무팀</a>
        <span className="muted" style={{ fontSize: 14 }}>{admin ? '재무회계팀' : '사원'}</span>
        <span style={{ flex: 1 }} />
        {profile && <span style={{ fontSize: 14, color: 'var(--ink)' }}>{profile.dept} {profile.name}</span>}
        <ModeButton />
        <button type="button" className="btn line" onClick={async () => { await signOut(); go('/'); }}>나가기</button>
      </header>
      <nav className="sidenav" aria-label="메뉴">
        {top.map(link)}
        {bottom.length > 0 && <span style={{ flex: 1 }} />}
        {bottom.map(link)}
      </nav>
      <main style={{ minWidth: 0 }}>{children}</main>
    </Root>
  );
}
