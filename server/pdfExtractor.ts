import fs from 'node:fs/promises';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { TEXTBOOKS } from '../src/data/curriculum.ts';
import type { TextbookId } from '../src/types/curriculum.ts';

const ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');

// Strictly allowlisted textbook PDFs mapped by TextbookId
const ALLOWED_PDFS: Record<TextbookId, string> = {
  grade9: TEXTBOOKS.grade9.pdfFileName,
  grade10: TEXTBOOKS.grade10.pdfFileName,
  grade11: TEXTBOOKS.grade11.pdfFileName,
};

const pageCache = new Map<string, string>();
const pdfBufferCache = new Map<TextbookId, Uint8Array>();

async function loadPdfBytes(textbookId: TextbookId): Promise<Uint8Array> {
  const cached = pdfBufferCache.get(textbookId);
  if (cached) return cached;

  const fileName = ALLOWED_PDFS[textbookId];
  if (!fileName) {
    throw new Error('Անվավեր դասագրքի նույնացուցիչ։');
  }

  const safePath = path.resolve(ASSETS_DIR, path.basename(fileName));
  if (!safePath.startsWith(ASSETS_DIR)) {
    throw new Error('Անվտանգության սահմանափակում՝ ֆայլի ճանապարհը չի թույլատրվում։');
  }

  const buf = await fs.readFile(safePath);
  const bytes = new Uint8Array(buf);
  pdfBufferCache.set(textbookId, bytes);
  return bytes;
}

export async function extractTextbookPageText(
  textbookId: TextbookId,
  bookPage: number,
  includeNeighbor = false,
): Promise<{
  textbookId: TextbookId;
  bookPage: number;
  pdfPage: number;
  text: string;
}> {
  const book = TEXTBOOKS[textbookId];
  if (!book) {
    throw new Error('Դասագիրքը չի գտնվել։');
  }

  const clampedBookPage = Math.max(1, Math.min(book.totalPages, Math.round(bookPage)));
  const pdfPage = Math.max(1, Math.min(book.totalPages, clampedBookPage + book.pageOffset));
  const cacheKey = `${textbookId}:${pdfPage}:${includeNeighbor ? '2' : '1'}`;

  const cached = pageCache.get(cacheKey);
  if (cached !== undefined) {
    return {
      textbookId,
      bookPage: clampedBookPage,
      pdfPage,
      text: cached,
    };
  }

  try {
    const data = await loadPdfBytes(textbookId);
    const loadingTask = getDocument({
      data: data.slice(),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const doc = await loadingTask.promise;

    const pagesToRead = [pdfPage];
    if (includeNeighbor && pdfPage + 1 <= doc.numPages) {
      pagesToRead.push(pdfPage + 1);
    }

    const chunks: string[] = [];
    for (const pNum of pagesToRead) {
      const page = await doc.getPage(pNum);
      const content = await page.getTextContent();
      const line = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) {
        chunks.push(line);
      }
    }

    try {
      await loadingTask.destroy();
    } catch {
      // Ignore secondary cleanup errors
    }

    const combined = chunks.join('\n\n').slice(0, 4200);
    pageCache.set(cacheKey, combined);

    return {
      textbookId,
      bookPage: clampedBookPage,
      pdfPage,
      text: combined,
    };
  } catch (err) {
    console.error('[pdfExtractor] Failed to extract page:', err);
    return {
      textbookId,
      bookPage: clampedBookPage,
      pdfPage,
      text: '',
    };
  }
}
