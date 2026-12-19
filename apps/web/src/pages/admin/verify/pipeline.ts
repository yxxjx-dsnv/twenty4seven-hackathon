// 전표 비교: 원본 파일 → 쪽 이미지 → 인식 → Receipt. docs/backend.md 5장 순서 그대로.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import { splitFile, voucherNoFromFileName, type Correction, type Receipt, type ReceiptLocation, type Stage, type VerifyResult, type Voucher } from '@t47/core';
import { supabase } from '../../../lib/supabase';
import type { RecognizeResult } from '../../../lib/recognize';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface Job {
  key: string; // location.imageKey
  fileName: string;
  location: ReceiptLocation;
  load: () => Promise<Blob>; // PDF는 처리할 때 렌더한다
  url?: string; // 쪽 이미지 object URL (상세 화면에서 bbox 표시용, 화면을 떠날 때까지 유지)
  status: 'wait' | 'run' | 'done' | 'fail';
  error?: string;
  res?: RecognizeResult;
}

const PDF_SIDE = 2200;

async function pdfJobs(name: string, data: Uint8Array): Promise<Job[]> {
  const doc = await pdfjs.getDocument({ data: data.slice() }).promise; // pdf.js가 버퍼를 가져가므로 복사본
  return Array.from({ length: doc.numPages }, (_, i) => {
    const page = i + 1;
    const location: ReceiptLocation = { fileName: name, fileType: 'pdf', page, imageIndex: 1, imageKey: `${name}#${page}-1` };
    return {
      key: location.imageKey, fileName: name, location, status: 'wait' as const,
      load: async () => {
        const p = await doc.getPage(page);
        const v1 = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({ scale: PDF_SIDE / Math.max(v1.width, v1.height) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await p.render({ canvas, viewport }).promise;
        location.imageWidth = canvas.width;
        location.imageHeight = canvas.height;
        return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('쪽 렌더 실패'))), 'image/png'));
      },
    };
  });
}

/** 영수증 원본 파일 하나 → 쪽 이미지 작업 목록 */
export async function fileJobs(file: File): Promise<Job[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pages = splitFile(file.name, bytes);
  if (!pages) return file.name.toLowerCase().endsWith('.pdf') ? pdfJobs(file.name, bytes) : [];
  return pages.map((pg) => {
    const blob = new Blob([pg.bytes as BlobPart], { type: pg.mediaType });
    return { key: pg.location.imageKey, fileName: file.name, location: pg.location, status: 'wait' as const, load: async () => blob };
  });
}

/** 인식 결과 → core Receipt. bbox는 보낸(축소된) 이미지 기준이라 쪽 이미지 크기로 되돌린다 */
export function toReceipts(jobs: Job[]): Receipt[] {
  return jobs.flatMap((j) => {
    if (!j.res) return [];
    const { width, height, receipts } = j.res;
    const loc = { ...j.location, imageWidth: j.location.imageWidth ?? width, imageHeight: j.location.imageHeight ?? height };
    const s = loc.imageWidth / (width || loc.imageWidth);
    return receipts.map((r, i): Receipt => ({
      splitPayments: [],
      ...r,
      country: r.country ?? 'KR',
      currency: r.currency ?? 'KRW',
      items: (r.items ?? []).map((x) => ({ name: x.name, nameKo: x.nameKo ?? null, amount: x.amount ?? null })),
      checks: r.checks ?? [],
      readNotes: r.readNotes ?? [],
      id: `${j.location.imageKey}#${i + 1}`,
      voucherNo: voucherNoFromFileName(j.fileName),
      location: { ...loc, bbox: r.bbox ? (r.bbox.map((n) => Math.round(n * s)) as [number, number, number, number]) : null },
    }));
  });
}

export const stageOf = (names: string[]): Stage =>
  names.some((n) => /\.xlsx$/i.test(n)) ? '심화' : names.some((n) => /\.pdf$/i.test(n)) ? '일반' : '기본';

/** 결과 저장 (best effort). 처음엔 실행을 만들고, 다시 읽은 뒤에는 같은 실행의 findings를 덮어쓴다 */
export async function saveRun(runId: string | null, stage: Stage, model: string, vouchers: Voucher[], receipts: Receipt[], result: VerifyResult): Promise<string> {
  if (!runId) {
    const { data, error } = await supabase.from('verification_runs').insert({ stage, status: 'done', counts: result.counts, model }).select('id').single();
    if (error) throw error;
    runId = data.id as string;
    const rows = vouchers.flatMap((v) => v.rows).map((r) => ({
      run_id: runId, row_no: r.rowNo, voucher_no: r.voucherNo, sheet_row: r.sheetRow, kind: r.kind, account: r.account,
      mgmt2: r.mgmt2 == null ? null : String(r.mgmt2), debit: r.debit, credit: r.credit, summary: r.summary, merchant: r.merchant,
      biz_no: r.bizNo, pay_date: r.payDate, accounting_date: r.accountingDate, writer_emp_no: r.writerEmpNo, writer_dept: r.writerDept,
    }));
    if (rows.length) { const { error: e } = await supabase.from('erp_rows').insert(rows); if (e) throw e; }
  } else {
    await supabase.from('verification_runs').update({ counts: result.counts, model }).eq('id', runId);
  }
  const rec = receipts.map((r) => {
    const { id, voucherNo, location, ...fields } = r;
    return { run_id: runId, id, voucher_no: voucherNo, location, pay_date: r.payDate, merchant_name: r.merchantName, total: r.total, fields };
  });
  if (rec.length) { const { error } = await supabase.from('detected_receipts').upsert(rec, { onConflict: 'run_id,id' }); if (error) throw error; }
  const fin = result.findings.map((f) => ({
    run_id: runId, id: f.id, kind: f.kind, verdict: f.verdict, voucher_no: f.voucherNo, receipt_id: f.receiptId, payment_id: f.paymentId,
    row_nos: f.rowNos, compares: f.compares, corrections: f.corrections, candidates: f.candidates, location: f.location, reason: f.reason,
  }));
  if (fin.length) { const { error } = await supabase.from('findings').upsert(fin, { onConflict: 'run_id,id' }); if (error) throw error; }
  // 다시 읽어서 사라진 판정(예: 누락이던 결제가 이제 연결됨)은 지운다
  await supabase.from('findings').delete().eq('run_id', runId).not('id', 'in', `(${fin.map((f) => `"${f.id}"`).join(',')})`);
  return runId;
}

/** 결과 엑셀: 수정 권장 셀 목록 */
export function downloadCorrections(corrections: Correction[]) {
  const ws = XLSX.utils.aoa_to_sheet([
    ['셀', '전표행번호', '열', '현재값', '권장값', '근거'],
    ...corrections.map((c) => [c.cell, c.rowNo, c.columnName, c.current ?? '', c.recommended, c.reason]),
  ]);
  ws['!cols'] = [{ wch: 8 }, { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 80 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '수정 권장');
  XLSX.writeFile(wb, `전표 수정 권장_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
