import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, FileText, X } from 'lucide-react';
import { TEXTBOOKS, getTextbookPdfPageUrl } from '../data/curriculum';
import type { TextbookId } from '../types/curriculum';
import { fetchTextbookExcerpt } from '../services/api';

export interface PdfViewerTarget {
  textbookId: TextbookId;
  bookPage: number;
  topicTitle?: string;
}

interface PdfViewerModalProps {
  target: PdfViewerTarget | null;
  onClose: () => void;
}

export function PdfViewerModal({ target, onClose }: PdfViewerModalProps) {
  const [activePage, setActivePage] = useState<number>(target?.bookPage ?? 1);
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>('pdf');
  const [excerptText, setExcerptText] = useState<string>('');
  const [loadingText, setLoadingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setActivePage(target.bookPage);
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    let active = true;
    setLoadingText(true);
    setTextError(null);
    setExcerptText('');

    fetchTextbookExcerpt(target.textbookId, activePage)
      .then((res) => {
        if (!active) return;
        setExcerptText(res.text);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setTextError(err instanceof Error ? err.message : 'Տեքստը բեռնել չհաջողվեց։');
      })
      .finally(() => {
        if (active) setLoadingText(false);
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [target, activePage, onClose]);

  if (!target) return null;

  const book = TEXTBOOKS[target.textbookId];
  const pdfUrl = getTextbookPdfPageUrl(target.textbookId, activePage);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ufar-navy/60 p-3 sm:p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-modal-title"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-hairline bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2
              id="pdf-modal-title"
              className="truncate text-base font-semibold text-ufar-navy sm:text-lg"
            >
              {book.shortTitle} · էջ <span className="tabular-nums">{activePage}</span>
            </h2>
            {target.topicTitle && (
              <p className="truncate text-xs text-ink-muted">{target.topicTitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-md border border-hairline bg-surface p-0.5">
              <button
                type="button"
                disabled={activePage <= 1}
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                className="min-h-9 rounded px-2.5 text-xs font-medium text-ufar-navy hover:bg-canvas disabled:opacity-40"
              >
                Նախորդ էջ
              </button>
              <span className="px-2 font-mono text-xs text-ink-muted tabular-nums">
                {activePage}/{book.totalPages}
              </span>
              <button
                type="button"
                disabled={activePage >= book.totalPages}
                onClick={() => setActivePage((p) => Math.min(book.totalPages, p + 1))}
                className="min-h-9 rounded px-2.5 text-xs font-medium text-ufar-navy hover:bg-canvas disabled:opacity-40"
              >
                Հաջորդ էջ
              </button>
            </div>

            <div className="inline-flex rounded-md border border-hairline bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-medium transition-colors ${
                  viewMode === 'pdf'
                    ? 'bg-ufar-navy text-white'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                PDF էջ
              </button>
              <button
                type="button"
                onClick={() => setViewMode('text')}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-medium transition-colors ${
                  viewMode === 'text'
                    ? 'bg-ufar-navy text-white'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Տեքստային տարբերակ
              </button>
            </div>

            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 text-xs font-medium text-ufar-navy hover:bg-canvas"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Նոր պատուհանում</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Փակել դասագրքի էջը"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-hairline bg-surface text-ink-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden bg-canvas">
          {viewMode === 'pdf' ? (
            <iframe
              key={pdfUrl}
              src={pdfUrl}
              title={`${book.shortTitle} էջ ${activePage}`}
              className="h-full w-full border-0"
            />
          ) : (
            <div className="h-full overflow-y-auto px-5 py-6 sm:px-10">
              <div className="mx-auto max-w-3xl rounded-lg border border-hairline bg-surface p-6">
                <p className="mb-3 text-xs font-medium text-ink-muted">
                  {book.fullTitle} · {book.authors} · Էջ {activePage}
                </p>
                {loadingText ? (
                  <p className="text-sm text-ink-muted">Բեռնվում է դասագրքի էջի տեքստը...</p>
                ) : textError ? (
                  <p className="text-sm text-ufar-crimson">{textError}</p>
                ) : excerptText ? (
                  <p className="whitespace-pre-line text-sm leading-7 text-ink">{excerptText}</p>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Այս էջից տեքստային հատվածը հասանելի չէ։ Կարող եք դիտել բնօրինակ PDF տարբերակը։
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
