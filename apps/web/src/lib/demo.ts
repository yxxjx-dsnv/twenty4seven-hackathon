import { supabase } from './supabase';

/* 데모 사원의 12월 기록이 비어 있으면 가상 영수증을 채운다 (사진 없음, 실제 데이터 아님) */
const ROWS = [
  { used_at: '2026-12-18', used_time: '19:42', merchant: '한우마을 강남점', biz_no: '1208147521', amount: 186000, supply: 169091, vat: 16909, exempt: 0, approval_no: '30012345', merchant_address: '서울특별시 강남구 테헤란로 152', city: '서울특별시', lat: 37.5009, lng: 127.0396, account: '(판)복리후생비', sub_account: '회식대', purpose: '설계팀 12월 회식', project_code: null, companions: [{ emp_no: '20240003', name: '박샘플', dept: '장비설계팀' }, { name: '협력사 담당자', company: '가상테크', external: true }] },
  { used_at: '2026-12-17', used_time: '08:31', merchant: '스타벅스 역삼역점', biz_no: '2018123454', amount: 23400, supply: 21273, vat: 2127, exempt: 0, approval_no: '29984410', merchant_address: '서울특별시 강남구 역삼동 823', city: '서울특별시', lat: 37.5006, lng: 127.0364, account: '(판)복리후생비', sub_account: '기타', purpose: '고객사 미팅 음료', project_code: null, companions: [] },
  { used_at: '2026-12-16', used_time: '12:05', merchant: 'GS25 선릉점', biz_no: '1048169538', amount: 9080, supply: 8255, vat: 825, exempt: 0, approval_no: '30101277', merchant_address: '서울특별시 강남구 선릉로 428', city: '서울특별시', lat: 37.5045, lng: 127.0489, account: '(판)소모품비', sub_account: '사무용품', purpose: '회의 준비물', project_code: null, companions: [] },
  { used_at: '2026-12-15', used_time: '15:20', merchant: '다이소 강남점', biz_no: '1138616724', amount: 15200, supply: 13818, vat: 1382, exempt: 0, approval_no: '30087731', merchant_address: '서울특별시 강남구 강남대로 382', city: '서울특별시', lat: 37.4972, lng: 127.0287, account: '(판)소모품비', sub_account: '사무용품', purpose: '사무용품', project_code: null, companions: [] },
  { used_at: '2026-11-25', used_time: '20:10', merchant: '해운대 암소갈비', biz_no: '6028123318', amount: 142000, supply: 129091, vat: 12909, exempt: 0, approval_no: '28877120', merchant_address: '부산광역시 해운대구 중동2로 10', city: '부산광역시', lat: 35.1631, lng: 129.1636, account: '(제)여비교통비', sub_account: '국내식비', purpose: '부산 출장 석식', project_code: null, companions: [] },
  { used_at: '2026-11-24', used_time: '09:12', merchant: '고삼호수휴게소', biz_no: null, amount: 8800, supply: 8000, vat: 800, exempt: 0, approval_no: '28812004', merchant_address: '경기도 안성시 고삼면', city: '안성시', lat: 37.0745, lng: 127.2869, account: '(제)여비교통비', sub_account: '국내식비', purpose: '부산 출장 이동', project_code: null, companions: [] },
];

export async function seedDemo() {
  const { count } = await supabase.from('mobile_receipts').select('id', { count: 'exact', head: true });
  if (count) return;
  const { data: me } = await supabase.from('profiles').select('emp_no, dept').single();
  if (!me) return;
  const now = new Date().toISOString();
  await supabase.from('mobile_receipts').insert(ROWS.map((r) => ({ ...r, emp_no: me.emp_no, dept: me.dept, ai_provider: 'demo', confirmed_at: now })));
}
