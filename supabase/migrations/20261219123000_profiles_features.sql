-- 로그인(개인·관리자), 지도·위치, 구독료, 대시보드, 중복 감지
-- 역할: 회원가입 시 사번이 조직도(employees)에서 재무회계팀이면 admin, 아니면 employee.
-- ponytail: 사번 소유 확인은 조직도 API 연동 때 붙인다 (지금은 가입자가 입력한 사번을 믿는다).

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  emp_no text unique,
  name text,
  dept text,
  role text not null default 'employee' check (role in ('employee', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
-- 역할은 본인이 바꿀 수 없다: 수정 가능한 칼럼만 열어 둔다.
revoke update on public.profiles from authenticated, anon;
grant update (name, dept) on public.profiles to authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

create policy "본인·관리자 조회" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy "본인 수정" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  emp text := nullif(regexp_replace(trim(coalesce(m->>'emp_no', '')), '\.0+$', ''), '');
  e public.employees;
begin
  select * into e from public.employees where emp_no = emp and active;
  insert into public.profiles (id, emp_no, name, dept, role)
  values (new.id, emp, coalesce(e.name, m->>'name'), coalesce(e.dept, m->>'dept'),
          case when e.dept = '재무회계팀' then 'admin' else 'employee' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 관리자는 전체 조회, 쓰기는 본인 행만
do $$
declare t text;
begin
  foreach t in array array['mobile_receipts', 'verification_runs', 'run_files', 'erp_rows', 'detected_receipts', 'findings'] loop
    execute format('drop policy "본인 행만" on public.%I', t);
    execute format('create policy "본인·관리자 조회" on public.%I for select to authenticated using (owner_id = (select auth.uid()) or public.is_admin())', t);
    execute format('create policy "본인 추가" on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "본인 수정" on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "본인 삭제" on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t);
  end loop;
end $$;

-- 모바일 기록: 지도·위치 검색·중복 감지·코스트센터
alter table public.mobile_receipts
  add column merchant_address text,     -- 영수증에서 읽은 주소
  add column place_name text,           -- 지도에 보일 장소명
  add column lat double precision,      -- 사진 EXIF GPS 또는 기기 위치
  add column lng double precision,
  add column image_hash text,           -- 같은 사진 재등록 감지 (SHA-256)
  add column cost_center text;
create index mobile_receipts_owner_approval on public.mobile_receipts (owner_id, approval_no);

-- 중복 의심: 같은 사진, 같은 승인번호, 또는 같은 날짜·금액·가맹점. RLS가 그대로 적용된다(security invoker).
create function public.find_duplicate_receipts(
  p_used_at date, p_amount integer, p_merchant text, p_approval_no text default null, p_image_hash text default null
) returns setof public.mobile_receipts
language sql stable set search_path = '' as $$
  select * from public.mobile_receipts r
  where (p_image_hash is not null and r.image_hash = p_image_hash)
     or (nullif(p_approval_no, '') is not null and r.approval_no = p_approval_no and r.amount = p_amount)
     or (r.used_at = p_used_at and r.amount = p_amount
         and regexp_replace(lower(r.merchant), '\s|\(주\)|㈜', '', 'g') = regexp_replace(lower(p_merchant), '\s|\(주\)|㈜', '', 'g'));
$$;

-- 대시보드: 월·계정별 사용액 (관리자는 전 직원, 직원은 본인)
create view public.monthly_spending with (security_invoker = true) as
  select owner_id, emp_no, dept, date_trunc('month', used_at)::date as month,
         coalesce(account, '미분류') as account, count(*) as receipt_count, sum(amount) as total,
         sum(coalesce(vat, 0)) as vat_total
  from public.mobile_receipts
  group by owner_id, emp_no, dept, date_trunc('month', used_at), coalesce(account, '미분류');

-- 구독료
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,                   -- 예: 노션, 어도비
  merchant text,
  amount integer not null check (amount >= 0),
  cycle text not null default 'monthly' check (cycle in ('monthly', 'yearly')),
  next_billing date,
  account text,
  sub_account text,
  active boolean not null default true,
  memo text,
  created_at timestamptz not null default now()
);
create index subscriptions_owner on public.subscriptions (owner_id);
alter table public.subscriptions enable row level security;
create policy "본인·관리자 조회" on public.subscriptions for select to authenticated using (owner_id = (select auth.uid()) or public.is_admin());
create policy "본인 추가" on public.subscriptions for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "본인 수정" on public.subscriptions for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "본인 삭제" on public.subscriptions for delete to authenticated using (owner_id = (select auth.uid()));

-- 구독 후보: 같은 가맹점·같은 금액이 서로 다른 2개월 이상 반복
create view public.subscription_candidates with (security_invoker = true) as
  select owner_id, merchant, amount, count(distinct date_trunc('month', used_at)) as months,
         max(used_at) as last_used, min(used_at) as first_used
  from public.mobile_receipts
  group by owner_id, merchant, amount
  having count(distinct date_trunc('month', used_at)) >= 2;
