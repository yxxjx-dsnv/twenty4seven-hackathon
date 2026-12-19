-- 주최측 ERP API 연결: 프로젝트는 ERP 번호(PJTNo)와 이름을 영수증에 그대로 저장한다. projects 테이블은 API가 안 될 때 쓰는 목록으로만 남긴다.
alter table public.mobile_receipts
  drop constraint if exists mobile_receipts_project_code_fkey,
  add column project_name text,
  add column vehicle text; -- 법인차량 번호판 (유류비·주차비·통행료)
