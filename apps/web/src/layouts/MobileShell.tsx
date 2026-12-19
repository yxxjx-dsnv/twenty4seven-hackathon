import type { ReactNode } from 'react';
import { NavLink, Navigate } from 'react-router';
import { House, List, Settings } from 'lucide-react';
import { Root } from '../lib/theme';
import { useSession } from '../lib/session';

/** 모바일 화면 틀: 390 폭, tab=false면 탭바 없음(등록 흐름 등) */
export function MobileShell({ children, tab = true }: { children: ReactNode; tab?: boolean }) {
  const { session, loading } = useSession();
  if (loading) return null;
  if (!session) return <Navigate to="/m/login" replace />;
  return (
    <Root className="mobile-frame" style={{ minHeight: '100vh', paddingBottom: tab ? 84 : 0 }}>
      {children}
      {tab && (
        <nav className="tabbar" aria-label="탭" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 0, width: '100%', maxWidth: 390 }}>
          <NavLink to="/m" end className="tab"><House size={20} strokeWidth={1.5} /><span>홈</span></NavLink>
          <NavLink to="/m/history" className="tab"><List size={20} strokeWidth={1.5} /><span>기록</span></NavLink>
          <NavLink to="/m/settings" className="tab"><Settings size={20} strokeWidth={1.5} /><span>설정</span></NavLink>
        </nav>
      )}
    </Root>
  );
}
