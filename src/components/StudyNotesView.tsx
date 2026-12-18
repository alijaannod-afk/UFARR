import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, ChevronDown, ChevronUp, Lightbulb, Search } from 'lucide-react';
import {
  CHAPTERS,
  EXCLUDED_SCOPE_NOTES,
  LESSON_NOTES,
  TEXTBOOKS,
  TEXTBOOK_LIST,
} from '../data/curriculum';
import type { LessonNote, TextbookId } from '../types/curriculum';
import type { PdfViewerTarget } from './PdfViewerModal';

interface StudyNotesViewProps {
  onPracticeChapter: (chapterId: string, textbookId: TextbookId) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

function matchesDetailedSections(note: LessonNote, query: string): boolean {
  if (!note.detailedSections?.length) return false;
  return note.detailedSections.some(
    (sec) =>
      sec.heading.toLowerCase().includes(query) ||
      sec.paragraphs?.some((p) => p.toLowerCase().includes(query)) ||
      sec.items?.some((it) => it.toLowerCase().includes(query)) ||
      sec.table?.headers.some((h) => h.toLowerCase().includes(query)) ||
      sec.table?.rows.some((row) => row.some((cell) => cell.toLowerCase().includes(query))),
  );
}

export function StudyNotesView({
  onPracticeChapter,
  onOpenPdf,
}: StudyNotesViewProps) {
  const [selectedTextbook, setSelectedTextbook] = useState<'all' | TextbookId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredNotes = useMemo(() => {
    return LESSON_NOTES.filter((note) => {
      if (selectedTextbook !== 'all' && note.textbookId !== selectedTextbook) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        note.title.toLowerCase().includes(normalizedQuery) ||
        note.summary.toLowerCase().includes(normalizedQuery) ||
        note.keyPoints.some((kp) => kp.toLowerCase().includes(normalizedQuery)) ||
        note.keyTerms.some(
          (kt) =>
            kt.term.toLowerCase().includes(normalizedQuery) ||
            kt.definition.toLowerCase().includes(normalizedQuery),
        ) ||
        matchesDetailedSections(note, normalizedQuery)
      );
    });
  }, [selectedTextbook, normalizedQuery]);

  return (
    <div className="space-y-6">
      {/* Minimal Header & Search */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 lg:flex-row lg:items-center">
        <h1 className="font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
          Կոնսպեկտներ
        </h1>

        <div className="relative w-full lg:w-80">
          <label htmlFor="notes-search-input" className="sr-only">
            Որոնել կոնսպեկտներում և եզրույթներում
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            id="notes-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Որոնել թեմա կամ եզրույթ..."
            className="min-h-11 w-full rounded-lg border border-hairline bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ufar-navy focus:outline-none"
          />
        </div>
      </section>

      {/* Textbook Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTextbook('all')}
            className={`min-h-10 rounded-lg border px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedTextbook === 'all'
                ? 'border-ufar-navy bg-ufar-navy text-white'
                : 'border-hairline bg-surface text-ink-muted hover:text-ufar-navy'
            }`}
          >
            Բոլորը ({LESSON_NOTES.length})
          </button>
          {TEXTBOOK_LIST.map((book) => {
            const count = LESSON_NOTES.filter((n) => n.textbookId === book.id).length;
            const active = selectedTextbook === book.id;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => setSelectedTextbook(book.id)}
                className={`min-h-10 rounded-lg border px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-ufar-navy bg-ufar-navy text-white'
                    : 'border-hairline bg-surface text-ink-muted hover:text-ufar-navy'
                }`}
              >
                {book.grade}-րդ դասարան ({count})
              </button>
            );
          })}
        </div>

        <span className="text-xs font-medium text-ink-muted tabular-nums">
          {filteredNotes.length} կոնսպեկտ
        </span>
      </div>

      {selectedTextbook === 'all' ? (
        <p className="text-xs text-ink-muted">
          Քննական ծրագրից բացառված են 10-րդ դասարանի 3–4-րդ և 11-րդ դասարանի 2-րդ թեմաները։
        </p>
      ) : EXCLUDED_SCOPE_NOTES[selectedTextbook] ? (
        <p className="text-xs text-ink-muted">{EXCLUDED_SCOPE_NOTES[selectedTextbook]}</p>
      ) : null}

      {/* Study Notes Grid */}
      {filteredNotes.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
          <p className="text-sm text-ink-muted">
            «{searchQuery}» հարցմամբ կոնսպեկտներ չեն գտնվել։ Փորձեք այլ բառ կամ մաքրեք որոնումը։
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {filteredNotes.map((note) => {
            const book = TEXTBOOKS[note.textbookId];
            const chapter = CHAPTERS.find((c) => c.id === note.chapterId);
            const hasDetails = Boolean(note.detailedSections?.length);
            const autoExpanded =
              Boolean(normalizedQuery) && matchesDetailedSections(note, normalizedQuery);
            const isExpanded = hasDetails && (expandedIds.has(note.id) || autoExpanded);

            return (
              <article
                key={note.id}
                className={`flex flex-col justify-between rounded-xl border border-hairline bg-surface p-7 ${
                  isExpanded ? 'lg:col-span-2' : ''
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      <strong className="font-semibold text-ufar-navy">{book.shortTitle}</strong> ·{' '}
                      {chapter ? chapter.number : note.code}
                    </span>
                    <span className="font-mono font-semibold text-ufar-crimson tabular-nums">
                      էջ {note.pageStart}–{note.pageEnd}
                    </span>
                  </div>

                  <h2 className="mt-2 font-editorial text-xl font-bold leading-snug text-ufar-navy">
                    {note.title}
                  </h2>

                  <p className="mt-2.5 text-sm leading-6 text-ink">{note.summary}</p>

                  {/* Key Points */}
                  <div className="mt-4">
                    <h3 className="font-sans text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Հիմնական դրույթներ
                    </h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm leading-6 text-ink-muted">
                      {note.keyPoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Key Terms */}
                  {note.keyTerms.length > 0 && (
                    <div className="mt-4 border-t border-hairline pt-4">
                      <h3 className="font-sans text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Առանցքային եզրույթներ
                      </h3>
                      <dl className="mt-2 space-y-2">
                        {note.keyTerms.map((term, idx) => (
                          <div key={idx} className="text-xs leading-5">
                            <dt className="inline font-semibold text-ufar-navy">
                              {term.term} (էջ {term.page})՝{' '}
                            </dt>
                            <dd className="inline text-ink-muted">{term.definition}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {/* UFAR Exam Tip */}
                  <div className="mt-4 rounded-md border border-hairline bg-canvas p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ufar-crimson">
                      <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Քննական շեշտադրում
                    </p>
                    <p className="mt-1 text-xs leading-5 text-ink">{note.examTips}</p>
                  </div>

                  {/* Expandable Complete Study Guide */}
                  {hasDetails && (
                    <div className="mt-4 border-t border-hairline pt-4">
                      <button
                        type="button"
                        onClick={() => toggleExpanded(note.id)}
                        aria-expanded={isExpanded}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-ufar-navy/25 bg-canvas px-4 text-xs font-semibold text-ufar-navy transition-colors hover:bg-ufar-navy hover:text-white"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {note.detailedGuideLabel || 'Ամբողջական կոնսպեկտ'}
                      </button>

                      {isExpanded && note.detailedSections && (
                        <div className="mt-4 space-y-6 rounded-lg border border-hairline bg-canvas p-5">
                          {note.detailedSections.map((sec, sIdx) => (
                            <section key={sIdx} className="space-y-3">
                              <h3 className="font-editorial text-base font-bold text-ufar-navy">
                                {sec.heading}
                              </h3>
                              {sec.paragraphs?.map((p, pIdx) => (
                                <p key={pIdx} className="text-sm leading-6 text-ink">
                                  {p}
                                </p>
                              ))}
                              {sec.table && (
                                <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
                                  <table className="w-full border-collapse text-left text-xs leading-5">
                                    <thead>
                                      <tr className="border-b border-hairline bg-canvas">
                                        {sec.table.headers.map((h, hIdx) => (
                                          <th
                                            key={hIdx}
                                            className="px-3.5 py-2.5 font-semibold text-ufar-navy"
                                          >
                                            {h}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-hairline">
                                      {sec.table.rows.map((row, rIdx) => (
                                        <tr key={rIdx} className="align-top">
                                          {row.map((cell, cIdx) => (
                                            <td
                                              key={cIdx}
                                              className={`px-3.5 py-2.5 ${
                                                cIdx === 0
                                                  ? 'font-semibold text-ufar-navy'
                                                  : 'text-ink-muted'
                                              }`}
                                            >
                                              {cell}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                              {sec.items && (
                                <ul className="list-disc space-y-1.5 pl-4 text-sm leading-6 text-ink-muted">
                                  {sec.items.map((item, iIdx) => (
                                    <li key={iIdx}>{item}</li>
                                  ))}
                                </ul>
                              )}
                            </section>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPdf({
                        textbookId: note.textbookId,
                        bookPage: note.pageStart,
                        topicTitle: `${note.code} · ${note.title}`,
                      })
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-ufar-navy/30 bg-canvas px-4 text-xs font-semibold text-ufar-navy transition-colors hover:bg-ufar-navy hover:text-white"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    PDF · էջ {note.pageStart}
                  </button>

                  <button
                    type="button"
                    onClick={() => onPracticeChapter(note.chapterId, note.textbookId)}
                    className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-ufar-navy hover:text-ufar-crimson transition-colors"
                  >
                    Մարզվել
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
