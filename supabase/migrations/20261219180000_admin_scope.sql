-- 관리자별로 볼 사원 범위. 범위가 없는 관리자는 전체를 본다.
create table if not exists public.admin_scope (
  admin_id uuid not null references public.profiles(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  primary key (admin_id, member_id)
);
alter table public.admin_scope enable row level security;

create or replace function public.admin_sees(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and (
    not exists (select 1 from public.admin_scope where admin_id = auth.uid())
    or exists (select 1 from public.admin_scope where admin_id = auth.uid() and member_id = owner));
$$;

drop policy if exists "본인·관리자 조회" on public.mobile_receipts;
create policy "본인·관리자 조회" on public.mobile_receipts for select
  using (owner_id = (select auth.uid()) or public.admin_sees(owner_id));

-- 다른 사람 폴더에 있던 사진을 넘겨받은 영수증도 주인이 볼 수 있게
drop policy if exists "본인 영수증 사진 읽기" on storage.objects;
create policy "본인 영수증 사진 읽기" on storage.objects for select
  using (bucket_id = 'receipts' and exists (select 1 from public.mobile_receipts r where r.image_path = name and r.owner_id = (select auth.uid())));
