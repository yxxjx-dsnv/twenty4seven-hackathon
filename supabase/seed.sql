-- 개발용 시드. 직원은 전부 가상 인물이다 (실제 이름·사번을 넣지 않는다).
insert into public.employees (emp_no, name, dept) values
  ('20240001', '김가상', '재무회계팀'),
  ('20240002', '이예시', '장비설계팀'),
  ('20240003', '박샘플', '장비설계팀'),
  ('20240004', '최테스트', 'CS팀'),
  ('20240005', '정데모', 'P&C팀')
on conflict (emp_no) do nothing;

-- 계정과목·세목 매핑 (부가세대급금·미지급금은 세목 없이 의미만)
insert into public.accounts (account, sub_account, mgmt2_meaning, mgmt3_meaning) values
  ('부가세대급금', null, '공급가액(과세금액)', '결제일'),
  ('미지급금원화-법인카드', null, '대회 제외', null)
on conflict do nothing;

insert into public.accounts (account, sub_account, mgmt2_meaning)
select prefix || base, sub, '계정세목'
from unnest(array['(제)', '(판)', '(경)']) as prefix
cross join (values
  ('여비교통비', array['국내숙박비','국내식비','국내회식비','시외/고속버스비','SRT/KTX비','택시비','유류비','항공비','해외교통비','해외숙박비','해외식비','해외회식비','해외공과금','주차비','기타']),
  ('복리후생비', array['조식대','중식대','석식대','회식대','기타']),
  ('도서인쇄비', array['명함']),
  ('소모품비', array['청소용품','사무용품','기타']),
  ('지급수수료', array['서비스']),
  ('통신비', array['우편요금'])
) as a(base, subs)
cross join unnest(a.subs) as sub
on conflict do nothing;
