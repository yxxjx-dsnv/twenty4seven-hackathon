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
    // 데모 로그인 중에는 '세션 없음'으로 첫 화면에 튕기지 않게. 구독 직후 오는 첫 알림(INITIAL_SESSION)도 막아야 해서 처음부터 켠다
    let pending = demo === 'employee' || demo === 'admin';
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session && (demo === 'employee' || demo === 'admin')) {
        await demoLogin(demo).catch(() => {});
        pending = false;
        const { data: d } = await supabase.auth.getSession();
        load(d.session);
        return;
      }
      pending = false;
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
  if (error) throw new Error(error.message === 'Invalid login credentials' ? '사번 또는 비밀번호가 일치하지 않습니다' : error.message);
}

/** 가입: 서버 signup 함수가 ERP 조직도로 이름을 확인한 뒤 계정을 만든다. 같은 이름이 여러 부서면 부서 목록을 돌려준다 */
export async function signUp(empNo: string, name: string, email: string, password: string, dept?: string): Promise<{ needDept?: string[] }> {
  const { error } = await supabase.functions.invoke('signup', { body: { emp_no: empNo.trim(), name: name.trim(), email: email.trim() || undefined, password, dept } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json().catch(() => null);
    if (body?.need_dept) return { needDept: body.need_dept as string[] };
    throw new Error(body?.error || '가입하지 못했습니다. 잠시 후 다시 시도해 주세요');
  }
  const { error: e2 } = await supabase.auth.signInWithPassword({ email: toEmail(email.trim() || empNo).toLowerCase(), password });
  if (e2) throw new Error(e2.message);
  return {};
}

/* 심사용 데모 계정. 가상 인물(seed.sql)이고, 처음 누르면 가입부터 한다 */
const DEMO = {
  employee: { empNo: '20240002', name: '이예시', email: '20240002@t47.app' },
  admin: { empNo: '20240001', name: '김가상', email: '20240001@t47.app' },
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
