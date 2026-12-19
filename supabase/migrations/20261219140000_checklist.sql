-- 공식 체크리스트(세션 1) 필수 기능 중 빠진 것: 동반 인원, 프로젝트, 비용처리 금액, 관리자 검증 확인.

-- ---------- 프로젝트 (주최측 API 제공 전 목업) ----------
create table public.projects (
  code text primary key,
  name text not null,
  active boolean not null default true
);
alter table public.projects enable row level security;
create policy "참조 읽기" on public.projects for select to authenticated using (true);
insert into public.projects (code, name) values
  ('P-2026-001', '스마트팩토리 MES 고도화'),
  ('P-2026-002', '설비 예지보전 PoC'),
  ('P-2026-003', '사내 ERP 연동'),
  ('P-2026-004', '고객사 현장 지원'),
  ('COMMON', '공통(프로젝트 없음)')
on conflict do nothing;

-- ---------- 영수증 항목 ----------
alter table public.mobile_receipts
  add column other integer,                               -- 봉투·봉사료 등 과세·면세·부가세 어디에도 없는 금액
  add column expense_amount integer generated always as (amount - coalesce(vat, 0)) stored,  -- 비용처리 금액 = 총 결제금액 - 부가세
  add column project_code text references public.projects (code),
  -- 동반 인원: [{"emp_no":"20240003","name":"박샘플","dept":"..."} | {"name":"외부 손님","company":"A사","external":true}]
  add column companions jsonb not null default '[]' check (jsonb_typeof(companions) = 'array'),
  add column companion_count integer generated always as (jsonb_array_length(companions)) stored,
  add column review_status text not null default '대기' check (review_status in ('대기', '확인', '반려')),
  add column reviewed_by uuid references auth.users (id),
  add column reviewed_at timestamptz,
  add column review_note text;

-- ---------- 전표 검증 결과 확인 (관리자) ----------
alter table public.findings
  add column review_status text not null default '대기' check (review_status in ('대기', '확인', '반려')),
  add column reviewed_by uuid references auth.users (id),
  add column reviewed_at timestamptz,
  add column review_note text;

-- ---------- 사원 검색 (동반 인원 선택용, 조직도 API 제공 전 employees 목업) ----------
create function public.search_employees(q text)
returns table (emp_no text, name text, dept text)
language sql stable security definer set search_path = '' as $$
  select e.emp_no, e.name, e.dept from public.employees e
  where e.active and auth.uid() is not null and length(trim(q)) > 0
    and (e.name ilike '%' || trim(q) || '%' or e.emp_no like trim(q) || '%' or e.dept ilike '%' || trim(q) || '%')
  order by e.name limit 20
$$;
revoke all on function public.search_employees(text) from public, anon;
grant execute on function public.search_employees(text) to authenticated;

-- ---------- 관리자 확인: 다른 직원 영수증은 직접 수정할 수 없으니 확인 상태만 바꾸는 함수 ----------
create function public.review_receipt(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 확인할 수 있습니다'; end if;
  if p_status not in ('대기', '확인', '반려') then raise exception '상태는 대기·확인·반려'; end if;
  update public.mobile_receipts
     set review_status = p_status, review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id;
  if not found then raise exception '영수증이 없습니다'; end if;
end $$;
revoke all on function public.review_receipt(uuid, text, text) from public, anon;
grant execute on function public.review_receipt(uuid, text, text) to authenticated;

create index mobile_receipts_review on public.mobile_receipts (review_status, used_at);
