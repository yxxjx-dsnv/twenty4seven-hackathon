# 백엔드 — 프런트가 쓰는 API·테이블·함수

Supabase 프로젝트 `twenty4seven-receipt` (ref `przpezcrabdlsgqeyvrq`, 서울 리전).
엔진(파싱·인식 검증·매칭·판정)은 `packages/core` (`@t47/core`) 한곳에 있고 브라우저·Node·Deno가 같이 쓴다.

```
모바일 앱 ─ 사진 ─▶ recognize(이미지→영수증 JSON) ─▶ 사용자 확인 ─▶ mobile_receipts (+ storage 사진)
                                                          └▶ find_duplicate_receipts(저장 전 중복 확인)
웹(재무팀) ─ 전표 엑셀·영수증 원본 ─▶ 브라우저에서 core로 파싱·쪽 이미지 분리 ─▶ recognize(쪽마다) ─▶ core.verify() ─▶ findings 저장
```

무거운 파싱(엑셀·PPTX·XLSX·PDF 렌더)은 **브라우저에서** 한다. 서버 함수는 AI 호출(`recognize`)과 조직도(`org`) 두 개뿐이다.
매칭·판정(`verify`)도 브라우저에서 core로 돌린다. 원본 파일을 서버로 옮기지 않아 빠르고, 같은 코드가 평가 스크립트에서도 돈다.

## 1. 환경 변수

프런트 (`apps/*/.env.local`, 공개돼도 되는 값만)

| 이름 | 값 |
|---|---|
| `VITE_SUPABASE_URL` | `https://przpezcrabdlsgqeyvrq.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | publishable 키 `sb_publishable_ceesOangbWW_YC6MiY5rXQ_NJdFVpGq` (또는 legacy anon 키) |
| `VITE_RECOGNIZE_URL` | 기본 `https://przpezcrabdlsgqeyvrq.supabase.co/functions/v1/recognize`. 사내 LLM으로 시연할 때 `http://localhost:8787/recognize` |

서버 비밀값 (Supabase 대시보드 → Edge Functions → Secrets. 저장소에 넣지 않는다)

| 이름 | 용도 |
|---|---|
| `ANTHROPIC_API_KEY` | Claude (recognize 기본) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | 예비 (선택) |
| `RECEIPT_AI` | AI 순서. 기본 `claude,openai` |
| `ORG_API_URL`, `ORG_API_KEY` | 실제 조직도 API가 오면 (없으면 employees 목업) |

## 2. 로그인·회원가입 (개인 / 관리자)

이메일 로그인. 대시보드 Authentication → Email에서 **Confirm email 끄기**(해커톤용, 가입 즉시 로그인).

```ts
await supabase.auth.signUp({ email, password, options: { data: { emp_no: '20240002', name: '이예시' } } });
await supabase.auth.signInWithPassword({ email, password });
const { data: me } = await supabase.from('profiles').select('*').single(); // {emp_no, name, dept, role}
```

- 가입하면 트리거가 `profiles` 행을 만든다. 사번이 조직도(`employees`)에 있으면 이름·부서를 거기서 채운다.
- **역할**: 조직도 부서가 `재무회계팀`이면 `admin`, 아니면 `employee`. 본인이 역할을 바꿀 수 없다(칼럼 권한).
- 관리자는 모든 직원의 기록·검증 결과를 **읽을 수** 있고, 쓰기·수정·삭제는 누구나 본인 행만 된다.
- 가입 전 사번 확인: `GET /functions/v1/org?emp_no=20240002` → `{emp_no, name, dept, source}` / 404 `사번을 찾을 수 없습니다`.
- 목업 사번: 20240001 김가상(재무회계팀 → 관리자), 20240002 이예시(장비설계팀), 20240003 박샘플, 20240004 최테스트(CS팀), 20240005 정데모(P&C팀).

ponytail: 사번 소유 확인(본인 인증)은 없다. 실제 조직도 API가 오면 거기서 확인한다.

## 3. 영수증 인식 `POST /functions/v1/recognize`

모바일 단건 촬영과 웹 검증의 쪽 이미지가 같이 쓴다. 헤더 `Authorization: Bearer <로그인 세션 access_token 또는 anon 키>`.

요청

```json
{ "image_base64": "<base64, data: 접두어 허용>", "media_type": "image/jpeg", "width": 2200, "height": 3100 }
```

- png·jpeg·gif·webp, base64 7MB 이하. 긴 변 2200px 정도로 줄여 보내면 충분하다(사내 LLM은 1600px).
- width·height는 생략 가능(헤더에서 읽음). bbox 좌표의 기준이다.

응답 200

```json
{
  "provider": "claude:claude-opus-5-5",
  "width": 2200, "height": 3100,
  "receipts": [{
    "bbox": [x, y, w, h],                 // 보낸 이미지 픽셀 좌표 (영수증 위치 표시)
    "payDate": "2026-11-24", "payTime": "19:02",
    "merchantName": "세븐일레븐 마산해안로점", "merchantNameKo": null,
    "merchantAddress": "경남 창원시 마산합포구 …", "city": "창원시", "country": "KR", "currency": "KRW",
    "bizNo": "1208800767", "bizNoPrinted": true,   // false = 카드사 앱 승인내역처럼 사업자번호가 없음 → 부가세 불공제
    "total": 8200, "foreignTotal": null,
    "taxableSupply": 7364, "vat": 736, "vatStatus": "printed",   // printed | not_shown(부가세 구분 없음) | unreadable
    "exempt": null, "other": 100, "otherNote": "봉투 100원",
    "approvalNo": "73345827", "receiptType": "카드영수증", "cancelled": false,
    "items": [],                           // 해외 영수증 품목 [{name, nameKo, amount}]
    "readNotes": [],                       // 읽지 못한 이유 (값은 null, 0으로 채우지 않음)
    "checks": [],                          // AI 분석: 사업자번호 체크섬·합계·부가세 10% 검증 실패 내역
    "provider": "claude:claude-opus-5-5"
  }]
}
```

- 영수증이 없으면 `receipts: []`. 한 사진에 여러 장이면 여러 개.
- **카드번호·카드 소유자는 응답에 없다.** 화면에도 저장소에도 두지 않는다.
- **해외 영수증**: `currency`≠KRW. `foreignTotal`에 외화 금액, `items`에 품목 원문과 한국어 번역, 부가세는 없음(`not_shown`). 원화 금액은 카드 결제액을 사용자가 넣거나 `total`이 인쇄된 경우 그 값. 전액 비용 처리.
- 실패: 400 입력 오류, 413 이미지 큼, 502 `{"error":"인식 실패: …"}` (모든 AI 실패).

**AI 결과는 사용자 확인 후 저장**: 인식 결과를 폼에 채워 보여 주고, 사용자가 고치거나 그대로 [확인]을 누르면 `confirmed_at = now()`로 저장한다. `checks`가 있으면 해당 칸을 강조해 다시 보게 한다.

## 4. 모바일 — 기록 저장·조회

### 저장 순서

1. 사진 업로드: `storage.from('receipts').upload(`${user.id}/mobile/${crypto.randomUUID()}.jpg`, file)` (비공개 버킷, 첫 폴더가 본인 uid여야 함)
2. 중복 확인 (아래 RPC). 결과가 있으면 "이미 올린 영수증 같아요" 경고 후 사용자 선택.
3. `mobile_receipts` insert:

| 칼럼 | 값 |
|---|---|
| `emp_no`, `dept` | profiles에서 |
| `used_at`, `used_time` | `payDate`, `payTime` |
| `merchant`, `merchant_name_ko`, `biz_no` | `merchantName`, `merchantNameKo`, `bizNo` |
| `amount` | 원화 합계 (`total`, 해외는 카드 원화 결제액) |
| `foreign_amount`, `currency`, `country`, `items` | 해외 영수증 값 |
| `supply`, `vat`, `exempt` | `taxableSupply`, `vat`(not_shown이면 0), `exempt` |
| `approval_no` | `approvalNo` |
| `merchant_address`, `city`, `place_name`, `lat`, `lng` | 주소·시 단위·지도 표시명·좌표(사진 EXIF GPS 또는 기기 위치) |
| `account`, `sub_account` | 사용자가 고른 비용계정·세목 (`accounts` 테이블 목록) |
| `purpose` | **사용 목적** (업로드 화면에서 입력) |
| `cost_center` | 선택, 없으면 부서 |
| `image_path`, `image_hash`, `image_phash` | 저장 경로, SHA-256(16진수), dHash(아래) |
| `ai_provider`, `ai_checks`, `ocr` | `provider`, `checks`, 인식 원본 JSON |
| `confirmed_at` | 사용자가 확인한 시각 |

계정·세목 목록: `supabase.from('accounts').select('account, sub_account, mgmt2_meaning')`.

### 중복 영수증 감지 `rpc('find_duplicate_receipts')`

```ts
const { data } = await supabase.rpc('find_duplicate_receipts', {
  p_used_at: '2026-11-24', p_amount: 8200, p_merchant: '세븐일레븐 마산해안로점',
  p_approval_no: '73345827', p_used_time: '19:02', p_image_hash: sha256Hex, p_image_phash: dhashHex,
  p_exclude_id: null, // 수정 중인 행이면 그 id
});
// [{ id, used_at, used_time, merchant, amount, image_path, reason }]  reason: 같은 사진 | 거의 같은 사진 | 같은 승인번호 | 같은 가맹점·금액·일시
```

사진 해시 (브라우저):

```ts
const sha256Hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function dHash(file: Blob): Promise<string> { // 9x8 흑백 → 64비트, 다시 찍은 같은 영수증도 가깝게 나온다
  const c = new OffscreenCanvas(9, 8), g = c.getContext('2d')!;
  g.drawImage(await createImageBitmap(file), 0, 0, 9, 8);
  const d = g.getImageData(0, 0, 9, 8).data, lum = (i: number) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += lum((y * 9 + x) * 4) > lum((y * 9 + x + 1) * 4) ? '1' : '0';
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}
```

### 기록·검색·지도

```ts
// 기록 탭 (최근순)
supabase.from('mobile_receipts').select('*').order('used_at', { ascending: false });
// 날짜 검색
.gte('used_at', '2026-11-01').lte('used_at', '2026-11-30')
// 위치 검색: 시 단위 / 주소 키워드 / 지도 화면 범위
.eq('city', '창원시')   .ilike('merchant_address', '%마산%')
.gte('lat', south).lte('lat', north).gte('lng', west).lte('lng', east)
// 사진 보기 (비공개 버킷 → 서명 URL)
supabase.storage.from('receipts').createSignedUrl(row.image_path, 3600);
```

"OO에서의 추억" 묶음: `select city, used_at, merchant, amount, lat, lng` 를 받아 `city`(없으면 지역 미상)로 묶고, 묶음마다 기간·합계·사진을 보여 준다.
좌표가 없는 행은 `merchant_address`를 지도 API(카카오·네이버) 지오코딩으로 바꿔 `lat/lng`를 update 한다(프런트, 지도 키 필요).

### 대시보드 (토스식)

| 뷰 | 칼럼 | 용도 |
|---|---|---|
| `monthly_totals` | owner_id, month, receipt_count, total, prev_total, diff | 이번 달 합계, 지난달 대비 |
| `monthly_spending` | owner_id, emp_no, dept, month, account, receipt_count, total, vat_total | 계정별 도넛 |
| `daily_spending` | owner_id, day, receipt_count, total | 일별 막대·달력 |

뷰도 RLS를 따른다: 직원은 본인 것만, 관리자는 전체(관리자 개인 화면은 `.eq('owner_id', user.id)`).

### 구독료

- 자동 감지: `subscription_candidates` 뷰 — 같은 가맹점, 금액이 중앙값 ±10%, 서로 다른 2개월 이상, 평균 간격 25~35일(또는 1년). 칼럼: merchant, amount, months, first_used, last_used, interval_days, cycle(monthly|yearly), **next_expected**(다음 결제 예상일).
- 사용자가 등록·관리: `subscriptions` 테이블 (name, merchant, amount, cycle, next_billing, account, sub_account, active, memo). 후보에서 [구독으로 등록]하면 insert.

### 월말 내보내기 (ERP 입력용 엑셀)

```ts
import { EXPORT_HEADER, exportRow } from '@t47/core';
import * as XLSX from 'xlsx';
const rows = data.map((r) => exportRow(r, profile.name));
const ws = XLSX.utils.aoa_to_sheet([[...EXPORT_HEADER], ...rows]);
```

양식 `모바일앱입력목록` 26열 순서 그대로. 승인일은 엑셀 날짜 일련번호, 부가세 없으면 부가세·공급가액 0, 해외는 `해외`·부가세 0. 휴일은 주말만 본다(공휴일 목록은 미반영).

## 5. 웹(재무회계팀) — 전표 검증

```ts
import { parseErpWorkbook, buildVouchers, splitFile, voucherNoFromFileName, verify } from '@t47/core';

const vouchers = buildVouchers(parseErpWorkbook(await erpFile.arrayBuffer()));  // '수정 후' 시트는 자동으로 건너뜀
for (const f of receiptFiles) {
  const pages = splitFile(f.name, new Uint8Array(await f.arrayBuffer()));  // PPTX·XLSX·이미지 → 쪽 이미지. PDF는 null
  // PDF: pdf.js로 쪽마다 긴 변 2200px PNG 렌더 → { location: {fileName, fileType:'pdf', page, imageIndex:1, imageKey, imageWidth, imageHeight}, bytes }
  // 쪽 이미지마다 recognize 호출 (동시 4~8개, 사내 LLM이면 1개씩)
  // receipts.push({ ...r, id: `${page.location.imageKey}#${i}`, voucherNo: voucherNoFromFileName(f.name), location: { ...page.location, bbox: r.bbox } })
}
const result = verify(vouchers, receipts);  // { findings, counts, corrections }
```

- 단계: 기본 = PPTX, 일반 = PDF, 심화 = XLSX 원본.
- 파일명 `[전표번호] 영수증.ext`의 전표번호 안에서만 후보를 찾는다.
- `finding.kind`: `receipt`(영수증↔결제 판정) · `missing_receipt`(영수증 없는 결제) · `duplicate`(같은 영수증 두 번) · `voucher_total`(합계행 수정 권장) · `unscoped`(파일명 전표번호 없음).
- `finding.compares`: 결제일·거래처·결제금액·과세 공급가액·부가세 각각 `{erp, receipt, result: 일치|불일치|확인 필요|해당 없음, diff, note}`.
- `finding.corrections`: `{rowNo, column: P|Q|R, columnName, cell: 'P116', current, recommended, reason}` — 엑셀 셀 위치 그대로.
- `finding.location`: 근거 위치 (파일·쪽·이미지·bbox) → 원본 위에 박스 표시. `locationLabel(location)` = "파일명 2쪽 이미지 1".

결과 저장 (다시 열기·관리자 조회용): `verification_runs`(stage, status, counts, model) → `run_files`(쪽 이미지 storage 경로 `${uid}/runs/${runId}/…`) → `erp_rows` → `detected_receipts`(fields에 영수증 JSON, `ai_provider`) → `findings`(finding 그대로, 칼럼은 snake_case). 모두 `run_id`로 묶이고 본인·관리자만 읽는다.

## 6. 관리자 화면

| 화면 | 데이터 |
|---|---|
| 전 직원 사용 내역 | `mobile_receipts` (관리자는 전체가 보임) + `profiles` |
| **사용 지역** | `spending_by_city` 뷰: dept, city(시 단위), month, receipt_count, total |
| **AI 분석** | `mobile_receipts.ai_checks`(사업자번호 체크섬·합계·부가세 10%), `vat`/`exempt`(과세·면세 구분), `supply`/`vat`, `ai_provider`, `confirmed_at` |
| 부서·계정별 | `monthly_spending` |
| 검증 이력 | `verification_runs`, `findings` |

## 7. AI 전환 (사내 LLM 우선, Claude 백업)

AI 호출은 `packages/core/src/ai.ts` 한곳에 있다. `RECEIPT_AI`에 적은 순서대로 시도하고, 앞 AI가 **접속 실패·시간 초과·오류 응답·JSON 형식 오류**면 다음 AI로 넘어간다. 결과마다 `provider`에 실제로 답한 AI가 남는다.

| 이름 | 키 | 비고 |
|---|---|---|
| `local` | `LLM_KEY`, `LLM_BASE_URL`(기본 `http://192.168.51.238/llm/v1`), `LLM_MODEL`(기본 `qwen3.5:27b`) | 사내 Wi-Fi에서만 접속. 한 번에 1건씩 보낸다, 생각 끄기 |
| `claude` | `ANTHROPIC_API_KEY`, `RECEIPT_MODEL`(기본 `claude-opus-5-5`) | 개발·클라우드 기본 |
| `openai` | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | 예비 |

사내 LLM은 Supabase(클라우드)에서 닿지 않는다. 시연 때는 현장 노트북에서:

```bash
RECEIPT_AI=local,claude LLM_KEY=sk-student-... pnpm recognize:local   # http://localhost:8787/recognize, 같은 요청·응답 형식
```

**시연·실사용 기본은 사내 LLM이다.** 프런트의 `VITE_RECOGNIZE_URL`을 `http://localhost:8787/recognize`로 두면 사내 LLM이 먼저 답하고, 끊기거나 형식이 틀리면 자동으로 Claude가 답한다(응답 `provider`로 확인). Supabase `recognize` 함수는 클라우드라 사내 LLM에 닿지 않으므로 Claude 전용 예비 경로다.

## 7-1. 체크리스트 추가 항목 (migration `checklist`)

| 기능 | 백엔드 |
|---|---|
| 비용처리 금액 | `mobile_receipts.expense_amount` = amount - vat (자동 계산, 공급가액 `supply`와 별도) |
| 면세·부가세 제외 금액 | `exempt`(면세), `other`(봉투·봉사료 등) |
| 동반 인원 | `companions` jsonb 배열 `[{emp_no,name,dept}` 또는 `{name,company,external:true}]`, `companion_count` 자동 |
| 사원 검색 | `rpc('search_employees', { q: '이' })` → `[{emp_no,name,dept}]` (이름·사번·부서, 최대 20) |
| 프로젝트 | `projects` 테이블(code, name) 목록 → `mobile_receipts.project_code` |
| 사용 목적 | `accounts`에서 계정과목·세목 선택 → `account`, `sub_account` (+ 자유 메모 `purpose`) |
| 관리자 검증 확인 (모바일 영수증) | `rpc('review_receipt', { p_id, p_status: '확인'|'반려'|'대기', p_note })` → `review_status`, `reviewed_by`, `reviewed_at`, `review_note` |
| 관리자 검증 확인 (전표 비교) | `findings` 행에 같은 4칸. 관리자가 만든 실행이라 `update`로 직접 바꾼다 |
| 영수증 자동 입력 (선택) | `recognize` → 폼 채움 → 사용자 [확인] → `confirmed_at` |
| 해외 영수증 (선택) | `currency`, `foreign_amount`, `merchant_name_ko`, `items`(원문·번역). 부가세 0, 전액 비용 |

프로젝트·사원 목록은 주최측 API 명세가 오면 그 API로 바꾼다(지금은 목업).

## 7-2. 주최측 ERP API 중계 (`erp` 함수)

브라우저는 ERP 키를 모른다. 로그인한 사용자 토큰으로 Supabase 함수를 부르면 함수가 Secrets의 `ERP_API_KEY`, `ERP_BASE_URL`로 ERP를 대신 부른다. 키와 주소는 git에 넣지 않는다.

```ts
const erp = (path: string) => supabase.functions.invoke(`erp/${path}`, { method: 'GET' }); // { data, error }
```

| 경로 (GET) | 응답 |
|---|---|
| `/functions/v1/erp/org-chart` | `[{DeptSeq, UppDeptSeq, DeptName, employees:[{EmpName}], children:[같은 모양]}]` 루트 1개 트리. 사번 없음 |
| `/functions/v1/erp/projects/search?q=검색어&limit=10` | `{items:[{PJTNo, PJTName, PJTTypeSeq, RegDate, PlanFrDate, PlanToDate, ISComplete}]}` q 2~50자, limit 1~10 |
| `/functions/v1/erp/vehicles` | `[{no, plate_number, manufacturer, model, vehicle_type, status, note}]` |
| `/functions/v1/erp/expense-categories` | `[{account, sub_accounts:[문자열]}]` 20개. 부가세대급금, 미지급금원화-법인카드는 세목이 비어 있어 사용 목적 선택에서 빼면 된다 |

- 오류는 `{error: '한국어 문장'}`: 401 로그인 필요(anon 키 거부), 400 검색어 길이, 404 다른 경로, 502 ERP 연결 실패, 503 Secrets 미설정.
- org-chart, vehicles, expense-categories는 함수 안에서 5분 캐시. 응답 본문은 로그에 남기지 않는다.
- 조직도 실명은 화면에 보여 주기만 하고 DB에 따로 쌓지 않는다(동반 인원으로 고른 이름은 그 영수증에만 저장).
- ERP가 안 되면(502, 503) 기존 테이블로 대신한다: `accounts`, `projects`, `rpc('search_employees')`.
- 영수증 저장: `project_code`=PJTNo, `project_name`=PJTName (FK 없음), `vehicle`=plate_number (유류비, 주차비, 통행료).
- 엑셀 내보내기: 양식의 코스트센터는 (제) 계정이면 `project_name`, 아니면 부서.

## 7-3. 회원가입 (`signup` 함수, 조직도 확인)

ERP 조직도에 있는 이름만 가입된다. 역할은 서버가 조직도의 부서로 정한다(재무회계팀이면 admin). 세션이 없으니 JWT 검사 없이 부른다.

```ts
const { data, error } = await supabase.functions.invoke('signup', { body: { emp_no, name, email, password, dept } });
// 성공하면 supabase.auth.signInWithPassword({ email: toEmail(email || emp_no), password })
```

요청 `POST {emp_no: '6~8자리 숫자', name, email?: string, password: '8자 이상', dept?: string}`. email이 비면 `${emp_no}@t47.app`.

| 상태 | 응답 | 뜻 |
|---|---|---|
| 200 | `{ok: true, dept, role: 'employee'|'admin'}` | 가입됨(이메일 확인 없이 바로 로그인 가능) |
| 400 | `{error}` | 사번 형식, 이름 없음, 비밀번호 8자 미만, 이메일 형식 |
| 403 | `{error: '조직도에 없는 이름입니다'}` 또는 `{error: '선택한 부서에 그 이름이 없습니다'}` | |
| 409 | `{need_dept: ['부서', ...]}` | 동명이인. 부서를 골라 `dept`를 넣고 다시 보낸다 |
| 409 | `{error}` | 이미 가입된 사번, 이미 가입된 사원(같은 이름+부서), 이미 사용 중인 이메일 |
| 502 | `{error: '지금은 사원 확인을 할 수 없습니다. 잠시 후 다시 시도해 주세요'}` | ERP 연결 안 됨. 가입시키지 않는다 |

- `functions.invoke`는 2xx가 아니면 `error`를 주고 본문은 `error.context.json()`으로 읽는다(need_dept 포함).
- ERP에 사번이 없어 본인 확인은 이름(+부서)까지만 된다. 같은 이름+부서는 한 계정만 만든다.
- 이름, 이메일, 비밀번호는 로그에 남기지 않는다.

## 8. 데이터 보호

- 카드번호·카드 소유자는 인식 스키마에 없다(추출하지 않음).
- 개발 데이터(엑셀·PDF·PPTX·이미지)와 추출 결과(`out/`, `.cache/`)는 `.gitignore`로 막혀 있다.
- 키는 `.env.local`(git 제외)과 Supabase Secrets에만 둔다.
- 모든 테이블 RLS: 본인 행만(관리자는 읽기 전체). 사진은 비공개 버킷, 서명 URL로만 본다.

## 9. 개발·평가

```bash
pnpm test        # core 단위 테스트 (가상 데이터)
pnpm typecheck
pnpm eval        # 개발 데이터 전체 실행 → out/result.json, '수정 후' 시트와 비교한 정밀도·재현율
pnpm eval -- --receipts "$DEV_DATA_DIR/별도연습"   # 별도연습 사진은 따로 실행
```
