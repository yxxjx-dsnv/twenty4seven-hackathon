// GET /functions/v1/erp/<path> — 주최측 ERP API 중계. 키(ERP_API_KEY)와 주소(ERP_BASE_URL)는 Supabase Secrets에만 둔다.
// 로그인한 사용자만, 아래 4개 경로만 통과시킨다. 응답 본문은 기록하거나 저장하지 않는다(조직도에 실명 포함).
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const CACHED = new Set(['/org-chart', '/vehicles', '/expense-categories']); // 잘 안 바뀌는 목록은 5분 메모리 캐시
const cache = new Map<string, { at: number; body: string }>();
const TTL = 5 * 60_000;

/** 게이트웨이가 서명을 검증한 JWT에서 로그인 사용자인지만 본다 (anon 키는 거부) */
function loggedIn(req: Request): boolean {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  try {
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return p.role === 'authenticated' && !!p.sub;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return json({ error: 'GET만 지원합니다' }, 405);
  if (!loggedIn(req)) return json({ error: '로그인이 필요합니다' }, 401);

  const base = Deno.env.get('ERP_BASE_URL')?.replace(/\/$/, '');
  const key = Deno.env.get('ERP_API_KEY');
  if (!base || !key) return json({ error: 'ERP 연결 설정(ERP_BASE_URL, ERP_API_KEY)이 없습니다' }, 503);

  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/erp(?=\/|$)/, '') || '/';
  let target: string;
  if (CACHED.has(path)) {
    target = path;
  } else if (path === '/projects/search') {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length < 2 || q.length > 50) return json({ error: '검색어는 2자 이상 50자 이하로 입력해 주세요' }, 400);
    const limit = Math.min(10, Math.max(1, Number(url.searchParams.get('limit')) || 10));
    target = `${path}?${new URLSearchParams({ q, limit: String(limit) })}`;
  } else {
    return json({ error: '지원하지 않는 경로입니다 (org-chart, projects/search, vehicles, expense-categories)' }, 404);
  }

  const hit = cache.get(target);
  if (hit && Date.now() - hit.at < TTL) return json(hit.body);

  try {
    const res = await fetch(base + target, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(15_000) });
    const body = await res.text();
    if (!res.ok) {
      console.error(`ERP ${target.split('?')[0]} → ${res.status}`); // 본문은 남기지 않는다
      return json({ error: `ERP 응답 오류 (${res.status})` }, res.status === 422 ? 400 : 502);
    }
    if (CACHED.has(target)) cache.set(target, { at: Date.now(), body });
    return json(body);
  } catch (e) {
    console.error(`ERP ${target.split('?')[0]} 연결 실패: ${(e as Error).name}`);
    return json({ error: 'ERP에 연결할 수 없습니다. 잠시 뒤 다시 시도하거나 저장된 목록을 쓰세요' }, 502);
  }
});
