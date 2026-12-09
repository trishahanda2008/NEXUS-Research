import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker } from 'tesseract.js';

const execFileAsync = promisify(execFile);

export type ExtractionStatus = 'verified' | 'ocr_applied' | 'partial' | 'failed';

export interface ExtractedChunk {
  section: string;
  page: number;
  text: string;
}

export type PageExtractionStatus = 'pdf_text' | 'ocr_text' | 'failed';

export interface ExtractedPageRecord {
  page: number;
  status: PageExtractionStatus;
  text: string;
  charCount: number;
  chunkCount: number;
  ocrAttempted: boolean;
  errorNote: string;
}

export interface DocumentExtractionResult {
  pages: number;
  abstract: string;
  keyFindings: string[];
  excerpts: ExtractedChunk[];
  pageRecords: ExtractedPageRecord[];
  extractionStatus: ExtractionStatus;
  ocrPages: number[];
  failedPages: number[];
  extractionNote: string;
}

const CORRUPTION_MARKERS = [
  'www.color.org',
  'manufacturer:iec',
  'model:srgb',
  'srgb iec61966',
  'creator: hp',
  'endstream',
  '/flatedecode',
  '/mediabox',
  'xref',
];

function hasBinaryCorruption(trimmed: string): boolean {
  const lower = trimmed.toLowerCase();
  for (const marker of CORRUPTION_MARKERS) {
    if (lower.includes(marker)) {
      return true;
    }
  }

  let controlOrReplacement = 0;
  let alphaNumCount = 0;
  let strangeSymbolCount = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code === 0xfffd || (code < 32 && code !== 10 && code !== 13 && code !== 9)) {
      controlOrReplacement += 1;
    } else if (
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code >= 0x00c0
    ) {
      alphaNumCount += 1;
    } else if (code >= 48 && code <= 57) {
      alphaNumCount += 1;
    } else if (
      !' \n\r\t.,;:!?()[]{}"\'-–—/+*=<>%&_#@/\\|°±×÷≈≤≥≠∑∫√αβγδεθλμπσωΩ'.includes(
        trimmed[i]
      )
    ) {
      strangeSymbolCount += 1;
    }
  }

  if (controlOrReplacement / trimmed.length > 0.02) return true;
  if (strangeSymbolCount / trimmed.length > 0.08) return true;
  if (alphaNumCount / trimmed.length < 0.42) return true;

  const allTokens = trimmed.split(/\s+/).filter(Boolean);
  const singleCharTokens = allTokens.filter((t) => t.length === 1).length;
  if (allTokens.length >= 12 && singleCharTokens / allTokens.length > 0.42) {
    return true;
  }

  return false;
}

/**
 * Checks whether text contains PDF container/ICC-profile metadata, binary garbage,
 * or lacks readable words while preserving short legitimate pages (titles/headings).
 */
export function isCorruptedOrUnreadableText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return true;
  if (hasBinaryCorruption(trimmed)) return true;

  const letterMatches = trimmed.match(/[A-Za-z\u00C0-\u024F]/g) || [];
  const words = trimmed.match(/[A-Za-z\u00C0-\u024F]{2,}/g) || [];
  if (letterMatches.length < 3 || words.length === 0) return true;
  if (trimmed.length >= 45 && words.length < 4) return true;

  return false;
}

interface PdfTextItem {
  str: string;
  transform: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/**
 * Reconstructs structured lines and paragraphs from PDF.js text items,
 * preserving headings, equations, and paragraph breaks via vertical gaps.
 */
function reconstructPageText(items: PdfTextItem[]): string {
  const positioned = items
    .filter((item) => typeof item.str === 'string' && item.str.length > 0)
    .map((item) => ({
      str: item.str,
      x: Array.isArray(item.transform) ? Number(item.transform[4] || 0) : 0,
      y: Array.isArray(item.transform) ? Number(item.transform[5] || 0) : 0,
      h: Math.max(
        6,
        Math.abs(
          Array.isArray(item.transform)
            ? Number(item.transform[3] || item.height || 10)
            : 10
        )
      ),
      hasEOL: Boolean(item.hasEOL),
    }));

  if (positioned.length === 0) return '';

  // Group into visual lines by baseline Y tolerance (descending Y from top to bottom)
  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 2.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: Array<{ y: number; h: number; text: string }> = [];
  let currentLineY = positioned[0].y;
  let currentLineH = positioned[0].h;
  let currentItems: typeof positioned = [];

  for (const item of positioned) {
    if (Math.abs(item.y - currentLineY) <= Math.max(3, currentLineH * 0.45)) {
      currentItems.push(item);
    } else {
      currentItems.sort((a, b) => a.x - b.x);
      const joined = joinLineTokens(currentItems);
      if (joined) {
        lines.push({ y: currentLineY, h: currentLineH, text: joined });
      }
      currentLineY = item.y;
      currentLineH = item.h;
      currentItems = [item];
    }
  }

  if (currentItems.length > 0) {
    currentItems.sort((a, b) => a.x - b.x);
    const joined = joinLineTokens(currentItems);
    if (joined) {
      lines.push({ y: currentLineY, h: currentLineH, text: joined });
    }
  }

  if (lines.length === 0) return '';

  // Join lines into paragraphs based on vertical spacing
  const output: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i > 0) {
      const prev = lines[i - 1];
      const gap = Math.abs(prev.y - line.y);
      const lineStep = Math.max(10, (prev.h + line.h) / 2);
      if (gap > lineStep * 1.65) {
        output.push('');
      }
    }
    output.push(line.text);
  }

  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function joinLineTokens(
  items: Array<{ str: string; x: number; h: number }>
): string {
  let text = '';
  for (let i = 0; i < items.length; i += 1) {
    const token = items[i].str;
    if (!token) continue;
    if (text.length === 0) {
      text = token;
      continue;
    }
    const lastChar = text[text.length - 1];
    const firstChar = token[0];
    const needsSpace =
      lastChar !== ' ' &&
      firstChar !== ' ' &&
      !/^[,.;:!?)\]]/.test(token) &&
      !/[([\-/]$/.test(text);
    text += needsSpace ? ` ${token}` : token;
  }
  return text.replace(/\s+/g, ' ').trim();
}

function detectSectionHeading(textBlock: string, fallbackLabel: string): string {
  const firstLine = textBlock.split('\n')[0]?.trim() || '';
  if (
    firstLine.length >= 4 &&
    firstLine.length <= 75 &&
    !/[.;]$/.test(firstLine) &&
    (/[A-Z]/.test(firstLine[0] || '') || /^\d+(\.\d+)*\s+/.test(firstLine))
  ) {
    return firstLine;
  }
  return fallbackLabel;
}

/**
 * Splits validated page text into meaningful overlapping chunks while keeping
 * paragraphs/equations intact and preserving exact page numbers.
 */
export function chunkPageText(page: number, pageText: string): ExtractedChunk[] {
  const paragraphs = pageText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (paragraphs.length === 0) return [];

  const chunks: ExtractedChunk[] = [];
  let buffer = '';
  let activeHeading = `Page ${page}`;

  for (const para of paragraphs) {
    const candidateHeading = detectSectionHeading(para, '');
    if (candidateHeading && !buffer) {
      activeHeading = candidateHeading;
    }

    if (buffer.length > 0 && buffer.length + para.length + 2 > 680) {
      chunks.push({
        section: activeHeading,
        page,
        text: buffer.trim(),
      });
      buffer = para;
      if (candidateHeading) {
        activeHeading = candidateHeading;
      } else {
        activeHeading = `Page ${page}`;
      }
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }

  if (buffer.trim()) {
    // Handle single very long paragraph by splitting on sentences
    if (buffer.length > 900) {
      const sentences = buffer.match(/[^.!?]+[.!?]+(\s|$)/g) || [buffer];
      let sub = '';
      for (const s of sentences) {
        if (sub.length + s.length > 650 && sub.length > 0) {
          chunks.push({ section: activeHeading, page, text: sub.trim() });
          sub = s;
        } else {
          sub += s;
        }
      }
      if (sub.trim()) {
        chunks.push({ section: activeHeading, page, text: sub.trim() });
      }
    } else {
      chunks.push({
        section: activeHeading,
        page,
        text: buffer.trim(),
      });
    }
  }

  return chunks;
}

async function renderPdfPageToPng(
  pdfPath: string,
  pageNumber: number,
  outPngPath: string,
  dpi = 180
): Promise<void> {
  await execFileAsync(
    'gs',
    [
      '-q',
      '-dNOPAUSE',
      '-dBATCH',
      '-sDEVICE=png16m',
      `-r${dpi}`,
      `-dFirstPage=${pageNumber}`,
      `-dLastPage=${pageNumber}`,
      `-sOutputFile=${outPngPath}`,
      pdfPath,
    ],
    { timeout: 30000 }
  );
}

/**
 * Runs Ghostscript + Tesseract OCR for specific PDF pages, retrying failed or
 * unreadable renders automatically at higher DPI (240 DPI).
 */
export async function retryPdfPagesOcr(
  buffer: Buffer,
  pageNumbers: number[]
): Promise<
  Map<
    number,
    { status: 'ocr_text' | 'failed'; text: string; errorNote: string }
  >
> {
  const results = new Map<
    number,
    { status: 'ocr_text' | 'failed'; text: string; errorNote: string }
  >();
  const uniquePages = Array.from(
    new Set(pageNumbers.filter((n) => Number.isInteger(n) && n >= 1))
  ).sort((a, b) => a - b);

  if (uniquePages.length === 0) return results;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-ocr-'));
  const tmpPdfPath = path.join(tmpDir, `${crypto.randomUUID()}.pdf`);
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

  try {
    fs.writeFileSync(tmpPdfPath, buffer);
    worker = await createWorker('eng');

    for (const pageNum of uniquePages) {
      let recoveredText = '';
      let lastErr = '';

      for (const dpi of [180, 240]) {
        const pngPath = path.join(tmpDir, `page-${pageNum}-r${dpi}.png`);
        try {
          await renderPdfPageToPng(tmpPdfPath, pageNum, pngPath, dpi);
          const {
            data: { text: ocrRaw },
          } = await worker.recognize(pngPath);
          const cleanedOcr = ocrRaw.replace(/\r\n/g, '\n').trim();
          if (cleanedOcr && !isCorruptedOrUnreadableText(cleanedOcr)) {
            recoveredText = cleanedOcr;
            break;
          }
          lastErr = cleanedOcr
            ? `OCR text on page ${pageNum} failed readability validation at ${dpi} DPI.`
            : `No OCR characters recognized on page ${pageNum} at ${dpi} DPI.`;
        } catch (err) {
          lastErr =
            err instanceof Error
              ? err.message
              : `OCR rendering error on page ${pageNum} at ${dpi} DPI.`;
        } finally {
          if (fs.existsSync(pngPath)) {
            fs.unlinkSync(pngPath);
          }
        }
      }

      if (recoveredText) {
        results.set(pageNum, {
          status: 'ocr_text',
          text: recoveredText,
          errorNote: '',
        });
      } else {
        results.set(pageNum, {
          status: 'failed',
          text: '',
          errorNote:
            lastErr ||
            `Page ${pageNum} yielded no readable text across 180/240 DPI OCR passes.`,
        });
      }
    }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Ghostscript/Tesseract OCR worker failed to initialize.';
    for (const pageNum of uniquePages) {
      if (!results.has(pageNum)) {
        results.set(pageNum, {
          status: 'failed',
          text: '',
          errorNote: msg,
        });
      }
    }
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return results;
}

/**
 * Extracts readable per-page text from a PDF using PDF.js, validates and tracks
 * every page 1..N, and falls back to Ghostscript + Tesseract OCR (180 + 240 DPI)
 * for scanned/image-only or sparse pages.
 */
export async function extractPdfDocument(
  buffer: Buffer,
  fileName: string,
  options: { enableOcr: boolean }
): Promise<DocumentExtractionResult> {
  let numPages = 1;
  const pageRecordsMap = new Map<number, ExtractedPageRecord>();
  const pagesNeedingOcr: number[] = [];

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
    });
    const pdfDoc = await loadingTask.promise;
    numPages = pdfDoc.numPages;

    for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
      try {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const reconstructed = reconstructPageText(
          textContent.items as PdfTextItem[]
        );

        if (reconstructed && !isCorruptedOrUnreadableText(reconstructed)) {
          pageRecordsMap.set(pageNum, {
            page: pageNum,
            status: 'pdf_text',
            text: reconstructed,
            charCount: reconstructed.length,
            chunkCount: 0,
            ocrAttempted: false,
            errorNote: '',
          });
          // Short pages (e.g. a small slide label alongside scanned image content)
          // also get an OCR pass when OCR is enabled to see if richer text exists.
          if (reconstructed.length < 30 && options.enableOcr) {
            pagesNeedingOcr.push(pageNum);
          }
        } else {
          pagesNeedingOcr.push(pageNum);
          pageRecordsMap.set(pageNum, {
            page: pageNum,
            status: 'failed',
            text: '',
            charCount: 0,
            chunkCount: 0,
            ocrAttempted: false,
            errorNote: reconstructed
              ? `PDF text layer on page ${pageNum} was unreadable.`
              : `No embedded text layer found on page ${pageNum}.`,
          });
        }
      } catch (err) {
        pagesNeedingOcr.push(pageNum);
        pageRecordsMap.set(pageNum, {
          page: pageNum,
          status: 'failed',
          text: '',
          charCount: 0,
          chunkCount: 0,
          ocrAttempted: false,
          errorNote:
            err instanceof Error
              ? err.message
              : `PDF.js failed to read page ${pageNum}.`,
        });
      }
    }

    await loadingTask.destroy();
  } catch (err) {
    return {
      pages: 1,
      abstract: `Unable to parse PDF "${fileName}": ${
        err instanceof Error ? err.message : 'invalid PDF structure'
      }.`,
      keyFindings: [],
      excerpts: [],
      pageRecords: [
        {
          page: 1,
          status: 'failed',
          text: '',
          charCount: 0,
          chunkCount: 0,
          ocrAttempted: false,
          errorNote:
            err instanceof Error ? err.message : 'Invalid PDF structure.',
        },
      ],
      extractionStatus: 'failed',
      ocrPages: [],
      failedPages: [1],
      extractionNote:
        'PDF parsing failed. Ensure the file is a valid, unencrypted PDF document.',
    };
  }

  // Run Ghostscript + Tesseract OCR fallback on pages lacking full valid text layers
  if (pagesNeedingOcr.length > 0 && options.enableOcr) {
    const ocrResults = await retryPdfPagesOcr(buffer, pagesNeedingOcr);
    for (const pageNum of pagesNeedingOcr) {
      const existing = pageRecordsMap.get(pageNum);
      const ocrOutcome = ocrResults.get(pageNum);
      if (ocrOutcome && ocrOutcome.status === 'ocr_text') {
        const useOcr =
          !existing ||
          existing.status === 'failed' ||
          ocrOutcome.text.length > existing.text.length;
        if (useOcr) {
          pageRecordsMap.set(pageNum, {
            page: pageNum,
            status: 'ocr_text',
            text: ocrOutcome.text,
            charCount: ocrOutcome.text.length,
            chunkCount: 0,
            ocrAttempted: true,
            errorNote: '',
          });
        } else {
          pageRecordsMap.set(pageNum, {
            ...existing,
            ocrAttempted: true,
          });
        }
      } else if (!existing || existing.status === 'failed') {
        pageRecordsMap.set(pageNum, {
          page: pageNum,
          status: 'failed',
          text: '',
          charCount: 0,
          chunkCount: 0,
          ocrAttempted: true,
          errorNote:
            ocrOutcome?.errorNote ||
            existing?.errorNote ||
            `Page ${pageNum} failed both PDF text extraction and OCR.`,
        });
      }
    }
  }

  // Build chunks across ALL readable pages 1..numPages in ascending page order
  const allExcerpts: ExtractedChunk[] = [];
  const pageRecords: ExtractedPageRecord[] = [];
  const ocrPages: number[] = [];
  const failedPages: number[] = [];

  for (let p = 1; p <= numPages; p += 1) {
    const rec = pageRecordsMap.get(p) || {
      page: p,
      status: 'failed' as const,
      text: '',
      charCount: 0,
      chunkCount: 0,
      ocrAttempted: false,
      errorNote: `Page ${p} was missing from PDF page iteration.`,
    };

    if (rec.status === 'failed' || !rec.text.trim()) {
      rec.status = 'failed';
      rec.chunkCount = 0;
      failedPages.push(p);
      pageRecords.push(rec);
      continue;
    }

    const pageChunks = chunkPageText(p, rec.text);
    const finalizedChunks =
      pageChunks.length > 0
        ? pageChunks
        : [{ section: `Page ${p}`, page: p, text: rec.text.trim() }];

    rec.chunkCount = finalizedChunks.length;
    if (rec.status === 'ocr_text') {
      ocrPages.push(p);
    }
    pageRecords.push(rec);
    allExcerpts.push(...finalizedChunks);
  }

  if (allExcerpts.length === 0) {
    return {
      pages: numPages,
      abstract: `Extraction failed for "${fileName}" (${numPages} pages). No readable text could be recovered from the PDF text layer or OCR.`,
      keyFindings: [],
      excerpts: [],
      pageRecords,
      extractionStatus: 'failed',
      ocrPages,
      failedPages:
        failedPages.length > 0
          ? failedPages
          : Array.from({ length: numPages }, (_, i) => i + 1),
      extractionNote: options.enableOcr
        ? 'No readable text layer or OCR text could be extracted from this PDF.'
        : 'Scanned pages detected without an embedded text layer. Enable OCR in Settings and retry.',
    };
  }

  const extractedPageCount = pageRecords.filter(
    (r) => r.status !== 'failed'
  ).length;
  let extractionStatus: ExtractionStatus = 'verified';
  let extractionNote = `Extracted and validated text across all ${numPages} page${
    numPages === 1 ? '' : 's'
  }.`;

  if (ocrPages.length > 0 && failedPages.length === 0) {
    extractionStatus = 'ocr_applied';
    extractionNote = `Extracted all ${numPages} pages; OCR applied to ${ocrPages.length} page${
      ocrPages.length === 1 ? '' : 's'
    } (${ocrPages.slice(0, 15).join(', ')}${ocrPages.length > 15 ? ', ...' : ''}).`;
  } else if (failedPages.length > 0) {
    extractionStatus = 'partial';
    extractionNote = `Extracted ${extractedPageCount} of ${numPages} pages${
      ocrPages.length > 0 ? ` (OCR on ${ocrPages.length} page${ocrPages.length === 1 ? '' : 's'})` : ''
    }; ${failedPages.length} page${failedPages.length === 1 ? '' : 's'} had no readable text (${failedPages.slice(0, 15).join(', ')}${failedPages.length > 15 ? ', ...' : ''}).`;
  }

  const abstract = allExcerpts[0].text.slice(0, 450);
  const keyFindings = allExcerpts
    .slice(0, 4)
    .map((c) => c.text.replace(/\n+/g, ' ').slice(0, 260));

  return {
    pages: numPages,
    abstract,
    keyFindings,
    excerpts: allExcerpts,
    pageRecords,
    extractionStatus,
    ocrPages,
    failedPages,
    extractionNote,
  };
}

/**
 * Extracts structured, validated text from Markdown or plain text uploads.
 */
export function extractPlainTextDocument(
  rawText: string,
  fileName: string
): DocumentExtractionResult {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim();

  if (!cleaned || isCorruptedOrUnreadableText(cleaned)) {
    return {
      pages: 1,
      abstract: `No readable text content could be extracted from "${fileName}".`,
      keyFindings: [],
      excerpts: [],
      pageRecords: [
        {
          page: 1,
          status: 'failed',
          text: '',
          charCount: 0,
          chunkCount: 0,
          ocrAttempted: false,
          errorNote: 'The uploaded file contained empty or unreadable text.',
        },
      ],
      extractionStatus: 'failed',
      ocrPages: [],
      failedPages: [1],
      extractionNote: 'The uploaded file contained empty or unreadable text.',
    };
  }

  const lines = cleaned.split('\n');
  const pages = Math.max(1, Math.ceil(lines.length / 45));
  const excerpts: ExtractedChunk[] = [];
  const pageRecords: ExtractedPageRecord[] = [];
  const failedPages: number[] = [];

  for (let p = 1; p <= pages; p += 1) {
    const slice = lines.slice((p - 1) * 45, p * 45).join('\n').trim();
    if (!slice) {
      failedPages.push(p);
      pageRecords.push({
        page: p,
        status: 'failed',
        text: '',
        charCount: 0,
        chunkCount: 0,
        ocrAttempted: false,
        errorNote: `Section/page ${p} was empty.`,
      });
      continue;
    }
    const chunks = chunkPageText(p, slice);
    const finalized =
      chunks.length > 0
        ? chunks
        : [{ section: `Page ${p}`, page: p, text: slice }];
    excerpts.push(...finalized);
    pageRecords.push({
      page: p,
      status: 'pdf_text',
      text: slice,
      charCount: slice.length,
      chunkCount: finalized.length,
      ocrAttempted: false,
      errorNote: '',
    });
  }

  if (excerpts.length === 0) {
    excerpts.push({
      section: 'Document Content',
      page: 1,
      text: cleaned.slice(0, 680),
    });
  }

  return {
    pages,
    abstract: excerpts[0].text.slice(0, 450),
    keyFindings: excerpts.slice(0, 4).map((e) => e.text.slice(0, 260)),
    excerpts,
    pageRecords,
    extractionStatus: failedPages.length > 0 ? 'partial' : 'verified',
    ocrPages: [],
    failedPages,
    extractionNote: `Extracted and validated text across ${pages - failedPages.length} of ${pages} page${
      pages === 1 ? '' : 's'
    }.`,
  };
}
