![enscape 영수증 관리 AI 솔루션](docs/images/banner.jpg)

# 영수증 관리 AI 솔루션

(주)인스케이프 재무회계팀과 직원이 함께 쓰는 법인카드 영수증 관리 서비스입니다. 직원은 휴대폰으로 영수증을 찍어 등록하고, 재무회계팀은 ERP 전표와 영수증을 AI로 맞춰 보고 고칠 칸을 받습니다. 영수증 인식은 사내 LLM을 먼저 쓰고, 실패하면 Claude로 넘어갑니다. AX 해커톤(2026-12-19) 세션1 결과물입니다.

- 서비스: https://enscape-receipt.vercel.app
- 로그인 없이 보기
  - 재무회계팀 웹: https://enscape-receipt.vercel.app/admin?demo=admin
  - 직원 웹: https://enscape-receipt.vercel.app/w?demo=employee
  - 직원 모바일: https://enscape-receipt.vercel.app/m?demo=employee
- 데모 계정은 모두 가상 인물입니다. 사번과 비밀번호는 [docs/test-accounts.md](docs/test-accounts.md)에 있습니다.

## 화면

아래 화면은 배포된 서비스에 데모 계정으로 들어가 찍었습니다. 사원 이름과 가게 이름은 모두 가상입니다.

### 직원 모바일

<table>
  <tr>
    <td align="center"><img src="docs/images/m-home.png" width="250" alt="모바일 홈"></td>
    <td align="center"><img src="docs/images/m-history.png" width="250" alt="모바일 기록"></td>
    <td align="center"><img src="docs/images/m-monthly.png" width="250" alt="모바일 월말 정리"></td>
  </tr>
  <tr>
    <td align="center">홈: 이번 달 비용처리 금액, 확인 기다리는 영수증, 반려 알림</td>
    <td align="center">기록: 월별 목록과 검산식, 지역별 사용 내역</td>
    <td align="center">월말 정리: 계정별 합계, ERP 입력 파일 만들기</td>
  </tr>
</table>

### 재무회계팀 웹

현황: 처리할 일, ERP 전표 대조 요약, 이달 부서별과 계정별 합계

![재무회계팀 현황](docs/images/admin-home.png)

사원 영수증: AI 분석 요약과 영수증별 검토

![사원 영수증](docs/images/admin-receipts.png)

전표 비교: ERP 엑셀과 영수증 원본을 올리고 자동 매칭 시작

![전표 비교](docs/images/admin-verify.png)

## 하는 일

### 직원 모바일 앱 (`/m`)

- 촬영: 앱 안에서 카메라가 바로 열리고, 앨범 사진도 올릴 수 있습니다. 사진 한 장에 영수증이 여러 장이면 가운데 것부터 읽습니다.
- AI 인식 후 확인: 결제일, 상호, 사업자등록번호, 합계, 공급가액, 부가세, 면세, 승인번호를 채워 줍니다. 읽지 못했거나 검산이 맞지 않는 칸은 빨간색이고, 직원이 하나씩 눌러 확인해야 등록됩니다.
- 검산: 공급가액 + 부가세 + 면세 + 기타 = 합계를 화면에 보여 줍니다. 사업자등록번호는 검증번호로 유효한지 바로 표시합니다.
- 사용 정보: 계정과목과 세목, 사용 목적, 프로젝트(ERP에서 검색), 동반 인원(조직도에서 검색, 외부 인원 직접 입력), 법인차량(유류비, 주차비, 통행료일 때만).
- 중복 확인: 저장 전에 같은 사진, 같은 승인번호, 같은 날짜와 금액의 영수증이 있는지 알려 줍니다.
- 내역 조회, 수정, 삭제. 월별 지출, 구독 결제 예상, 지역별 기록 지도.
- 월말 정리: "내 내역"과 "부서 전체"를 바꿔 볼 수 있고, ERP 입력용 엑셀(모바일앱입력목록 양식 26열)로 내보냅니다.
- 처음 가입하면 5단계 안내가 나오고, 홈 화면에 추가하는 방법을 알려 줍니다.

### 직원 웹 (`/w`)

- 내 사용 내역 표와 엑셀 내보내기(모바일과 같은 26열 양식).

### 재무회계팀 웹 (`/admin`)

- 현황: 확인 대기, 전표 불일치, 반려, AI 확인 표시의 건수와 금액. ERP 전표 대조 요약(일치율, 증빙률). 이달 사원 영수증의 검토 상태와 부서별, 계정별 합계.
- 전표 비교: ERP 전표 엑셀과 영수증 원본(PDF, PPTX, XLSX, 이미지)을 올리면 쪽마다 영수증을 찾아 읽고, 같은 전표번호 안의 결제 행에 연결합니다.
  - 판정은 일치, 불일치, 확인 필요 셋입니다. 결제일, 거래처, 결제금액, 과세 공급가액, 부가세를 항목별로 비교하고 근거 문장을 붙입니다.
  - 고쳐야 할 칸은 셀 위치(예: Q12)와 수정 권장값으로 보여 주고, "전표 수정 권장" 엑셀로 내려받을 수 있습니다.
  - 영수증이 없는 전표 행, 전표 행이 없는 영수증, 중복 영수증, 승인취소 영수증, 전표 합계행도 따로 표시합니다.
- 전표 대조: ERP 전표와 직원이 앱으로 올린 영수증을 결제 건마다 맞춰 봅니다. 불일치, 확인 필요, 일치, 앱에만 있음, 전표에만 있음으로 나눕니다.
- 사원 영수증: 등록된 영수증마다 AI 분석 4가지(사업자번호 검증번호, 결제금액 검산, 과세와 면세 구분, 부가세 10%)를 보여 줍니다. 해외 영수증은 상호와 품목을 한국어로 번역해 보여 줍니다. 재무회계팀이 확인하거나 사유를 적어 반려합니다.
- 사용 지역: 지역별 건수와 금액.

### 판정 규칙

- 봉투값 같은 기타 금액은 비용에는 넣고 과세 공급가액에서는 뺍니다.
- 면세 금액은 과세 공급가액에서 뺍니다.
- 부가세 구분이 없거나 공급자 사업자등록번호가 없는 영수증(카드 승인내역 화면 등)은 부가세 불공제, 전액 비용입니다.
- 분할결제 영수증은 이 카드로 낸 금액만 비교합니다.
- 해외 영수증은 국내 부가세 공제 대상이 아니라 전액 비용입니다.
- 금액과 날짜가 같은 후보가 여러 건이면 하나를 고르지 않고 확인 필요로 둡니다.

## AI 사용과 데이터 보호

### 인식 순서

1. 사내 LLM(OpenAI 호환 API). 사내 Wi-Fi에서만 닿기 때문에 현장 노트북에서 띄운 인식 서버(`scripts/recognize-server.ts`, 포트 8787)가 부릅니다.
2. Claude. 사내 LLM이 응답하지 않거나 형식이 틀리면 자동으로 넘어갑니다.
3. 노트북 서버에 닿지 않으면 웹 앱이 Supabase Edge Function `recognize`(Claude)로 보냅니다.

순서는 환경 변수 `RECEIPT_AI`(예: `local,claude`)로 정합니다. AI 호출 코드는 `packages/core/src/ai.ts` 한곳에 있습니다.

AI는 정해진 JSON 형식으로만 답합니다. 읽지 못한 값은 추측하지 않고 비워 둔 뒤 이유를 적습니다. 합계 검산이나 사업자번호 검증이 맞지 않으면 그 내용을 알려 주고 한 번 더 읽게 합니다. 값이 하나도 없는 빈 영수증 결과는 버립니다.

### 데이터 보호

- 카드번호는 저장하지도 화면에 보여 주지도 않습니다. AI 응답 형식에 카드번호 칸이 없고, 내보내기 양식에도 넣지 않습니다.
- 노트북 인식 서버를 쓸 때는 macOS Vision(`scripts/cardmask.swift`)이 사진 속 카드번호 위치를 노트북 안에서 찾고, 웹 앱이 그 칸을 검게 칠한 뒤 저장합니다. 이 과정은 외부로 보내지 않습니다.
- ERP API 주소와 키는 Supabase Secrets에만 둡니다. `erp` 함수가 로그인한 사용자에게만, 정해진 4개 경로만 대신 호출하고 응답 본문은 기록하지 않습니다.
- 모든 테이블에 행 단위 보안(RLS)을 켰습니다. 직원은 본인 행만, 재무회계팀은 조회와 검토만 합니다. 부서 전체 월말 정리는 같은 부서의 그달 내역만 돌려주는 DB 함수(`dept_receipts`)로 엽니다.
- 사진은 비공개 Storage 버킷에 본인 폴더로 저장합니다.
- 가입은 ERP 조직도에 있는 사원만 됩니다. 조직도에 아직 없는 신규 입사자는 인사 등록표에 사번과 이름이 함께 있을 때만 가입됩니다. 관리자 권한은 서버가 부서(재무회계팀)를 보고 정합니다.
- 촬영 위치 저장은 설정에서 끌 수 있습니다.
- 저장소에는 API 키와 실제 데이터가 없습니다. 키는 `.env.local`(git 제외)과 Supabase Secrets에만 두고, 엑셀, PDF, PPTX, 이미지는 `.gitignore`로 막았습니다. 예외는 가상 인물로 만든 시연용 전표 `apps/web/public/demo/vouchers-demo.xlsx`, 앱 아이콘과 배너, README 그림(`docs/images`, 데모 계정 화면)입니다.
- 개발 데이터의 "수정 후" 시트는 `pnpm eval` 채점에만 씁니다. 인식과 판정 코드는 이 시트를 읽지 않습니다.

## 구조

```
직원 휴대폰 (/m), 직원 웹 (/w), 재무회계팀 웹 (/admin)
        │
apps/web  Vite + React, Vercel 배포
        │  @t47/core 를 브라우저에서 그대로 사용 (전표 엑셀 읽기, 원본 쪽 나누기, 판정, 내보내기 양식)
        │
        ├── 인식 요청 ─▶ 노트북 인식 서버 :8787  사내 LLM 먼저, 실패하면 Claude
        │                 └ macOS Vision 으로 카드번호 위치 찾기
        │      (닿지 않으면)
        ├── 인식 요청 ─▶ Supabase Edge Function recognize  Claude
        │
        └── Supabase
              Postgres (RLS)   영수증, 프로필, 전표 검증 결과, 구독, 프로젝트
              Storage          비공개 receipts 버킷
              Edge Functions   recognize, erp (ERP API 중계), signup (조직도 확인 가입), org
```

## 로컬에서 실행

Node 26 이상과 pnpm이 필요합니다. 카드번호 가리기는 macOS(swiftc)에서만 동작하고, 다른 환경에서는 가리기 없이 인식만 합니다.

```bash
pnpm install
```

```bash
cp .env.example .env.local
```

```bash
cp apps/web/.env.example apps/web/.env.local
```

`.env.local`(루트, 노트북 인식 서버용)에 넣을 값:

- `ANTHROPIC_API_KEY`: Claude 키
- `LLM_KEY`, `LLM_BASE_URL`: 사내 LLM 키와 주소 (사내망에서만)
- `RECEIPT_AI`: AI 순서, 기본 `local,claude`
- `DEV_DATA_DIR`: `pnpm eval`용 개발 데이터 폴더 (저장소 밖)

`apps/web/.env.local`(웹 앱용)에 넣을 값:

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: Supabase 프로젝트 주소와 공개 키
- `VITE_RECOGNIZE_URL`: `http://localhost:8787/recognize` (비우면 Supabase `recognize` 함수로 바로 보냄)

노트북 인식 서버와 웹 개발 서버를 각각 띄웁니다. 웹은 http://localhost:5180 에서 열립니다.

```bash
pnpm recognize:local
```

```bash
pnpm --filter @t47/web dev
```

Supabase 쪽은 `supabase/migrations`를 적용하고 `supabase/functions`의 함수 4개를 배포합니다. 함수가 쓰는 Secrets 이름은 `ANTHROPIC_API_KEY`, `ERP_BASE_URL`, `ERP_API_KEY`이고, `RECEIPT_AI`는 선택입니다. `supabase/functions/recognize/core`는 `packages/core/src`를 가리키는 링크입니다.

### 테스트

```bash
pnpm test
```

```bash
pnpm typecheck
```

`pnpm eval`은 개발 데이터 전체를 인식하고 판정한 뒤 "수정 후" 시트와 비교해 정밀도와 재현율을 냅니다. 개발 데이터는 저장소에 없어서 `DEV_DATA_DIR`이 있어야 돌아갑니다. 결과는 `out/`, `.cache/`(git 제외)에 남습니다. Claude로 돌린 결과(전표 4건, 이미지 35장)는 수정할 칸의 정밀도, 재현율, 값 정확도가 모두 100%였습니다.

## 폴더

```
apps/web/                 웹 앱 (모바일, 직원 웹, 재무회계팀 웹)
  src/App.tsx             화면 경로
  src/pages/m/            직원 모바일
  src/pages/w/            직원 웹
  src/pages/admin/        재무회계팀 웹 (verify/ 는 전표 비교)
  src/lib/                Supabase 연결, 인식 요청, 전표 대조, 데모 로그인
packages/core/src/        @t47/core
  extract.ts              인식 요청 형식, JSON 스키마, 검산과 재질의
  ai.ts                   AI 제공자 (사내 LLM, Claude, OpenAI)와 자동 전환
  erp.ts                  ERP 전표 엑셀 읽기
  files.ts                PDF, PPTX, XLSX, 이미지에서 쪽 이미지 꺼내기
  verify.ts               영수증과 전표 결제 연결, 판정, 수정 권장값
  export.ts               ERP 입력용 26열 내보내기 양식
  core.test.ts            단위 테스트 (가상 데이터)
scripts/
  recognize-server.ts     노트북 인식 서버
  cardmask.swift          카드번호 위치 찾기 (macOS Vision)
  eval.ts                 개발 데이터 채점
supabase/
  migrations/             테이블, 뷰, RLS, DB 함수
  functions/              recognize, erp, signup, org
docs/
  backend.md              API, 테이블, 함수 상세
  ux-decisions.md         화면을 바꾼 이유
  test-accounts.md        데모 계정
  presentation.md         발표 자료 초안
  images/                 README 그림
```

- 화면 설계를 바꾼 이유: [docs/ux-decisions.md](docs/ux-decisions.md)
- 데모 계정: [docs/test-accounts.md](docs/test-accounts.md)
- API와 테이블: [docs/backend.md](docs/backend.md)

## 행사 정보

- 행사: AX 해커톤, 협력 기업 실무 AI 자동화 (세션1)
- 날짜: 2026-12-19
- 주최: (주)인스케이프
- 팀: Twenty4Seven
