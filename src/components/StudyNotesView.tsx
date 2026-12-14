import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Lightbulb, Search } from 'lucide-react';
import {
  CHAPTERS,
  EXCLUDED_SCOPE_NOTES,
  LESSON_NOTES,
  TEXTBOOKS,
  TEXTBOOK_LIST,
} from '../data/curriculum';
import type { TextbookId } from '../types/curriculum';
import type { PdfViewerTarget } from './PdfViewerModal';

interface StudyNotesViewProps {
  onPracticeChapter: (chapterId: string, textbookId: TextbookId) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

export function StudyNotesView({
  onPracticeChapter,
  onOpenPdf,
}: StudyNotesViewProps) {
  const [selectedTextbook, setSelectedTextbook] = useState<'all' | TextbookId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LESSON_NOTES.filter((note) => {
      if (selectedTextbook !== 'all' && note.textbookId !== selectedTextbook) {
        return false;
      }
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.summary.toLowerCase().includes(q) ||
        note.keyPoints.some((kp) => kp.toLowerCase().includes(q)) ||
        note.keyTerms.some(
          (kt) =>
            kt.term.toLowerCase().includes(q) || kt.definition.toLowerCase().includes(q),
        )
      );
    });
  }, [selectedTextbook, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
            Կոնսպեկտների գրադարան
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
            Դասերի տեսական ամփոփումներ և դասագրքերի էջեր
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Յուրաքանչյուր կոնսպեկտ ներառում է առանցքային փաստերը, եզրույթները, UFAR-ի քննական
            շեշտադրումները և ուղիղ հղումը դասագրքի համապատասխան PDF էջին։
          </p>
        </div>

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
            placeholder="Որոնել թեմա, եզրույթ կամ մտածող..."
            className="min-h-11 w-full rounded-md border border-hairline bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ufar-navy focus:outline-none"
          />
        </div>
      </section>

      {/* Textbook Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTextbook('all')}
            className={`min-h-10 rounded-md border px-4 text-xs font-semibold transition-colors ${
              selectedTextbook === 'all'
                ? 'border-ufar-navy bg-ufar-navy text-white'
                : 'border-hairline bg-surface text-ink-muted hover:text-ufar-navy'
            }`}
          >
            Բոլոր 3 դասագրքերը ({LESSON_NOTES.length})
          </button>
          {TEXTBOOK_LIST.map((book) => {
            const count = LESSON_NOTES.filter((n) => n.textbookId === book.id).length;
            const active = selectedTextbook === book.id;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => setSelectedTextbook(book.id)}
                className={`min-h-10 rounded-md border px-4 text-xs font-semibold transition-colors ${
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
          Ցուցադրվում է {filteredNotes.length} կոնսպեկտ
        </span>
      </div>

      {selectedTextbook === 'all' ? (
        <p className="rounded-md border border-hairline bg-canvas px-4 py-2.5 text-xs leading-5 text-ink-muted">
          Ըստ UFAR-ի քննական ծրագրի՝ բացառված են 10-րդ դասարանի 3-րդ և 4-րդ թեմաները, ինչպես նաև 11-րդ դասարանի 2-րդ թեման։
        </p>
      ) : EXCLUDED_SCOPE_NOTES[selectedTextbook] ? (
        <p className="rounded-md border border-hairline bg-canvas px-4 py-2.5 text-xs leading-5 text-ink-muted">
          {EXCLUDED_SCOPE_NOTES[selectedTextbook]}
        </p>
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

            return (
              <article
                key={note.id}
                className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-6"
              >
                <div>
                  {/* Unboxed inline metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      <strong className="font-semibold text-ufar-navy">{book.shortTitle}</strong> ·{' '}
                      {chapter ? chapter.number : note.code} · {note.code}
                    </span>
                    <span className="font-semibold text-ufar-navy tabular-nums">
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
                </div>

                {/* Direct Actions: Open Exact PDF Page & Practice Chapter */}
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
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-ufar-navy/30 bg-canvas px-3.5 text-xs font-semibold text-ufar-navy transition-colors hover:bg-ufar-navy hover:text-white"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Բացել դասագրքի էջ {note.pageStart}-ը (PDF)
                  </button>

                  <button
                    type="button"
                    onClick={() => onPracticeChapter(note.chapterId, note.textbookId)}
                    className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-ufar-navy hover:underline"
                  >
                    Մարզվել գլխի հարցերով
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
