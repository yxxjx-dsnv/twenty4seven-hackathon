-- 앱 기능 2차: 시 단위 지역, 해외 영수증, AI 결과 확인, 일별·전월 대비 통계, 사용 지역, 비슷한 사진 중복, 구독 예측

alter table public.mobile_receipts
  add column used_time time,                                -- 승인 시각 (중복 판단: 같은 가맹점·금액·일시)
  add column city text,                                     -- 시 단위 (서울특별시, 창원시, 도쿄) — 지도·검색·관리자 사용 지역
  add column country text not null default 'KR',
  add column currency text not null default 'KRW',
  add column foreign_amount numeric(14, 2),                 -- 해외 영수증 외화 금액 (amount는 원화 카드 결제액)
  add column merchant_name_ko text,                         -- 해외 상호 한국어 표기
  add column items jsonb not null default '[]'::jsonb,      -- 해외 영수증 품목 [{name, nameKo, amount}]
  add column ai_provider text,                              -- 인식한 AI (local:..., claude:..., openai:...)
  add column ai_checks text[] not null default '{}',        -- AI 분석: 사업자번호 체크섬·합계·부가세 10% 검증 결과
  add column confirmed_at timestamptz,                      -- 사용자가 AI 인식 결과를 확인한 시각 (null = 확인 전)
  add column image_phash text;                              -- 사진 지각 해시 (dHash 64비트, 16진수 16자) — 비슷한 사진 중복
create index mobile_receipts_owner_city on public.mobile_receipts (owner_id, city);
alter table public.detected_receipts add column ai_provider text;

-- 중복 의심: 같은 사진(SHA-256), 거의 같은 사진(dHash 해밍 거리 ≤ 6), 같은 승인번호+금액, 같은 가맹점+금액+일시.
-- 본인이 볼 수 있는 행만 찾는다 (security invoker, RLS 적용). 새 행 저장 전에 부른다.
drop function public.find_duplicate_receipts(date, integer, text, text, text);
create function public.find_duplicate_receipts(
  p_used_at date, p_amount integer, p_merchant text,
  p_approval_no text default null, p_image_hash text default null,
  p_used_time time default null, p_image_phash text default null, p_exclude_id uuid default null
) returns table (id uuid, used_at date, used_time time, merchant text, amount integer, image_path text, reason text)
language sql stable set search_path = '' as $$
  with c as (
    select r.*,
      case
        when p_image_hash is not null and r.image_hash = p_image_hash then '같은 사진'
        when p_image_phash ~ '^[0-9a-f]{16}$' and r.image_phash ~ '^[0-9a-f]{16}$'
             and bit_count(('x' || r.image_phash)::bit(64) # ('x' || p_image_phash)::bit(64)) <= 6 then '거의 같은 사진'
        when nullif(p_approval_no, '') is not null and r.approval_no = p_approval_no and r.amount = p_amount then '같은 승인번호'
        when r.used_at = p_used_at and r.amount = p_amount
             and regexp_replace(lower(r.merchant), '\s|\(주\)|㈜', '', 'g') = regexp_replace(lower(p_merchant), '\s|\(주\)|㈜', '', 'g')
             and (p_used_time is null or r.used_time is null or abs(extract(epoch from r.used_time - p_used_time)) <= 120)
          then '같은 가맹점·금액·일시'
      end as why
    from public.mobile_receipts r
    where p_exclude_id is null or r.id <> p_exclude_id
  )
  select id, used_at, used_time, merchant, amount, image_path, why from c where why is not null;
$$;

-- 일별 사용액 (달력·일별 그래프)
create view public.daily_spending with (security_invoker = true) as
  select owner_id, used_at as day, count(*) as receipt_count, sum(amount) as total
  from public.mobile_receipts group by owner_id, used_at;

-- 월 합계와 전월 대비 (토스식 "지난달보다 3만 원 덜 썼어요")
create view public.monthly_totals with (security_invoker = true) as
  with m as (
    select owner_id, date_trunc('month', used_at)::date as month, count(*) as receipt_count, sum(amount) as total
    from public.mobile_receipts group by owner_id, date_trunc('month', used_at)
  )
  select m.*, p.total as prev_total, m.total - coalesce(p.total, 0) as diff
  from m left join m p on p.owner_id = m.owner_id and p.month = (m.month - interval '1 month')::date;

-- 관리자 · 사용 지역: 시 단위 사용액 (관리자는 전 직원, 직원은 본인)
create view public.spending_by_city with (security_invoker = true) as
  select owner_id, dept, coalesce(city, '지역 미상') as city, date_trunc('month', used_at)::date as month,
         count(*) as receipt_count, sum(amount) as total
  from public.mobile_receipts group by owner_id, dept, coalesce(city, '지역 미상'), date_trunc('month', used_at);

-- 구독 후보: 같은 가맹점, 금액이 중앙값 ±10%, 서로 다른 2개월 이상, 평균 간격 25~35일 (또는 1년). 다음 결제 예상일 포함.
drop view public.subscription_candidates;
create view public.subscription_candidates with (security_invoker = true) as
  with s as (
    select owner_id, regexp_replace(lower(merchant), '\s|\(주\)|㈜', '', 'g') as merchant_key,
           min(merchant) as merchant, percentile_cont(0.5) within group (order by amount) as median_amount,
           min(amount) as min_amount, max(amount) as max_amount, count(distinct date_trunc('month', used_at)) as months,
           min(used_at) as first_used, max(used_at) as last_used, count(*) as n
    from public.mobile_receipts
    group by owner_id, regexp_replace(lower(merchant), '\s|\(주\)|㈜', '', 'g')
  )
  select owner_id, merchant, round(median_amount)::int as amount, months, first_used, last_used,
         round((last_used - first_used)::numeric / greatest(n - 1, 1))::int as interval_days,
         case when (last_used - first_used)::numeric / greatest(n - 1, 1) > 300 then 'yearly' else 'monthly' end as cycle,
         (last_used + round((last_used - first_used)::numeric / greatest(n - 1, 1))::int) as next_expected
  from s
  where months >= 2 and min_amount >= median_amount * 0.9 and max_amount <= median_amount * 1.1
    and ((last_used - first_used)::numeric / greatest(n - 1, 1) between 25 and 35
         or (last_used - first_used)::numeric / greatest(n - 1, 1) between 350 and 380);
