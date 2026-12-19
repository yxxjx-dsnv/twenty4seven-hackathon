// 영수증 인식: Claude 비전 요청 본문 + 엄격 JSON 스키마 + 결정적 검증 + 1회 재질의.
// SDK에 의존하지 않는다. 호출 함수(create)를 주입받아 Node(eval)와 Deno(edge function)가 같이 쓴다.
import type { Box, Caller, Reply } from './ai.ts';
import type { ReceiptFields, ValueStatus } from './types.ts';
import { isValidBizNo, normalizeBizNo, toIsoDate } from './util.ts';

export const RECEIPT_MODEL = 'claude-opus-5-5';

const int = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const str = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const num = { anyOf: [{ type: 'number' }, { type: 'null' }] };
// 구조화 출력은 null 허용(anyOf) 칸이 16개까지다. 글자 칸은 null 대신 빈 문자열("")로 받고 normalizeRaw에서 null로 바꾼다.
const text = { type: 'string' };

export const RECEIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['receipts'],
  properties: {
    receipts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'bbox', 'payDate', 'payTime', 'merchantName', 'merchantNameKo', 'merchantAddress', 'city', 'country', 'currency', 'bizNo', 'bizNoPrinted',
          'total', 'foreignTotal', 'taxableSupply', 'vat', 'vatStatus', 'exempt', 'other', 'otherNote', 'approvalNo', 'receiptType', 'splitPayments',
          'cancelled', 'items', 'readNotes',
        ],
        properties: {
          bbox: {
            type: 'object',
            additionalProperties: false,
            required: ['x', 'y', 'w', 'h'],
            properties: { x: { type: 'integer' }, y: { type: 'integer' }, w: { type: 'integer' }, h: { type: 'integer' } },
          },
          payDate: str,
          payTime: text,
          merchantName: str,
          merchantNameKo: text,
          merchantAddress: text,
          city: text,
          country: { type: 'string' },
          currency: { type: 'string' },
          bizNo: str,
          bizNoPrinted: { type: 'boolean' },
          total: int,
          foreignTotal: num,
          taxableSupply: int,
          vat: int,
          vatStatus: { type: 'string', enum: ['printed', 'not_shown', 'unreadable'] },
          exempt: int,
          other: int,
          otherNote: text,
          approvalNo: text,
          receiptType: text,
          cancelled: { type: 'boolean' },
          splitPayments: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['amount', 'taxableSupply', 'vat'],
              properties: { amount: { type: 'integer' }, taxableSupply: int, vat: int },
            },
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'nameKo', 'amount'],
              properties: { name: text, nameKo: text, amount: num },
            },
          },
          readNotes: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const;

export const SYSTEM_PROMPT = `당신은 한국 법인카드 영수증 판독기입니다. 이미지(문서 한 쪽 또는 사진 한 장)에 있는 모든 영수증을 찾아 각각의 값을 읽습니다.

규칙
- 한 이미지에 영수증이 여러 장 있을 수 있습니다. 영수증마다 항목 하나를 만듭니다. 같은 영수증을 두 번 찍은 사진도 각각 따로 적습니다.
- receipts 배열은 이미지 가운데에 가장 가까운 영수증부터 적고, 이미지 가장자리에 잘린 영수증은 맨 뒤에 둡니다.
- 영수증이 아닌 것(손글씨 메모, 제목, 표지, 안내문)은 영수증으로 세지 않습니다. 영수증이 없으면 빈 배열을 돌려줍니다.
- bbox: 영수증이 차지하는 영역을 이 이미지의 픽셀 좌표 (x, y, w, h)로 줍니다. 원점은 왼쪽 위입니다.
- 카드번호, 카드 소유자, 손글씨로 적힌 사람 이름은 절대 적지 않습니다.
- 금액은 원 단위 정수입니다. 쉼표와 '원'은 빼고 적습니다.
- 글자 칸(payTime, merchantNameKo, merchantAddress, city, otherNote, approvalNo, receiptType, items.nameKo)은 값이 없으면 빈 문자열 ""로 둡니다.
- 문장에 가운뎃점(·)을 쓰지 말고 "와", "및", 쉼표로 풀어 씁니다(readNotes, otherNote 등).
- 읽을 수 없는 값은 추측하지 말고 null(글자 칸은 "")로 두고, readNotes에 이유를 한국어로 적습니다(예: "부가세 부분 흐림"). 읽지 못한 값을 0으로 채우지 않습니다.
- payDate: 거래일(승인일) YYYY-MM-DD. payTime: HH:MM (없으면 "").
- merchantName: 가맹점(상호)명. 지점명이 있으면 포함합니다(예: "세븐일레븐 마산해안로점").
- merchantAddress: 영수증에 인쇄된 가맹점 주소(없으면 "").
- city: 주소의 시 단위 지역. 특별시, 광역시, 특별자치시는 그대로(예: "서울특별시", "부산광역시"), 도 아래는 시나 군(예: "창원시", "수원시", "양평군"). 해외는 도시 이름을 한국어로(예: "도쿄"). 주소가 없으면 상호나 전화번호로 확실할 때만 적고 아니면 "".
- country: 나라 코드 2자리(한국 "KR", 일본 "JP", 미국 "US" 등). currency: 결제 통화 코드(원화 "KRW", 엔 "JPY", 달러 "USD" 등).
- bizNo: 가맹점 사업자등록번호 10자리 숫자만 (하이픈 제외). 가맹점번호, 단말번호, 승인번호, 전화번호와 혼동하지 않습니다.
- bizNoPrinted: 영수증에 가맹점(공급자) 사업자등록번호가 인쇄돼 있으면 true(흐려서 읽지 못해도 true). 카드사 앱 승인내역 화면처럼 사업자등록번호 자체가 없으면 false.
- total: 실제 결제된 합계 금액(결제금액, 합계, 승인금액)을 원화 정수로. 해외 영수증에 원화 금액이 인쇄돼 있지 않으면 null.
- foreignTotal: 해외(외화) 영수증의 합계를 그 통화 금액 그대로(소수 허용, 예: 12.5). 원화 영수증이면 null.
- taxableSupply: 과세 공급가액. 영수증에 "과세물품가액", "공급가액", "부가세물품가액", "과세금액"으로 인쇄된 값을 그대로 적습니다. 인쇄돼 있지 않으면 null입니다(계산해서 채우지 않습니다).
- vat: 부가세(부가가치세). vatStatus는 다음 중 하나입니다.
  - printed: 부가세 금액이 인쇄돼 있음(0원 인쇄 포함). vat에 그 값을 적습니다.
  - not_shown: 영수증에 부가세 구분 자체가 없음(간이과세자, 면세 전용 영수증, 택시나 통행료 등 합계만 있는 영수증). vat는 null.
  - unreadable: 부가세 칸은 있으나 읽을 수 없음. vat는 null.
- exempt: "면세물품가액", "면세금액"이 인쇄돼 있으면 그 값, 없으면 null.
- splitPayments: 한 영수증을 여러 결제수단(카드 2장, 카드+현금이나 포인트 등)으로 나눠 낸 분할결제면 결제수단별 금액을 적습니다(결제수단별 과세 공급가액과 부가세가 인쇄돼 있으면 함께, 없으면 null). 이때도 total은 영수증 전체 합계입니다. 분할결제가 아니면 빈 배열.
- other: 과세 공급가액, 부가세, 면세 어디에도 들어가지 않고 합계에 더해진 금액(예: "봉투금액 100", 봉사료). 없으면 null. otherNote에 무엇인지 짧게 적습니다(예: "봉투 100원").
- approvalNo: 카드 승인번호(있으면). receiptType: 카드영수증, 현금영수증, 간이영수증, 택시, 통행료, 주차, 전자영수증 등 짧게.
- cancelled: 승인취소나 반품 영수증이면 true.
- 해외 영수증(currency가 KRW가 아님): 국내 부가세 공제 대상이 아니므로 vatStatus는 "not_shown", vat와 taxableSupply는 null로 둡니다(현지 세금은 readNotes에 적음). merchantNameKo에 상호의 한국어 표기(번역 또는 소리 나는 대로)를, items에 품목마다 원문 name, 한국어 번역 nameKo, 금액 amount(그 통화 금액)를 적습니다.
- 국내 영수증은 merchantNameKo는 "", items는 빈 배열로 둡니다.
- 합계가 맞는지 스스로 확인합니다: taxableSupply + vat + exempt + other = total (인쇄된 값 기준). 맞지 않으면 다시 읽고, 영수증 자체가 그렇게 인쇄돼 있으면 인쇄된 값을 유지하고 readNotes에 적습니다.`;

export interface ImageInput {
  mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  base64: string;
  width?: number;
  height?: number;
}

/** Messages API 요청 본문 (beta.messages.create 에 그대로 넘긴다). */
export function buildRequest(img: ImageInput, feedback?: string) {
  const size = img.width && img.height ? `이미지 크기: ${img.width}x${img.height} 픽셀.` : '';
  const content: unknown[] = [
    { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } },
    { type: 'text', text: `${size} 이 이미지의 영수증을 모두 찾아 읽어 주세요.` },
  ];
  const messages: unknown[] = [{ role: 'user', content }];
  if (feedback) {
    messages.push({ role: 'user', content: [{ type: 'text', text: feedback }] });
  }
  return {
    model: RECEIPT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: RECEIPT_SCHEMA } },
    messages,
  };
}

export interface RawReceipt extends Omit<ReceiptFields, 'vatStatus'> {
  vatStatus: string;
  bbox: { x: number; y: number; w: number; h: number };
}

/** 결정적 검증. 반환값이 비어 있으면 통과. */
export function checkReceipt(r: ReceiptFields): string[] {
  const out: string[] = [];
  if (r.bizNo && !isValidBizNo(r.bizNo)) out.push(`사업자번호 ${r.bizNo} 검증번호 불일치`);
  if (r.total == null && r.foreignTotal == null) out.push('결제금액 판독 불가');
  if (r.total != null && r.vatStatus === 'printed' && r.vat != null && r.taxableSupply != null) {
    const sum = r.taxableSupply + r.vat + (r.exempt ?? 0) + (r.other ?? 0);
    if (sum !== r.total) out.push(`공급가액+부가세+면세+기타 = ${sum} ≠ 합계 ${r.total}`);
  }
  if (r.vatStatus === 'printed' && r.vat != null && r.taxableSupply != null && r.taxableSupply > 0) {
    const expect = r.taxableSupply * 0.1;
    if (Math.abs(r.vat - expect) > Math.max(2, expect * 0.02)) out.push(`부가세 ${r.vat}가 공급가액의 10%(${Math.round(expect)})와 다름`);
  }
  return out;
}

/** 화면에 나가는 AI 문장에서 가운뎃점을 뺀다 ("A·B" → "A 및 B"). */
const noDot = <T extends string | null>(s: T): T => (s?.replace(/\s*·\s*/g, ' 및 ') ?? s) as T;

export function normalizeRaw(raw: RawReceipt): ReceiptFields & { bbox: Box } {
  const currency = (raw.currency || 'KRW').toUpperCase();
  const foreign = currency !== 'KRW';
  // 해외 영수증은 국내 부가세 공제 대상이 아니다: 전액 비용, 부가세 0.
  const status = (foreign ? 'not_shown' : ['printed', 'not_shown', 'unreadable'].includes(raw.vatStatus) ? raw.vatStatus : 'unreadable') as ValueStatus;
  return {
    payDate: toIsoDate(raw.payDate),
    payTime: raw.payTime || null,
    merchantName: raw.merchantName,
    merchantNameKo: (foreign && raw.merchantNameKo) || null,
    merchantAddress: raw.merchantAddress || null,
    city: raw.city || null,
    country: (raw.country || 'KR').toUpperCase(),
    currency,
    bizNo: normalizeBizNo(raw.bizNo),
    bizNoPrinted: raw.bizNoPrinted ?? !!raw.bizNo,
    total: raw.total,
    foreignTotal: foreign ? (raw.foreignTotal ?? null) : null,
    taxableSupply: foreign ? null : raw.taxableSupply,
    vat: status === 'printed' ? raw.vat : null,
    vatStatus: status,
    exempt: raw.exempt,
    other: raw.other,
    otherNote: noDot(raw.otherNote) || null,
    approvalNo: raw.approvalNo?.replace(/\D/g, '') || null,
    receiptType: raw.receiptType || null,
    cancelled: raw.cancelled,
    splitPayments: raw.splitPayments ?? [],
    items: foreign ? (raw.items ?? []).map((i) => ({ ...i, nameKo: i.nameKo || null })) : [],
    readNotes: (raw.readNotes ?? []).map(noDot),
    bbox: [raw.bbox.x, raw.bbox.y, raw.bbox.w, raw.bbox.h],
  };
}

export interface ExtractedReceipt extends ReceiptFields {
  bbox: Box;
  checks: string[];
  provider: string; // 이 결과를 만든 AI
}

/** 모델 응답 텍스트에서 JSON 객체를 꺼낸다 (코드펜스·앞뒤 설명 허용). */
export function parseJsonText(text: string): unknown {
  const s = text.replace(/```(?:json)?/g, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error(`JSON 응답이 아닙니다: ${text.slice(0, 120)}`);
  return JSON.parse(s.slice(start, end + 1));
}

function parseReceipts(reply: Reply, img: ImageInput) {
  const json = parseJsonText(reply.text) as { receipts?: RawReceipt[] };
  return (json.receipts ?? []).map(normalizeRaw).map((r) => ({ ...r, bbox: reply.bbox(r.bbox, img), provider: reply.provider }));
}

/** 한 이미지의 영수증을 모두 읽는다. 결정적 검증에 실패하면 한 번만 다시 묻는다. provider는 답한 AI. */
/** 사진 가운데에 가까운 영수증부터, 가장자리에 잘린 영수증은 뒤로 (모바일은 receipts[0]을 쓴다). 크기를 모르면 AI 순서 그대로. */
export function byCenter<T extends { bbox: Box }>(list: T[], img: ImageInput): T[] {
  const W = img.width, H = img.height;
  if (!W || !H || list.length < 2) return list;
  const key = ({ bbox: [x, y, w, h] }: T) => {
    const cut = x <= 2 || y <= 2 || x + w >= W - 2 || y + h >= H - 2 ? 1 : 0;
    return cut * 1e9 + Math.hypot((x + w / 2) / W - 0.5, (y + h / 2) / H - 0.5);
  };
  return list.map((r) => [key(r), r] as const).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

/** 값이 하나도 없는 빈 영수증(작은 모델이 가끔 덧붙임)은 버린다 */
const real = <T extends { total: number | null; merchantName: string | null; payDate: string | null }>(rs: T[]) => rs.filter((r) => r.total != null || !!r.merchantName || !!r.payDate);

export async function extractReceipts(img: ImageInput, caller: Caller): Promise<{ receipts: ExtractedReceipt[]; provider: string }> {
  const first = await caller.call(img);
  let provider = first.provider;
  let list = real(parseReceipts(first, img));
  const failed = list.map((r, i) => ({ i, checks: checkReceipt(r) })).filter((x) => x.checks.length);
  if (failed.length) {
    const fb =
      '방금 판독 결과에 다음 불일치가 있습니다. 해당 영수증을 다시 자세히 읽고 전체 결과를 다시 주세요. 영수증에 실제로 그렇게 인쇄돼 있으면 값을 유지하고 readNotes에 적으세요.\n' +
      failed.map((f) => `- 영수증 ${f.i + 1}번(${list[f.i].merchantName ?? '상호 미상'}): ${f.checks.join('; ')}`).join('\n') +
      `\n이전 결과: ${JSON.stringify(list.map(({ bbox, provider, ...r }) => r))}`;
    try {
      const again = await caller.call(img, fb);
      const retry = real(parseReceipts(again, img));
      if (retry.length >= list.length) {
        list = retry;
        provider = again.provider;
      }
    } catch {
      // 재질의가 실패하면 첫 결과를 쓴다 (검증 실패 내역은 checks에 남는다).
    }
  }
  return { receipts: byCenter(list, img).map((r) => ({ ...r, checks: checkReceipt(r) })), provider };
}

// ---- 이미지 크기와 bbox 보정 ----

/** Claude가 처리하는 크기(고해상도 티어: 긴 변 2576px, 4784 토큰). bbox를 원본 픽셀로 되돌릴 때 쓴다. */
export function resizedSize(width: number, height: number, maxEdge = 2576, maxTokens = 4784): [number, number] {
  const fits = (w: number, h: number) =>
    Math.ceil(w / 28) * 28 <= maxEdge && Math.ceil(h / 28) * 28 <= maxEdge && Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens;
  if (fits(width, height)) return [width, height];
  if (height > width) {
    const [h, w] = resizedSize(height, width, maxEdge, maxTokens);
    return [w, h];
  }
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, Math.max(Math.round(mid / aspect), 1))) lo = mid;
    else hi = mid;
  }
  return [lo, Math.max(Math.round(lo / aspect), 1)];
}

export function scaleBbox(b: [number, number, number, number], width: number, height: number): [number, number, number, number] {
  const [rw, rh] = resizedSize(width, height);
  const sx = width / rw;
  const sy = height / rh;
  return [Math.round(b[0] * sx), Math.round(b[1] * sy), Math.round(b[2] * sx), Math.round(b[3] * sy)];
}

/** PNG/JPEG 헤더에서 픽셀 크기를 읽는다. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
      }
      i += 2 + len;
    }
  }
  return null;
}

export function mediaTypeOf(name: string): ImageInput['mediaType'] | null {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return null;
}
