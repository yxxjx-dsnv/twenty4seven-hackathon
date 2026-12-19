// 개발 데이터 전체 파이프라인 실행 + 수정 후 시트와 비교.
//   pnpm eval                          # DEV_DATA_DIR/영수증 의 원본 7개 + 전표_개발.xlsx
//   pnpm eval -- --receipts <폴더>      # 다른 폴더(예: 별도연습)만 따로 실행
// 수정 후 시트는 이 스크립트의 채점에만 쓴다. 파이프라인(core)은 절대 읽지 않는다.
// 결과·캐시는 out/, .cache/ (git 제외)에 남는다. 실제 값이 들어 있으니 커밋하지 않는다.
import Anthropic from '@anthropic-ai/sdk';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import {
  buildVouchers,
  callerFromEnv,
  extractReceipts,
  imageSize,
  parseErpWorkbook,
  splitFile,
  toWon,
  verify,
  voucherNoFromFileName,
  type Caller,
  type PageImage,
  type Receipt,
} from '../packages/core/src/index.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const dataDir = arg('--data') ?? process.env.DEV_DATA_DIR;
if (!dataDir) throw new Error('DEV_DATA_DIR(.env.local) 또는 --data <개발 데이터 폴더>가 필요합니다');
const erpPath = arg('--erp') ?? path.join(dataDir, '전표_개발.xlsx');
const receiptDir = arg('--receipts') ?? path.join(dataDir, '영수증');
const local = (process.env.RECEIPT_AI ?? 'claude') === 'local';
const cacheDir = path.join(root, '.cache');
const outDir = path.join(root, 'out');
const CONCURRENCY = local ? 1 : Number(process.env.EVAL_CONCURRENCY ?? 8);

const ai: Caller = callerFromEnv(process.env, () =>
  // 이 셸의 ANTHROPIC_BASE_URL(다른 도구용)을 따라가지 않도록 기본 주소를 명시한다.
  new Anthropic({ baseURL: 'https://api.anthropic.com', maxRetries: 4 }) as never,
);
// 토큰 사용량 집계 (비용 추정)
const used = { calls: 0, input: 0, output: 0 };
const caller: Caller = {
  name: ai.name,
  async call(img, feedback) {
    const r = await ai.call(img, feedback);
    used.calls++;
    used.input += r.usage?.input ?? 0;
    used.output += r.usage?.output ?? 0;
    return r;
  },
};

// ---- 1. 쪽 이미지 만들기 ----
function pdfPages(file: string): PageImage[] {
  const name = path.basename(file);
  const dir = path.join(cacheDir, 'pages', createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12) + (local ? '-1600' : '-2200'));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    // Claude 고해상도 한도(4784 토큰) 안쪽 2200px, 사내 LLM은 안내대로 1600px
    execFileSync('pdftoppm', ['-png', '-scale-to', local ? '1600' : '2200', file, path.join(dir, 'p')]);
  }
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => {
      const bytes = new Uint8Array(fs.readFileSync(path.join(dir, f)));
      const page = Number(f.match(/(\d+)\.png$/)![1]);
      const size = imageSize(bytes);
      return {
        location: { fileName: name, fileType: 'pdf' as const, page, imageIndex: 1, imageKey: `${name}#${page}-1`, imageWidth: size?.width, imageHeight: size?.height },
        mediaType: 'image/png' as const,
        bytes,
      };
    });
}

const files = fs.readdirSync(receiptDir).filter((f) => !f.startsWith('.') && !f.startsWith('~$')).sort();
const pages: PageImage[] = files.flatMap((f) => {
  const p = path.join(receiptDir, f);
  if (f.toLowerCase().endsWith('.pdf')) return pdfPages(p);
  return splitFile(f, new Uint8Array(fs.readFileSync(p))) ?? [];
});
console.log(`파일 ${files.length}개 → 이미지 ${pages.length}장 (${caller.name})`);

// ---- 2. 영수증 인식 (이미지 해시 캐시) ----
async function extract(pg: PageImage) {
  const key = createHash('sha1').update(pg.bytes).digest('hex');
  const cfile = path.join(cacheDir, 'extract', caller.name.replace(/[:/]/g, '_'), `${key}.json`);
  // 예전 캐시에는 새 칸이 없다: 사업자번호를 읽었으면 인쇄된 것으로, 분할결제는 없음으로 본다.
  if (fs.existsSync(cfile))
    return JSON.parse(fs.readFileSync(cfile, 'utf8'), (_k, v) => (v && typeof v === 'object' && 'bizNo' in v ? { bizNoPrinted: !!v.bizNo, splitPayments: [], ...v } : v));
  const t = Date.now();
  const { receipts: list, provider } = await extractReceipts(
    { mediaType: pg.mediaType, base64: Buffer.from(pg.bytes).toString('base64'), width: pg.location.imageWidth, height: pg.location.imageHeight },
    caller,
  );
  fs.mkdirSync(path.dirname(cfile), { recursive: true });
  fs.writeFileSync(cfile, JSON.stringify(list));
  console.log(`  ${pg.location.imageKey}: 영수증 ${list.length}장 (${provider}, ${((Date.now() - t) / 1000).toFixed(1)}s)`);
  return list;
}

const results: Awaited<ReturnType<typeof extract>>[] = new Array(pages.length);
let next = 0;
const errors: string[] = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < pages.length) {
      const i = next++;
      try {
        results[i] = await extract(pages[i]);
      } catch (e) {
        errors.push(`${pages[i].location.imageKey}: ${(e as Error).message}`);
        results[i] = [];
      }
    }
  }),
);
if (errors.length) console.log('인식 실패:\n  ' + errors.join('\n  '));
// ponytail: Opus 5.5 단가($4/$20 per MTok)로만 추정. 다른 모델·캐시 적중은 반영하지 않는다.
if (used.calls) console.log(`AI 호출 ${used.calls}회, 입력 ${used.input.toLocaleString()} / 출력 ${used.output.toLocaleString()} 토큰 ≈ $${((used.input * 4 + used.output * 20) / 1e6).toFixed(2)} (캐시된 이미지는 0)`);

const receipts: Receipt[] = pages.flatMap((pg, i) =>
  results[i].map((r: Receipt & { bbox: [number, number, number, number] }, j: number) => ({
    ...r,
    id: `${pg.location.imageKey}#${j + 1}`,
    voucherNo: voucherNoFromFileName(pg.location.fileName),
    location: { ...pg.location, bbox: r.bbox },
  })),
);

// ---- 3. 매칭·판정 ----
const erpBytes = new Uint8Array(fs.readFileSync(erpPath));
const vouchers = buildVouchers(parseErpWorkbook(erpBytes));
const scopedNos = new Set(files.map(voucherNoFromFileName)); // 파일명 [전표번호]로 검증 범위를 정한다
const inScope = vouchers.filter((v) => scopedNos.has(v.voucherNo));
const result = verify(inScope, receipts);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ vouchers: inScope.map((v) => ({ ...v, rows: undefined })), receipts, ...result }, null, 1));

const kinds: Record<string, number> = {};
for (const f of result.findings) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
console.log(`\n영수증 ${receipts.length}장 / 결제 ${inScope.reduce((s, v) => s + v.payments.length, 0)}건`);
console.log('판정:', result.counts, '종류:', kinds);

// ---- 4. 수정 후 시트와 비교 (채점 전용) ----
const wb = XLSX.read(erpBytes, { type: 'array' });
const afterName = wb.SheetNames.find((n) => /수정\s*후/.test(n));
if (!afterName) {
  console.log('수정 후 시트가 없어 채점을 건너뜁니다.');
  process.exit(0);
}
const beforeName = wb.SheetNames.find((n) => /수정\s*전|원본/.test(n))!;
const grid = (n: string) => XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[n], { header: 'A', raw: true, defval: null }).slice(1);
const before = new Map(grid(beforeName).map((r) => [String(r.D), r]));
const truth = new Map<string, number>(); // "rowNo|col" → 정답값
for (const a of grid(afterName)) {
  const b = before.get(String(a.D));
  if (!b || !scopedNos.has(String(a.B))) continue;
  for (const col of ['P', 'Q', 'R'] as const) {
    const bv = toWon(b[col]);
    const av = toWon(a[col]);
    if (av != null && bv !== av) truth.set(`${a.D}|${col}`, av); // 형식만 다른 값은 toWon에서 같아진다
  }
}
const pred = new Map(result.corrections.map((c) => [`${c.rowNo}|${c.column}`, c.recommended]));
const truthRows = new Set([...truth.keys()].map((k) => k.split('|')[0]));
const predRows = new Set([...pred.keys()].map((k) => k.split('|')[0]));
const rowTP = [...predRows].filter((r) => truthRows.has(r)).length;
const cellHit = [...pred.keys()].filter((k) => truth.has(k));
const cellExact = cellHit.filter((k) => truth.get(k) === pred.get(k)).length;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
console.log('\n=== 수정 후 시트 대비 ===');
console.log(`수정 대상 행: 정답 ${truthRows.size} / 예측 ${predRows.size} / 적중 ${rowTP}  → precision ${pct(rowTP, predRows.size)}, recall ${pct(rowTP, truthRows.size)}`);
console.log(`수정 칸: 정답 ${truth.size} / 예측 ${pred.size} / 같은 칸 ${cellHit.length} / 값까지 일치 ${cellExact}  → 칸 precision ${pct(cellExact, pred.size)}, recall ${pct(cellExact, truth.size)}, 값 정확도 ${pct(cellExact, cellHit.length)}`);
const show = (k: string) => {
  const [rowNo, col] = k.split('|');
  return `${rowNo} ${col}: 현재 ${toWon(before.get(rowNo)?.[col])} 정답 ${truth.get(k) ?? '(수정 없음)'} 예측 ${pred.get(k) ?? '(없음)'}`;
};
const misses = [...truth.keys()].filter((k) => pred.get(k) !== truth.get(k));
const fps = [...pred.keys()].filter((k) => !truth.has(k));
if (misses.length) console.log(`\n놓치거나 값이 다른 칸 ${misses.length}:\n  ` + misses.map(show).join('\n  '));
if (fps.length) console.log(`\n정답에 없는 수정 ${fps.length}:\n  ` + fps.map(show).join('\n  '));
