// GET /functions/v1/org?emp_no=20240001 — 사번으로 직원·부서 확인.
// 조직도 API 명세가 나오면 ORG_API_URL 시크릿만 넣으면 실제 API로 넘어간다. 없으면 employees 목업 테이블.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** 사번은 숫자·문자 어느 쪽으로 와도 같은 문자열로 맞춘다. */
const norm = (v: unknown) => String(v ?? '').trim().replace(/\.0+$/, '');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const empNo = norm(url.searchParams.get('emp_no') ?? (req.method === 'POST' ? (await req.json().catch(() => ({}))).emp_no : ''));
  if (!empNo) return json({ error: 'emp_no가 필요합니다' }, 400);

  const real = Deno.env.get('ORG_API_URL');
  if (real) {
    const r = await fetch(`${real}?emp_no=${encodeURIComponent(empNo)}`, { headers: { Authorization: `Bearer ${Deno.env.get('ORG_API_KEY') ?? ''}` } });
    if (!r.ok) return json({ error: `조직도 API 오류 ${r.status}` }, r.status === 404 ? 404 : 502);
    const e = await r.json();
    return json({ emp_no: norm(e.emp_no ?? e.empNo ?? empNo), name: e.name, dept: e.dept ?? e.department, source: 'org-api' });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.from('employees').select('emp_no, name, dept, active').eq('emp_no', empNo).maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!data || !data.active) return json({ error: '사번을 찾을 수 없습니다' }, 404);
  return json({ emp_no: data.emp_no, name: data.name, dept: data.dept, source: 'mock' });
});
