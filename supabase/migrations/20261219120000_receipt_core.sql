-- 영수증 관리 AI: 기본 스키마
-- 접근 원칙: 프런트는 supabase.auth.signInAnonymously()로 익명 로그인 → 모든 데이터는 owner_id = auth.uid() 행만 보인다.
-- 카드번호·카드 소유자 칼럼은 의도적으로 없다.

-- ---------- 참조 데이터 ----------
create table public.employees (           -- 조직도 API 명세 전 임시 목업 (org 함수가 읽는다)
  emp_no text primary key,                -- 사번은 항상 문자열로 저장 (숫자/문자 혼재 대응)
  name text not null,
  dept text not null,
  active boolean not null default true
);

create table public.accounts (            -- 계정과목·세목 매핑
  id bigint generated always as identity primary key,
  account text not null,                  -- 계정과목
  sub_account text,                       -- 계정세목 (관리항목값2 값)
  mgmt2_meaning text,                     -- 관리항목값2 의미
  mgmt3_meaning text,                     -- 관리항목값3 의미
  unique (account, sub_account)
);

-- ---------- 직원용 모바일 ----------
create table public.mobile_receipts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emp_no text not null,
  dept text not null,
  used_at date not null,                  -- 사용일자(승인일)
  merchant text not null,                 -- 사용처(가맹점명)
  biz_no text,                            -- 가맹점 사업자번호 (숫자 10자리)
  amount integer not null check (amount >= 0),   -- 합계금액
  supply integer,                         -- 과세 공급가액
  vat integer,                            -- 부가세
  exempt integer,                         -- 면세금액
  approval_no text,                       -- 승인번호 (카드번호 아님)
  account text,                           -- 비용계정
  sub_account text,                       -- 세목 (관리항목값2)
  purpose text,                           -- 사용 용도
  image_path text,                        -- storage: receipts/{owner_id}/mobile/...
  ocr jsonb,                              -- 인식 원본 결과
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mobile_receipts_owner_month on public.mobile_receipts (owner_id, used_at);

-- ---------- 재무회계팀 검증 ----------
create table public.verification_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stage text not null check (stage in ('기본', '일반', '심화')),   -- 기본 PPTX / 일반 PDF / 심화 XLSX
  status text not null default 'uploaded' check (status in ('uploaded', 'recognizing', 'done', 'failed')),
  counts jsonb,                           -- {"일치":n,"불일치":n,"확인 필요":n}
  model text,                             -- 인식에 쓴 AI (claude:..., local:...)
  created_at timestamptz not null default now()
);

create table public.run_files (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.verification_runs (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('erp', 'receipt', 'page')),  -- page = 원본에서 만든 쪽 이미지
  file_name text not null,
  storage_path text not null,
  page integer,
  image_index integer,
  width integer,
  height integer
);
create index run_files_run on public.run_files (run_id);

create table public.erp_rows (
  run_id uuid not null references public.verification_runs (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  row_no text not null,                   -- 전표행번호
  voucher_no text not null,
  sheet_row integer not null,
  kind text not null check (kind in ('expense', 'vat', 'total', 'other')),
  account text not null,
  mgmt2 text,
  debit integer not null,
  credit integer not null,
  summary text,
  merchant text,
  biz_no text,
  pay_date date,
  accounting_date date,
  writer_emp_no text,
  writer_dept text,
  primary key (run_id, row_no)
);

create table public.detected_receipts (
  run_id uuid not null references public.verification_runs (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,                       -- 이미지키#순번
  voucher_no text,
  location jsonb not null,                -- {fileName,fileType,page,imageIndex,imageKey,bbox}
  pay_date date,
  merchant_name text,
  total integer,
  fields jsonb not null,                  -- ReceiptFields 전체 + checks
  primary key (run_id, id)
);

create table public.findings (            -- 판정 결과 (영수증↔결제 매칭 포함)
  run_id uuid not null references public.verification_runs (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('receipt', 'missing_receipt', 'duplicate', 'voucher_total', 'unscoped')),
  verdict text not null check (verdict in ('일치', '불일치', '확인 필요')),
  voucher_no text,
  receipt_id text,
  payment_id text,                        -- 비용행 전표행번호
  row_nos text[] not null default '{}',
  compares jsonb not null default '[]',
  corrections jsonb not null default '[]',
  candidates text[] not null default '{}',
  location jsonb,
  reason text not null,
  primary key (run_id, id)
);
create index findings_run_verdict on public.findings (run_id, verdict);

-- 매칭은 findings에 함께 담긴다. 조회 편의용 뷰.
create view public.matches with (security_invoker = true) as
  select run_id, receipt_id, payment_id, verdict from public.findings
  where receipt_id is not null and payment_id is not null;

-- ---------- RLS ----------
alter table public.employees enable row level security;
alter table public.accounts enable row level security;
alter table public.mobile_receipts enable row level security;
alter table public.verification_runs enable row level security;
alter table public.run_files enable row level security;
alter table public.erp_rows enable row level security;
alter table public.detected_receipts enable row level security;
alter table public.findings enable row level security;

create policy "참조 읽기" on public.accounts for select to authenticated using (true);
-- employees는 org 함수(service role)만 읽는다: 직원 목록 통째 조회 방지.

do $$
declare t text;
begin
  foreach t in array array['mobile_receipts', 'verification_runs', 'run_files', 'erp_rows', 'detected_receipts', 'findings'] loop
    execute format('create policy "본인 행만" on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create index if not exists %I on public.%I (owner_id)', t || '_owner', t);
  end loop;
end $$;

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger mobile_receipts_touch before update on public.mobile_receipts for each row execute function public.touch_updated_at();

-- ---------- Storage: 비공개 버킷, 경로 첫 폴더 = 본인 uid ----------
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict (id) do nothing;
create policy "본인 폴더 읽기" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "본인 폴더 쓰기" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "본인 폴더 수정" on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "본인 폴더 삭제" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
