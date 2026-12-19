// 가상 데이터만 쓴다 (실제 전표·영수증 값은 저장소에 두지 않는다). 세븐일레븐 예시는 과제 안내문의 공개 예시.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVouchers, pickInputSheet, voucherNoFromFileName } from './erp.ts';
import { checkReceipt, resizedSize } from './extract.ts';
import type { ErpRow, Receipt } from './types.ts';
import { isValidBizNo, merchantSimilarity, normalizeEmpNo, toIsoDate } from './util.ts';
import { verify } from './verify.ts';

const V = '20261127-0015';
let sheetRow = 108;
function row(seq: number, kind: ErpRow['kind'], p: Partial<ErpRow>): ErpRow {
  return {
    rowNo: `${V}-${String(seq).padStart(3, '0')}`, voucherNo: V, sheetRow: sheetRow + seq, kind,
    account: kind === 'vat' ? '부가세대급금' : kind === 'total' ? '미지급금원화-법인카드' : '(제)여비교통비',
    mgmt2: null, debit: 0, credit: 0, summary: '2026-11-24 출장 식대', merchant: '세븐일레븐 마산해안', bizNo: null,
    payDate: null, accountingDate: '2026-11-27', writerEmpNo: '1001', writerDept: '테스트팀', ...p,
  };
}

function receipt(p: Partial<Receipt>): Receipt {
  return {
    id: 'r1', voucherNo: V, payDate: '2026-11-24', payTime: '19:02', merchantName: '세븐일레븐 마산해안로점', merchantNameKo: null, merchantAddress: null, city: '창원시',
    country: 'KR', currency: 'KRW', bizNo: null, bizNoPrinted: true, splitPayments: [], total: 8200, foreignTotal: null, items: [], taxableSupply: 7364, vat: 736, vatStatus: 'printed', exempt: null, other: 100, otherNote: '봉투 100원',
    approvalNo: '73345827', receiptType: '카드영수증', cancelled: false, readNotes: [], checks: [],
    location: { fileName: `[${V}] 영수증.pptx`, fileType: 'pptx', page: 2, imageIndex: 1, imageKey: 'k' }, ...p,
  };
}

function sevenEleven(extra: ErpRow[] = []) {
  const rows = [
    row(7, 'expense', { mgmt2: '국내식비', debit: 7464 }),
    row(8, 'vat', { mgmt2: 7464, debit: 736, payDate: '2026-11-24' }),
    ...extra,
    row(29, 'total', { credit: 8200 + extra.reduce((s, r) => s + r.debit, 0) }),
  ];
  return buildVouchers(rows);
}

test('사업자번호 검증번호', () => {
  assert.equal(isValidBizNo('120-88-00767'), true);
  assert.equal(isValidBizNo('120-88-00768'), false);
  assert.equal(isValidBizNo('12345'), false);
});

test('형식만 다른 날짜·사번은 같은 값', () => {
  assert.equal(toIsoDate(46307), '2026-10-12');
  assert.equal(toIsoDate('2026-10-12'), '2026-10-12');
  assert.equal(toIsoDate('2026.10.12 14:00'), '2026-10-12');
  assert.equal(normalizeEmpNo(20160012), normalizeEmpNo('20160012'));
});

test('입력 시트는 수정 후 시트를 고르지 않는다', () => {
  assert.equal(pickInputSheet(['전표조회_오류 수정 후', '전표조회_오류 수정 전(원본)']), '전표조회_오류 수정 전(원본)');
  assert.equal(voucherNoFromFileName('[20261127-0015] 영수증.pptx'), '20261127-0015');
});

test('상호 유사도: 지점·법인 표기 차이는 같은 가맹점', () => {
  assert.ok(merchantSimilarity('세븐일레븐 마산해안', '세븐일레븐 마산해안로점') >= 0.9);
  assert.ok(merchantSimilarity('쿠팡', '쿠팡(주)') >= 0.9);
  assert.ok(merchantSimilarity('표씨네김밥집', '오산태양주유소') < 0.5);
});

test('세븐일레븐 8,200원: 결제금액 일치, 과세 공급가액 +100 불일치, 008 P 7,464 → 7,364', () => {
  const res = verify(sevenEleven(), [receipt({})]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.verdict, '불일치');
  assert.equal(f.compares.find((c) => c.field === '결제금액')!.result, '일치');
  const sup = f.compares.find((c) => c.field === '과세 공급가액')!;
  assert.equal(sup.result, '불일치');
  assert.equal(sup.diff, 100);
  assert.deepEqual(
    f.corrections.map((c) => [c.rowNo, c.columnName, c.cell, c.current, c.recommended]),
    [[`${V}-008`, '관리항목값2', 'P116', 7464, 7364]],
  );
  assert.match(f.reason, /봉투/);
  assert.equal(res.findings.some((x) => x.kind === 'voucher_total'), false); // 비용·부가세 합계는 그대로
});

test('영수증에 부가세 구분이 없으면 비용 = 합계, 부가세행 0', () => {
  const res = verify(sevenEleven(), [receipt({ taxableSupply: null, vat: null, vatStatus: 'not_shown', other: null })]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.deepEqual(
    f.corrections.map((c) => [c.cell, c.recommended]).sort(),
    [['P116', 0], ['Q115', 8200], ['Q116', 0]],
  );
});

test('결제금액이 다르면 비용 수정 + 전표 합계 수정 권장', () => {
  const res = verify(sevenEleven(), [receipt({ total: 8771, taxableSupply: 7935, vat: 736, other: 100 })]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.verdict, '불일치');
  assert.ok(f.corrections.some((c) => c.cell === 'Q115' && c.recommended === 8035));
  const t = res.findings.find((x) => x.kind === 'voucher_total')!;
  assert.equal(t.corrections[0].recommended, 8771);
});

test('부가세 판독 불가는 0으로 채우지 않고 확인 필요', () => {
  const res = verify(sevenEleven(), [receipt({ vat: null, vatStatus: 'unreadable', taxableSupply: null })]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.verdict, '확인 필요');
  assert.equal(f.corrections.length, 0);
});

test('같은 금액 다른 날짜는 중복이 아니라 날짜로 구분', () => {
  const extra = [
    row(9, 'expense', { mgmt2: '국내식비', debit: 7464, summary: '2026-11-25 출장 식대' }),
    row(10, 'vat', { mgmt2: 7364, debit: 736, payDate: '2026-11-25', summary: '2026-11-25 출장 식대' }),
  ];
  const res = verify(sevenEleven(extra), [
    receipt({ id: 'a', approvalNo: '111111' }),
    receipt({ id: 'b', approvalNo: '222222', payDate: '2026-11-25' }),
  ]);
  const byR = Object.fromEntries(res.findings.filter((x) => x.kind === 'receipt').map((x) => [x.receiptId, x]));
  assert.equal(byR.a.paymentId, `${V}-007`);
  assert.equal(byR.b.paymentId, `${V}-009`);
  assert.equal(res.findings.some((x) => x.kind === 'duplicate'), false);
});

test('같은 승인번호 사진 두 장은 중복, 영수증 없는 결제는 누락 의심', () => {
  const extra = [row(9, 'expense', { mgmt2: '택시비', debit: 5000, merchant: '개인택시', summary: '2026-11-26 택시' })];
  const res = verify(sevenEleven(extra), [receipt({ id: 'a' }), receipt({ id: 'b' })]);
  assert.equal(res.findings.filter((x) => x.kind === 'duplicate').length, 1);
  assert.equal(res.findings.find((x) => x.kind === 'missing_receipt')!.paymentId, `${V}-009`);
});

test('결정적 검증: 합계 불일치와 10% 부가세', () => {
  assert.deepEqual(checkReceipt(receipt({}) as never), []);
  assert.equal(checkReceipt(receipt({ total: 9000 }) as never).length, 1);
});

test('이미지 리사이즈 계산 (고해상도 티어)', () => {
  assert.deepEqual(resizedSize(1000, 800), [1000, 800]);
  const [w, h] = resizedSize(2300, 1725);
  assert.ok(Math.ceil(w / 28) * Math.ceil(h / 28) <= 4784 && w < 2300);
});

test('AI 자동 전환: 접속 실패·JSON 오류면 다음 AI로, 답한 AI를 기록', async () => {
  const { fallbackCaller } = await import('./ai.ts');
  const { extractReceipts } = await import('./extract.ts');
  const reply = (provider: string, text: string) => ({ text, provider, bbox: (b: never) => b });
  const down = { name: 'local:x', call: async () => { throw new Error('접속 불가'); } };
  const junk = { name: 'openai:z', call: async () => reply('openai:z', '죄송합니다, 읽을 수 없습니다') };
  const ok = { name: 'claude:y', call: async () => reply('claude:y', '{"receipts":[]}') };
  const c = fallbackCaller([down, junk, ok] as never);
  assert.equal(c.name, 'local:x>openai:z>claude:y');
  const res = await extractReceipts({ mediaType: 'image/png', base64: '' }, c);
  assert.deepEqual(res, { receipts: [], provider: 'claude:y' });
});

test('해외 영수증: 부가세 0, 카드 원화 금액 전액을 비용으로', () => {
  const r = receipt({ currency: 'USD', country: 'US', foreignTotal: 6.1, total: null, taxableSupply: null, vat: null, vatStatus: 'not_shown', other: null, otherNote: null });
  const f = verify(sevenEleven(), [r]).findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.verdict, '불일치');
  assert.deepEqual(f.corrections.map((c) => [c.cell, c.recommended]), [['Q115', 8200], ['Q116', 0], ['P116', 0]]);
  assert.match(f.reason, /전액을 비용/);
});

test('모바일 내보내기: 양식 26열, 부가세 없으면 0, 해외는 해외·부가세 0', async () => {
  const { EXPORT_HEADER, exportRow } = await import('./export.ts');
  const base = { used_at: '2026-11-28', approval_no: '123', merchant: '가상식당', biz_no: '1208800767', amount: 11000, supply: 10000, vat: 1000, exempt: null, account: '(판)복리후생비', sub_account: '국내식비', dept: '테스트팀' };
  const row = exportRow(base, '김가상');
  assert.equal(row.length, EXPORT_HEADER.length);
  const col = (r: (string | number)[], name: string) => r[EXPORT_HEADER.indexOf(name as never)];
  assert.equal(col(row, '승인일'), 46354);
  assert.equal(col(row, '휴일여부'), 'Y');
  assert.equal(col(row, '요일'), '토');
  assert.equal(col(row, '비용구분'), '판관');
  assert.equal(col(row, '공급가액'), 10000);
  const plain = exportRow({ ...base, vat: null, supply: null }, '김가상');
  assert.deepEqual([col(plain, '부가세'), col(plain, '공급가액'), col(plain, '부가세여부')], [0, 0, 'N']);
  const abroad = exportRow({ ...base, country: 'JP' }, '김가상');
  assert.deepEqual([col(abroad, '국내외구분'), col(abroad, '부가세')], ['해외', 0]);
  // 코스트센터: (제) 계정은 프로젝트명, (판) 계정은 부서
  assert.equal(col(exportRow({ ...base, account: '(제)여비교통비', project_name: '가상 검사기 #1' }, '김가상'), '코스트센터'), '가상 검사기 #1');
  assert.equal(col(exportRow({ ...base, project_name: '가상 검사기 #1' }, '김가상'), '코스트센터'), '테스트팀');
});

test('여러 영수증: 사진 가운데 것부터, 가장자리에 잘린 것은 맨 뒤', async () => {
  const { byCenter } = await import('./extract.ts');
  const img = { mediaType: 'image/jpeg' as const, base64: '', width: 3000, height: 2000 };
  const left = { id: 'left', bbox: [100, 300, 800, 1400] as [number, number, number, number] };
  const mid = { id: 'mid', bbox: [1100, 300, 800, 1400] as [number, number, number, number] };
  const cut = { id: 'cut', bbox: [2300, 300, 700, 1400] as [number, number, number, number] }; // 오른쪽 끝에 닿음
  assert.deepEqual(byCenter([left, cut, mid], img).map((r) => r.id), ['mid', 'left', 'cut']);
  assert.deepEqual(byCenter([left, mid], { ...img, width: undefined }).map((r) => r.id), ['left', 'mid']); // 크기 모르면 그대로
});

test('인식 스키마: null 허용 칸 16개 이하 (Claude 구조화 출력 제한)', async () => {
  const { RECEIPT_SCHEMA } = await import('./extract.ts');
  const unions = JSON.stringify(RECEIPT_SCHEMA).match(/"anyOf"/g)?.length ?? 0;
  assert.ok(unions <= 16, `anyOf ${unions}개`);
});

test('사업자등록번호 없는 카드 승인내역: 부가세 불공제, 전액 비용', () => {
  const res = verify(sevenEleven(), [receipt({ bizNoPrinted: false })]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.verdict, '불일치');
  assert.ok(f.corrections.some((c) => c.column === 'Q' && c.recommended === 8200));
  assert.ok(f.corrections.some((c) => c.column === 'P' && c.recommended === 0));
  assert.match(f.reason, /사업자등록번호가 없어/);
});

test('분할결제: 이 카드 결제분만 전표와 비교', () => {
  const res = verify(sevenEleven(), [receipt({ total: 41000, taxableSupply: 37274, vat: 3726, other: null, splitPayments: [{ amount: 32800, taxableSupply: null, vat: null }, { amount: 8200, taxableSupply: 7464, vat: 736 }] })]);
  const f = res.findings.find((x) => x.kind === 'receipt')!;
  assert.equal(f.paymentId, sevenEleven().flatMap((v) => v.payments)[0].id);
  assert.equal(f.verdict, '일치');
  assert.deepEqual(f.corrections, []);
});
