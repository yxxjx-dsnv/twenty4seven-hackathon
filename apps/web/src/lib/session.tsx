import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, type Profile } from './supabase';
import { seedDemo } from './demo';

interface Ctx { session: Session | null; profile: Profile | null; loading: boolean; refresh: () => Promise<void> }
const SessionCtx = createContext<Ctx>({ session: null, profile: null, loading: true, refresh: async () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(s: Session | null) {
    setSession(s);
    if (!s) { setProfile(null); setLoading(false); return; }
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
    setProfile(data as Profile | null);
    setLoading(false);
  }

  useEffect(() => {
    // ?demo=employee|admin 으로 들어오면 데모 계정으로 바로 로그인 (심사위원은 로그인 없이 본다)
    const demo = new URLSearchParams(location.search).get('demo');
    let pending = false; // 데모 로그인 중에는 '세션 없음'으로 첫 화면에 튕기지 않게
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session && (demo === 'employee' || demo === 'admin')) {
        pending = true;
        await demoLogin(demo).catch(() => {});
        pending = false;
        const { data: d } = await supabase.auth.getSession();
        load(d.session);
        return;
      }
      load(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { if (!pending) load(s); });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionCtx.Provider value={{ session, profile, loading, refresh: () => load(session) }}>{children}</SessionCtx.Provider>;
}

export const useSession = () => useContext(SessionCtx);

/** 사번이면 사번@t47.app 로 바꿔 이메일 로그인 */
export const toEmail = (id: string) => (id.includes('@') ? id.trim() : `${id.trim()}@t47.app`);

export async function signIn(id: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: toEmail(id), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? '사번 또는 비밀번호가 맞지 않아요' : error.message);
}

export async function signUp(empNo: string, name: string, email: string, password: string) {
  const { error } = await supabase.auth.signUp({ email: toEmail(email || empNo), password, options: { data: { emp_no: empNo, name } } });
  if (error) throw new Error(error.message);
}

/* 심사용 데모 계정. 가상 인물(seed.sql)이고, 처음 누르면 가입부터 한다 */
const DEMO = {
  employee: { empNo: '20240002', name: '이예시', email: 'demo.employee@t47.app' },
  admin: { empNo: '20240001', name: '김가상', email: 'demo.admin@t47.app' },
} as const;
const DEMO_PW = 'demo-t47-2026';

export async function demoLogin(role: keyof typeof DEMO) {
  const d = DEMO[role];
  let r = await supabase.auth.signInWithPassword({ email: d.email, password: DEMO_PW });
  if (r.error) {
    const up = await supabase.auth.signUp({ email: d.email, password: DEMO_PW, options: { data: { emp_no: d.empNo, name: d.name } } });
    if (up.error) throw new Error(up.error.message);
    r = await supabase.auth.signInWithPassword({ email: d.email, password: DEMO_PW });
    if (r.error) throw new Error(r.error.message);
  }
  if (role === 'employee') await seedDemo();
}

export const signOut = () => supabase.auth.signOut();
