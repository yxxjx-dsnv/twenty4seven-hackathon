// 운영사 ERP API (Supabase erp 함수가 키를 붙여 대신 부른다). 실패하면 null → 화면은 DB 목록으로 대신한다
import { supabase, SUPABASE_URL } from './supabase';

async function get<T>(path: string): Promise<T | null> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) return null;
    const res = await fetch(`${SUPABASE_URL}/functions/v1/erp/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch { return null; }
}

/** 계정과목과 세목 */
export async function erpAccounts() {
  const d = await get<{ account: string; sub_accounts: string[] }[]>('expense-categories');
  return d?.flatMap((a) => a.sub_accounts.map((sub_account) => ({ account: a.account, sub_account }))) ?? null;
}

interface Dept { DeptName: string; employees?: { EmpName: string }[]; children?: Dept[] }
let people: Promise<{ name: string; dept: string }[] | null> | null = null;
/** 조직도를 사람 목록으로 편다 (실명이 있어 화면 메모리에만 두고 저장하지 않는다) */
export function erpPeople() {
  people ??= get<Dept[]>('org-chart').then((tree) => {
    if (!tree) { people = null; return null; }
    const out: { name: string; dept: string }[] = [];
    const walk = (d: Dept) => { for (const e of d.employees ?? []) out.push({ name: e.EmpName, dept: d.DeptName }); d.children?.forEach(walk); };
    tree.forEach(walk);
    return out;
  });
  return people;
}

/** 프로젝트 번호나 이름 일부 (2자 이상) */
export async function erpProjects(q: string) {
  const d = await get<{ items: { PJTNo: string; PJTName: string; ISComplete: string }[] }>(`projects/search?q=${encodeURIComponent(q)}&limit=10`);
  return d?.items.map((p) => ({ code: p.PJTNo, name: p.PJTName, done: p.ISComplete === '1' })) ?? null;
}

export interface Vehicle { plate_number: string; manufacturer: string; model: string; status: string }
export const erpVehicles = () => get<Vehicle[]>('vehicles');
