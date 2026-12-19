// 모바일 월말 내보내기: mobile_receipts 행 → 모바일앱입력목록 양식 26열 (ERP 입력용).
// 프런트가 SheetJS로 [EXPORT_HEADER, ...rows.map(exportRow)] 를 시트로 만들면 된다.

export const EXPORT_HEADER = [
  '승인일', '휴일여부', '요일', '승인번호', '승인취소 여부', '국내외구분', '가맹점명', '가맹점 사업자번호', '가맹점종류',
  '승인금액', '부가세', '부가세환급대상여부', '부가세여부', '면세여부', '불공제여부', '합계금액', '공급가액', '비용계정',
  '비용구분', '관리항목1', '관리항목값1', '관리항목2', '관리항목값2', '카드사용자', '카드사용부서', '코스트센터',
] as const;

/** mobile_receipts 테이블 행 (필요한 칼럼만). */
export interface MobileReceiptRow {
  used_at: string; // YYYY-MM-DD
  approval_no: string | null;
  country?: string | null;
  merchant: string;
  biz_no: string | null;
  amount: number;
  supply: number | null;
  vat: number | null;
  exempt: number | null;
  account: string | null;
  sub_account: string | null;
  dept: string;
  cost_center?: string | null;
  project_name?: string | null; // ERP 프로젝트명. (제) 계정은 양식의 코스트센터가 프로젝트명이다
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** 양식 한 행. 승인일은 엑셀 날짜 일련번호, 부가세가 없으면 부가세·공급가액 0. 카드번호는 넣지 않는다. */
export function exportRow(r: MobileReceiptRow, userName: string): (string | number)[] {
  const t = Date.parse(`${r.used_at}T00:00:00Z`);
  const dow = new Date(t).getUTCDay();
  const foreign = !!r.country && r.country !== 'KR';
  const vat = foreign ? 0 : (r.vat ?? 0);
  const hasVat = vat > 0;
  const account = r.account ?? '';
  // ponytail: 휴일은 주말만 본다. 공휴일 달력이 필요하면 여기서 목록을 더한다.
  // ponytail: 불공제는 접대비 계정만 본다. 회사 기준표가 오면 계정 목록으로 바꾼다.
  return [
    Math.round((t - EXCEL_EPOCH) / 86400000),
    dow === 0 || dow === 6 ? 'Y' : 'N',
    DAYS[dow],
    r.approval_no ?? '',
    'N',
    foreign ? '해외' : '국내',
    r.merchant,
    r.biz_no ?? '',
    '',
    r.amount,
    vat,
    hasVat ? 'Y' : 'N',
    hasVat ? 'Y' : 'N',
    (r.exempt ?? 0) > 0 ? 'Y' : 'N',
    hasVat && account.includes('접대') ? 'Y' : 'N',
    r.amount,
    hasVat ? (r.supply ?? r.amount - vat) : 0,
    account,
    account.startsWith('(제)') ? '제조' : account.startsWith('(판)') ? '판관' : '',
    '거래처',
    r.merchant,
    '계정세목',
    r.sub_account ?? '',
    userName,
    r.dept,
    r.cost_center ?? (account.startsWith('(제)') && r.project_name ? r.project_name : r.dept),
  ];
}
