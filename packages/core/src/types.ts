// 공용 타입. 카드번호·카드 소유자 필드는 의도적으로 없다 (과제 안내 8. 데이터 보호).

export type RowKind = 'expense' | 'vat' | 'total' | 'other';

/** ERP 전표 한 행 (수정 전 원본 시트). */
export interface ErpRow {
  rowNo: string; // D 전표행번호 (예: 20261127-0015-008)
  voucherNo: string; // B 전표번호
  sheetRow: number; // 엑셀 행 번호 (P116의 116)
  kind: RowKind;
  account: string; // O 계정과목
  /** P 관리항목값2: 비용행이면 세목(문자), 부가세행이면 과세 공급가액(숫자). */
  mgmt2: string | number | null;
  debit: number; // Q 차변금액
  credit: number; // R 대변금액
  summary: string; // V 적요
  merchant: string; // W 거래처
  bizNo: string | null; // X 거래처사업자번호 (숫자 10자리)
  payDate: string | null; // AA 관리항목값3 (부가세행 결제일) YYYY-MM-DD
  accountingDate: string | null; // A 회계일
  writerEmpNo: string | null; // F 기표자사번 (문자열로 정규화)
  writerDept: string | null; // G 기표부서
}

/** 비용행 + (있으면) 짝이 되는 부가세행 = 결제 1건. 미지급금 합계행은 결제가 아니다. */
export interface Payment {
  id: string; // 비용행 전표행번호
  voucherNo: string;
  expense: ErpRow;
  vatRow: ErpRow | null;
  date: string | null; // 부가세행 결제일, 없으면 적요 앞 날짜
  merchant: string;
  bizNo: string | null;
  total: number; // 비용 Q + 부가세 Q
  supply: number | null; // 부가세행 P
  vat: number | null; // 부가세행 Q
}

export interface Voucher {
  voucherNo: string;
  rows: ErpRow[];
  payments: Payment[];
  totalRow: ErpRow | null;
  writerEmpNo: string | null;
  writerDept: string | null;
}

export type Stage = '기본' | '일반' | '심화';

/** 원본 파일 안의 영수증 위치. bbox는 해당 이미지 픽셀 좌표 [x, y, w, h]. */
export interface ReceiptLocation {
  fileName: string;
  fileType: 'pdf' | 'pptx' | 'xlsx' | 'image';
  page: number; // PDF 쪽 / PPTX 슬라이드 / XLSX 시트 번호 (1부터)
  imageIndex: number; // 쪽 안 이미지 순서 (1부터)
  imageKey: string; // 쪽 이미지 식별자 (저장소 경로 등)
  imageWidth?: number;
  imageHeight?: number;
  bbox?: [number, number, number, number] | null;
}

export type ValueStatus = 'printed' | 'not_shown' | 'unreadable';

/** 영수증 1장에서 읽은 값. 읽지 못한 값은 null + 사유. */
export interface ReceiptFields {
  payDate: string | null; // YYYY-MM-DD
  payTime: string | null; // HH:MM
  merchantName: string | null;
  merchantNameKo: string | null; // 해외 영수증 상호의 한국어 표기
  merchantAddress: string | null; // 지도·위치 검색용
  city: string | null; // 시 단위 지역 (서울특별시, 창원시, 도쿄) — 관리자 사용 지역
  country: string; // KR, JP, US ...
  currency: string; // KRW, JPY, USD ...
  bizNo: string | null;
  bizNoPrinted: boolean; // 사업자등록번호가 인쇄돼 있음 (없으면 매입세액 공제 불가)
  splitPayments: Array<{ amount: number; taxableSupply: number | null; vat: number | null }>; // 분할결제: 결제수단별 금액 (아니면 빈 배열)
  total: number | null; // 결제금액(합계, 원화). 해외 영수증에 원화가 없으면 null
  foreignTotal: number | null; // 외화 합계 (해외 영수증)
  taxableSupply: number | null; // 과세 공급가액(과세물품가액)
  vat: number | null; // 부가세
  vatStatus: ValueStatus; // printed=인쇄됨(0 포함), not_shown=영수증에 부가세 구분 없음, unreadable=판독 불가
  exempt: number | null; // 면세물품가액
  other: number | null; // 봉투 등 과세·면세·부가세 어디에도 속하지 않는 금액
  otherNote: string | null; // 예: "봉투 100원"
  approvalNo: string | null; // 승인번호 (중복 판단용, 카드번호 아님)
  receiptType: string | null; // 카드영수증, 현금영수증, 간이영수증, 택시, 통행료 등
  cancelled: boolean; // 승인취소 영수증
  items: Array<{ name: string; nameKo: string | null; amount: number | null }>; // 해외 영수증 품목(원문·번역)
  readNotes: string[]; // 판독 불가·흐림 등 사유
}

export interface Receipt extends ReceiptFields {
  id: string;
  voucherNo: string | null; // 파일명 [전표번호]
  location: ReceiptLocation;
  checks: string[]; // 결정적 검증(체크섬·합계) 실패 내역
}

export type Verdict = '일치' | '불일치' | '확인 필요';
export type FieldName = '결제일' | '거래처' | '결제금액' | '과세 공급가액' | '부가세';
export type FieldResult = '일치' | '불일치' | '확인 필요' | '해당 없음';

export interface FieldCompare {
  field: FieldName;
  erp: string | number | null;
  receipt: string | number | null;
  result: FieldResult;
  diff?: number; // 전표 - 영수증 (금액 항목)
  note?: string;
}

export type ErpColumn = 'P' | 'Q' | 'R';
export const COLUMN_NAME: Record<ErpColumn, string> = { P: '관리항목값2', Q: '차변금액', R: '대변금액' };

export interface Correction {
  rowNo: string;
  column: ErpColumn;
  columnName: string;
  cell: string; // 예: P116
  current: number | null;
  recommended: number;
  reason: string;
}

export type FindingKind = 'receipt' | 'missing_receipt' | 'duplicate' | 'voucher_total' | 'unscoped';

export interface Finding {
  id: string;
  kind: FindingKind;
  verdict: Verdict;
  voucherNo: string | null;
  receiptId: string | null;
  paymentId: string | null;
  rowNos: string[];
  compares: FieldCompare[];
  reason: string;
  corrections: Correction[];
  candidates: string[]; // 후보 결제(비용행 전표행번호)
  location: ReceiptLocation | null;
}

export interface VerifyResult {
  findings: Finding[];
  counts: Record<Verdict, number>;
  corrections: Correction[];
}
