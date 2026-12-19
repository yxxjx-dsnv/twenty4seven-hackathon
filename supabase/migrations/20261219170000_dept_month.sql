-- 월말 부서별 취합: 같은 부서 사원의 한 달 사용 내역을 이름과 함께 돌려준다.
-- 사원끼리 영수증 표를 직접 읽게 하지 않으려고 RLS는 그대로 두고 이 함수만 연다.
create or replace function public.dept_receipts(p_from date, p_to date)
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(m) || jsonb_build_object('owner_name', p.name)
  from public.mobile_receipts m
  join public.profiles p on p.id = m.owner_id
  where m.dept = (select dept from public.profiles where id = auth.uid())
    and m.used_at between p_from and p_to
  order by m.used_at, m.used_time;
$$;
revoke all on function public.dept_receipts(date, date) from public, anon;
grant execute on function public.dept_receipts(date, date) to authenticated;
