import { Component, lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router';
import { SessionProvider } from './lib/session';
import Start from './pages/Start';

const P_m_Login = lazy(() => import('./pages/m/Login'));
const P_m_Signup = lazy(() => import('./pages/m/Signup'));
const P_m_Home = lazy(() => import('./pages/m/Home'));
const P_m_Spend = lazy(() => import('./pages/m/Spend'));
const P_m_Subs = lazy(() => import('./pages/m/Subs'));
const P_m_Register = lazy(() => import('./pages/m/Register'));
const P_m_History = lazy(() => import('./pages/m/History'));
const P_m_Detail = lazy(() => import('./pages/m/Detail'));
const P_m_Memory = lazy(() => import('./pages/m/Memory'));
const P_m_Monthly = lazy(() => import('./pages/m/Monthly'));
const P_m_Settings = lazy(() => import('./pages/m/Settings'));
const P_m_Install = lazy(() => import('./pages/m/Install'));
const P_m_Welcome = lazy(() => import('./pages/m/Welcome'));
const P_w_Records = lazy(() => import('./pages/w/Records'));
const P_w_Export = lazy(() => import('./pages/w/Export'));
const P_admin_Home = lazy(() => import('./pages/admin/Home'));
const P_admin_Receipts = lazy(() => import('./pages/admin/Receipts'));
const P_admin_Match = lazy(() => import('./pages/admin/Match'));
const P_admin_Verify = lazy(() => import('./pages/admin/Verify'));
const P_admin_Region = lazy(() => import('./pages/admin/Region'));

// 배포가 바뀌면 열려 있던 화면이 옛 파일을 찾다가 실패한다. 흰 화면 대신 한 번 새로 불러온다
export function reloadOnce() {
  const last = Number(sessionStorage.getItem('reloadedAt') || 0);
  if (Date.now() - last < 10000) return false;
  sessionStorage.setItem('reloadedAt', String(Date.now()));
  location.reload();
  return true;
}

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); reloadOnce(); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: 16 }}>화면을 불러오지 못했습니다</p>
        <button type="button" className="btn pri" onClick={() => location.reload()}>다시 불러오기</button>
      </div>
    );
  }
}

const Loading = () => <div className="muted" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>불러오는 중</div>;

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Guard>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Start />} />
            {/* 모바일 (pages/m) */}
            <Route path="/m/login" element={<P_m_Login />} />
            <Route path="/m/signup" element={<P_m_Signup />} />
            <Route path="/m" element={<P_m_Home />} />
            <Route path="/m/spend" element={<P_m_Spend />} />
            <Route path="/m/subs" element={<P_m_Subs />} />
            <Route path="/m/new" element={<P_m_Register />} />
            <Route path="/m/history" element={<P_m_History />} />
            <Route path="/m/r/:id" element={<P_m_Detail />} />
            <Route path="/m/memory" element={<P_m_Memory />} />
            <Route path="/m/monthly" element={<P_m_Monthly />} />
            <Route path="/m/settings" element={<P_m_Settings />} />
            <Route path="/m/install" element={<P_m_Install />} />
            <Route path="/m/welcome" element={<P_m_Welcome />} />
            {/* 웹 사원 (pages/w) */}
            <Route path="/w" element={<P_w_Records />} />
            <Route path="/w/export" element={<P_w_Export />} />
            {/* 웹 관리자 (pages/admin) */}
            <Route path="/admin" element={<P_admin_Home />} />
            <Route path="/admin/receipts" element={<P_admin_Receipts />} />
            <Route path="/admin/match" element={<P_admin_Match />} />
            <Route path="/admin/verify" element={<P_admin_Verify />} />
            <Route path="/admin/region" element={<P_admin_Region />} />
          </Routes>
        </Suspense>
        </Guard>
      </BrowserRouter>
    </SessionProvider>
  );
}
