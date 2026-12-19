import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router';
import { SessionProvider } from './lib/session';
import Start from './pages/Start';

const p = (f: () => Promise<{ default: React.ComponentType }>) => { const C = lazy(f); return <C />; };

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Start />} />
            {/* 모바일 (pages/m) */}
            <Route path="/m/login" element={p(() => import('./pages/m/Login'))} />
            <Route path="/m/signup" element={p(() => import('./pages/m/Signup'))} />
            <Route path="/m" element={p(() => import('./pages/m/Home'))} />
            <Route path="/m/spend" element={p(() => import('./pages/m/Spend'))} />
            <Route path="/m/subs" element={p(() => import('./pages/m/Subs'))} />
            <Route path="/m/new" element={p(() => import('./pages/m/Register'))} />
            <Route path="/m/history" element={p(() => import('./pages/m/History'))} />
            <Route path="/m/r/:id" element={p(() => import('./pages/m/Detail'))} />
            <Route path="/m/memory" element={p(() => import('./pages/m/Memory'))} />
            <Route path="/m/monthly" element={p(() => import('./pages/m/Monthly'))} />
            <Route path="/m/settings" element={p(() => import('./pages/m/Settings'))} />
            <Route path="/m/install" element={p(() => import('./pages/m/Install'))} />
            <Route path="/m/welcome" element={p(() => import('./pages/m/Welcome'))} />
            {/* 웹 사원 (pages/w) */}
            <Route path="/w" element={p(() => import('./pages/w/Records'))} />
            <Route path="/w/export" element={p(() => import('./pages/w/Export'))} />
            {/* 웹 관리자 (pages/admin) */}
            <Route path="/admin" element={p(() => import('./pages/admin/Home'))} />
            <Route path="/admin/receipts" element={p(() => import('./pages/admin/Receipts'))} />
            <Route path="/admin/match" element={p(() => import('./pages/admin/Match'))} />
            <Route path="/admin/verify" element={p(() => import('./pages/admin/Verify'))} />
            <Route path="/admin/region" element={p(() => import('./pages/admin/Region'))} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </SessionProvider>
  );
}
