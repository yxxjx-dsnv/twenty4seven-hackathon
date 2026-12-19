// POST /functions/v1/signup — 조직도(ERP)에 있는 사원만 가입. anon 키로 부른다(아직 세션 없음).
// 역할은 서버가 정한다: 조직도에서 찾은 부서가 재무회계팀이면 admin. 이름·이메일·비밀번호는 로그에 남기지 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Dept = { DeptName: string; employees?: { EmpName: string }[]; children?: Dept[] };
let chart: { at: number; roots: Dept[] } | null = null; // erp 함수와 같은 5분 캐시

async function orgChart(): Promise<Dept[]> {
  if (chart && Date.now() - chart.at < 5 * 60_000) return chart.roots;
  const base = Deno.env.get('ERP_BASE_URL')?.replace(/\/$/, '');
  const key = Deno.env.get('ERP_API_KEY');
  if (!base || !key) throw new Error('no erp config');
  const res = await fetch(`${base}/org-chart`, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`erp ${res.status}`);
  chart = { at: Date.now(), roots: await res.json() };
  return chart.roots;
}

/** 이름이 정확히 같은 사원이 있는 부서 이름들 (중복 제거) */
function deptsOf(name: string, nodes: Dept[], out = new Set<string>()): Set<string> {
  for (const d of nodes) {
    if (d.employees?.some((e) => e.EmpName?.trim() === name)) out.add(d.DeptName);
    deptsOf(name, d.children ?? [], out);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST만 지원합니다' }, 405);

  let b: { emp_no?: unknown; name?: unknown; email?: unknown; password?: unknown; dept?: unknown };
  try {
    b = await req.json();
  } catch {
    return json({ error: 'JSON 본문이 필요합니다' }, 400);
  }
  const empNo = String(b.emp_no ?? '').trim();
  const name = String(b.name ?? '').trim();
  const password = String(b.password ?? '');
  const dept = String(b.dept ?? '').trim();
  const email = (String(b.email ?? '').trim() || `${empNo}@t47.app`).toLowerCase();

  if (!/^\d{6,8}$/.test(empNo)) return json({ error: '사번은 숫자 6~8자리로 입력해 주세요' }, 400);
  if (!name) return json({ error: '이름을 입력해 주세요' }, 400);
  if (password.length < 8) return json({ error: '비밀번호는 8자 이상으로 입력해 주세요' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: '이메일 형식이 올바르지 않습니다' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { count: empTaken } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('emp_no', empNo);
  if (empTaken) return json({ error: '이미 가입된 사번입니다' }, 409);

  let found: string[] = [];
  let erpDown = false;
  try {
    found = [...deptsOf(name, await orgChart())];
  } catch (e) {
    erpDown = true;
    console.error(`signup: 조직도 확인 실패 (${(e as Error).message})`);
  }
  // 조직도에 아직 안 올라온 신규 입사자: 인사 등록표(employees)에 사번과 이름이 함께 있으면 그 부서로
  if (!found.length) {
    const { data: emp } = await admin.from('employees').select('dept').eq('emp_no', empNo).eq('name', name).eq('active', true).maybeSingle();
    if (emp?.dept) found = [emp.dept];
  }
  if (!found.length && erpDown) return json({ error: '지금은 사원 확인을 할 수 없습니다. 잠시 후 다시 시도해 주세요' }, 502);
  if (!found.length) return json({ error: '조직도에 없는 이름입니다' }, 403);
  let matched: string;
  if (dept) {
    if (!found.includes(dept)) return json({ error: '선택한 부서에 그 이름이 없습니다' }, 403);
    matched = dept;
  } else if (found.length > 1) {
    return json({ need_dept: found.sort() }, 409);
  } else {
    matched = found[0];
  }

  // ponytail: 이름+부서로만 본인을 가린다(ERP에 사번이 없음). 같은 이름+부서는 한 계정만.
  const { count: personTaken } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('name', name).eq('dept', matched);
  if (personTaken) return json({ error: '이미 가입된 사원입니다' }, 409);

  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { emp_no: empNo, name } });
  if (error || !data.user) {
    const taken = (error as { code?: string } | null)?.code === 'email_exists' || /already/i.test(error?.message ?? '');
    if (taken) return json({ error: '이미 사용 중인 이메일입니다' }, 409);
    console.error(`signup: 계정 생성 실패 (${(error as { code?: string } | null)?.code ?? 'unknown'})`);
    return json({ error: '가입하지 못했습니다. 잠시 후 다시 시도해 주세요' }, 500);
  }

  const role = matched === '재무회계팀' ? 'admin' : 'employee';
  const { error: pe } = await admin.from('profiles').update({ emp_no: empNo, name, dept: matched, role }).eq('id', data.user.id);
  if (pe) {
    await admin.auth.admin.deleteUser(data.user.id); // 역할 없이 남지 않게 되돌린다
    console.error(`signup: 프로필 저장 실패 (${pe.code})`);
    return json({ error: '가입하지 못했습니다. 잠시 후 다시 시도해 주세요' }, 500);
  }
  return json({ ok: true, dept: matched, role });
});
