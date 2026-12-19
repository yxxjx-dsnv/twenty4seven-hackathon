// 원본 파일 → 쪽 이미지 목록. PPTX는 슬라이드 순서, XLSX는 시트 드로잉 순서로 이미지를 꺼낸다.
// PDF 래스터화는 호출하는 쪽이 한다 (브라우저: pdf.js, 평가 스크립트: pdftoppm).
import { strFromU8, unzipSync } from 'fflate';
import { imageSize, mediaTypeOf, type ImageInput } from './extract.ts';
import type { ReceiptLocation } from './types.ts';

export interface PageImage {
  location: ReceiptLocation;
  mediaType: ImageInput['mediaType'];
  bytes: Uint8Array;
}

const num = (s: string) => Number(s.match(/(\d+)\.xml$/)?.[1] ?? 0);

/** "../media/image3.png", "/xl/media/image1.jpeg" 를 zip 안 경로로 */
function resolve(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function rels(zip: Record<string, Uint8Array>, relsPath: string, baseDir: string): Map<string, string> {
  const m = new Map<string, string>();
  const xml = zip[relsPath];
  if (!xml) return m;
  for (const r of strFromU8(xml).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = r[0].match(/Id="([^"]+)"/)?.[1];
    const target = r[0].match(/Target="([^"]+)"/)?.[1];
    if (id && target) m.set(id, resolve(baseDir + '/x', target));
  }
  return m;
}

function toPage(zip: Record<string, Uint8Array>, path: string, base: Omit<ReceiptLocation, 'imageKey' | 'imageWidth' | 'imageHeight'>): PageImage | null {
  const bytes = zip[path];
  const mediaType = mediaTypeOf(path);
  if (!bytes || !mediaType) return null; // EMF·WMF 등은 영수증 사진이 아니므로 건너뛴다
  const size = imageSize(bytes);
  return {
    location: { ...base, imageKey: `${base.fileName}#${base.page}-${base.imageIndex}`, imageWidth: size?.width, imageHeight: size?.height },
    mediaType,
    bytes,
  };
}

export function splitPptx(fileName: string, data: Uint8Array): PageImage[] {
  const zip = unzipSync(data);
  const slides = Object.keys(zip).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const out: PageImage[] = [];
  slides.forEach((slide, si) => {
    const rel = rels(zip, slide.replace('slides/', 'slides/_rels/') + '.rels', 'ppt/slides');
    const ids = [...strFromU8(zip[slide]).matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/g)].map((m) => m[1]);
    let idx = 0;
    for (const id of ids) {
      const target = rel.get(id);
      if (!target) continue;
      const p = toPage(zip, target, { fileName, fileType: 'pptx', page: si + 1, imageIndex: idx + 1 });
      if (p) {
        out.push(p);
        idx++;
      }
    }
  });
  return out;
}

export function splitXlsx(fileName: string, data: Uint8Array): PageImage[] {
  const zip = unzipSync(data);
  const sheets = Object.keys(zip).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const out: PageImage[] = [];
  sheets.forEach((sheet, si) => {
    const sheetRels = rels(zip, sheet.replace('worksheets/', 'worksheets/_rels/') + '.rels', 'xl/worksheets');
    let idx = 0;
    for (const drawing of sheetRels.values()) {
      if (!/drawings\/drawing\d+\.xml$/.test(drawing) || !zip[drawing]) continue;
      const drel = rels(zip, drawing.replace('drawings/', 'drawings/_rels/') + '.rels', 'xl/drawings');
      for (const m of strFromU8(zip[drawing]).matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/g)) {
        const target = drel.get(m[1]);
        if (!target) continue;
        const p = toPage(zip, target, { fileName, fileType: 'xlsx', page: si + 1, imageIndex: idx + 1 });
        if (p) {
          out.push(p);
          idx++;
        }
      }
    }
  });
  return out;
}

/** PPTX·XLSX·이미지 파일을 쪽 이미지로. PDF는 null (호출 측에서 래스터화). */
export function splitFile(fileName: string, data: Uint8Array): PageImage[] | null {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'pptx') return splitPptx(fileName, data);
  if (ext === 'xlsx') return splitXlsx(fileName, data);
  const mediaType = mediaTypeOf(fileName);
  if (mediaType) {
    const size = imageSize(data);
    return [{ location: { fileName, fileType: 'image', page: 1, imageIndex: 1, imageKey: `${fileName}#1-1`, imageWidth: size?.width, imageHeight: size?.height }, mediaType, bytes: data }];
  }
  return null;
}

export function locationLabel(l: ReceiptLocation): string {
  const unit = l.fileType === 'xlsx' ? '번 시트' : l.fileType === 'image' ? '' : '쪽';
  return `${l.fileName}${unit ? ` ${l.page}${unit}` : ''} 이미지 ${l.imageIndex}`;
}
