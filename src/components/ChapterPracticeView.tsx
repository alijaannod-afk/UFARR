import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  CHAPTERS,
  EXCLUDED_SCOPE_NOTES,
  TEXTBOOKS,
  TEXTBOOK_LIST,
  getChaptersByTextbook,
} from '../data/curriculum';
import { getQuestionsByChapter } from '../data/questions';
import type {
  ExamSection,
  StudentProfile,
  TextbookId,
  UserAnswerValue,
} from '../types/curriculum';
import { generateAiChapterQuestion, submitPracticeAnswer } from '../services/api';
import { QuestionCard } from './QuestionCard';
import type { PdfViewerTarget } from './PdfViewerModal';

interface ChapterPracticeViewProps {
  profile: StudentProfile;
  initialTextbookId?: TextbookId;
  initialChapterId?: string;
  onProfileUpdate: (profile: StudentProfile) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

export function ChapterPracticeView({
  profile,
  initialTextbookId = 'grade9',
  initialChapterId,
  onProfileUpdate,
  onOpenPdf,
}: ChapterPracticeViewProps) {
  const [selectedTextbook, setSelectedTextbook] = useState<TextbookId>(initialTextbookId);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    initialChapterId ?? getChaptersByTextbook(initialTextbookId)[0]?.id ?? CHAPTERS[0].id,
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sectionFilter, setSectionFilter] = useState<'all' | ExamSection>('all');
  const [submittedMap, setSubmittedMap] = useState<Record<string, UserAnswerValue>>({});
  const [aiSection, setAiSection] = useState<ExamSection>(1);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiGenNotice, setAiGenNotice] = useState<string | null>(null);

  const textbookChapters = useMemo(
    () => getChaptersByTextbook(selectedTextbook),
    [selectedTextbook],
  );

  const activeChapter =
    CHAPTERS.find((c) => c.id === selectedChapterId) ?? textbookChapters[0] ?? CHAPTERS[0];

  const allChapterQuestions = useMemo(
    () => getQuestionsByChapter(activeChapter.id, profile.aiGeneratedQuestions),
    [activeChapter.id, profile.aiGeneratedQuestions],
  );

  const sectionCounts = useMemo(() => {
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    for (const q of allChapterQuestions) {
      if (q.section === 1) s1 += 1;
      else if (q.section === 2) s2 += 1;
      else s3 += 1;
    }
    return { all: allChapterQuestions.length, 1: s1, 2: s2, 3: s3 };
  }, [allChapterQuestions]);

  const chapterQuestions = useMemo(
    () =>
      sectionFilter === 'all'
        ? allChapterQuestions
        : allChapterQuestions.filter((q) => q.section === sectionFilter),
    [allChapterQuestions, sectionFilter],
  );

  const safeIndex = Math.min(currentIndex, Math.max(0, chapterQuestions.length - 1));
  const activeQuestion = chapterQuestions[safeIndex];

  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(chapterQuestions.length / PAGE_SIZE));
  const currentPage = Math.floor(safeIndex / PAGE_SIZE);
  const pageStartIdx = currentPage * PAGE_SIZE;
  const pageEndIdx = Math.min(chapterQuestions.length, pageStartIdx + PAGE_SIZE);
  const visibleStepperQuestions = chapterQuestions.slice(pageStartIdx, pageEndIdx);

  const handleSelectTextbook = (tbId: TextbookId) => {
    setSelectedTextbook(tbId);
    const firstCh = getChaptersByTextbook(tbId)[0];
    if (firstCh) {
      setSelectedChapterId(firstCh.id);
      setSectionFilter('all');
      setCurrentIndex(0);
      setAiGenError(null);
      setAiGenNotice(null);
    }
  };

  const handleSelectChapter = (chapterId: string) => {
    setSelectedChapterId(chapterId);
    setSectionFilter('all');
    setCurrentIndex(0);
    setAiGenError(null);
    setAiGenNotice(null);
  };

  const handleSelectSectionFilter = (nextFilter: 'all' | ExamSection) => {
    setSectionFilter(nextFilter);
    setCurrentIndex(0);
  };

  const handlePracticeSubmit = async (answer: UserAnswerValue) => {
    if (!activeQuestion) return;
    const res = await submitPracticeAnswer({
      questionId: activeQuestion.id,
      answer,
    });
    setSubmittedMap((prev) => ({ ...prev, [activeQuestion.id]: answer }));
    onProfileUpdate(res.profile);
  };

  const handleGenerateNewQuestion = async () => {
    setGeneratingAi(true);
    setAiGenError(null);
    setAiGenNotice(null);
    try {
      const res = await generateAiChapterQuestion({
        chapterId: activeChapter.id,
        preferredSection: aiSection,
      });
      onProfileUpdate(res.profile);
      const updatedList = getQuestionsByChapter(
        activeChapter.id,
        res.profile.aiGeneratedQuestions,
      );
      setSectionFilter('all');
      const newIdx = updatedList.findIndex((q) => q.id === res.question.id);
      if (newIdx >= 0) {
        setCurrentIndex(newIdx);
      }
      setAiGenNotice('Ստեղծվեց նոր, չկրկնվող հարց այս գլխի համար և պահպանվեց Ձեր բանկում։');
    } catch (err: unknown) {
      setAiGenError(
        err instanceof Error
          ? err.message
          : 'Gemini AI-ի միջոցով նոր հարց գեներացնել չհաջողվեց։',
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const activeBook = TEXTBOOKS[activeChapter.textbookId];
  const chapterProg = profile.chapterProgress[activeChapter.id];
  const answeredCount = chapterProg?.answeredIds.length ?? 0;
  const correctCount = chapterProg?.correctIds.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Minimal Header & Textbook Switcher */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 lg:flex-row lg:items-center">
        <h1 className="font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
          Գլուխ առ գլուխ
        </h1>

        <div
          role="tablist"
          aria-label="Ընտրել դասագիրքը"
          className="inline-flex flex-wrap rounded-lg border border-hairline bg-surface p-1"
        >
          {TEXTBOOK_LIST.map((book) => {
            const selected = book.id === selectedTextbook;
            return (
              <button
                key={book.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectTextbook(book.id)}
                className={`min-h-10 rounded-md px-5 text-sm font-semibold transition-colors whitespace-nowrap ${
                  selected
                    ? 'bg-ufar-navy text-white'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                {book.grade}-րդ դասարան
              </button>
            );
          })}
        </div>
      </section>

      {/* Wider Layout: Compact Chapter Sidebar + Wide Question Stage */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Chapter List */}
        <aside className="space-y-2.5 lg:col-span-3" aria-label="Գլուխների ցանկ">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-ink-muted">
              {TEXTBOOKS[selectedTextbook].shortTitle}
            </span>
            <span className="text-xs font-medium text-ink-muted tabular-nums">
              {textbookChapters.length} թեմա
            </span>
          </div>

          {textbookChapters.map((ch) => {
            const isSelected = ch.id === activeChapter.id;
            const chQuestions = getQuestionsByChapter(ch.id, profile.aiGeneratedQuestions);
            const prog = profile.chapterProgress[ch.id];
            const ans = prog?.answeredIds.length ?? 0;
            const cor = prog?.correctIds.length ?? 0;
            const isDone =
              chQuestions.length > 0 &&
              ans >= chQuestions.length &&
              cor >= Math.ceil(chQuestions.length * 0.6);

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleSelectChapter(ch.id)}
                className={`w-full rounded-lg border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-ufar-navy bg-surface ring-1 ring-ufar-navy'
                    : 'border-hairline bg-surface/70 hover:border-ufar-navy/40 hover:bg-surface'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-ufar-crimson tabular-nums">
                    {ch.number} · էջ {ch.pageStart}–{ch.pageEnd}
                  </span>
                  {isDone && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-700"
                      aria-label="Ավարտված գլուխ"
                    />
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold leading-snug text-ufar-navy">
                  {ch.title}
                </p>
                <p className="mt-2 text-xs text-ink-muted tabular-nums">
                  {ans}/{chQuestions.length} · {cor} ճիշտ
                </p>
              </button>
            );
          })}

          {EXCLUDED_SCOPE_NOTES[selectedTextbook] && (
            <p className="rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-xs leading-5 text-ink-muted">
              {EXCLUDED_SCOPE_NOTES[selectedTextbook]}
            </p>
          )}
        </aside>

        {/* Active Practice Stage */}
        <section className="space-y-5 lg:col-span-9">
          {/* Minimal Chapter Bar & AI Generator */}
          <div className="rounded-xl border border-hairline bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-editorial text-xl font-bold text-ufar-navy">
                  {activeChapter.number} · {activeChapter.title}
                </h2>
                <p className="mt-1 text-xs text-ink-muted tabular-nums">
                  {activeBook.shortTitle} · էջ {activeChapter.pageStart}–{activeChapter.pageEnd} ·{' '}
                  {answeredCount}/{allChapterQuestions.length} պատասխանված · {correctCount} ճիշտ
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onOpenPdf({
                    textbookId: activeChapter.textbookId,
                    bookPage: activeChapter.pageStart,
                    topicTitle: `${activeChapter.number}. ${activeChapter.title}`,
                  })
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-4 text-xs font-semibold text-ufar-navy hover:border-ufar-navy/40 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                PDF
              </button>
            </div>

            {/* Compact Question Generator Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <div className="flex items-center gap-2">
                <label htmlFor="ai-section-select" className="sr-only">
                  Նոր հարցի տիպը
                </label>
                <select
                  id="ai-section-select"
                  value={aiSection}
                  onChange={(e) => setAiSection(Number(e.target.value) as ExamSection)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-xs font-medium text-ufar-navy"
                >
                  <option value={1}>1-ին հատված · 1 միավոր</option>
                  <option value={2}>2-րդ հատված · 2 միավոր</option>
                  <option value={3}>3-րդ հատված · 4 միավոր</option>
                </select>
              </div>

              <button
                type="button"
                disabled={generatingAi}
                onClick={handleGenerateNewQuestion}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-ufar-navy px-4 text-xs font-semibold text-white transition-colors hover:bg-ufar-navy-hover disabled:opacity-60 whitespace-nowrap"
              >
                {generatingAi ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Ստեղծվում է...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Գեներացնել նոր հարց (Gemini AI)
                  </>
                )}
              </button>
            </div>

            {aiGenNotice && (
              <p className="mt-3 text-xs font-medium text-emerald-700">{aiGenNotice}</p>
            )}
            {aiGenError && (
              <p role="alert" className="mt-3 text-xs font-medium text-ufar-crimson">
                {aiGenError}
              </p>
            )}
          </div>

          {/* Section Filter & Paginated Question Stepper Palette */}
          {allChapterQuestions.length > 0 && (
            <div className="space-y-3">
              {allChapterQuestions.length > 10 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="group"
                    aria-label="Ֆիլտրել ըստ քննական հատվածի"
                    className="inline-flex flex-wrap rounded-lg border border-hairline bg-surface p-1"
                  >
                    {(
                      [
                        { id: 'all' as const, label: 'Բոլորը', count: sectionCounts.all },
                        { id: 1 as const, label: '1-ին հատված (1 մ)', count: sectionCounts[1] },
                        { id: 2 as const, label: '2-րդ հատված (2 մ)', count: sectionCounts[2] },
                        { id: 3 as const, label: '3-րդ հատված (4 մ)', count: sectionCounts[3] },
                      ] as const
                    )
                      .filter((tab) => tab.id === 'all' || tab.count > 0)
                      .map((tab) => {
                        const isActive = sectionFilter === tab.id;
                        return (
                          <button
                            key={String(tab.id)}
                            type="button"
                            onClick={() => handleSelectSectionFilter(tab.id)}
                            className={`min-h-9 rounded-md px-3 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                              isActive
                                ? 'bg-ufar-navy text-white'
                                : 'text-ink-muted hover:text-ufar-navy'
                            }`}
                          >
                            {tab.label} ({tab.count})
                          </button>
                        );
                      })}
                  </div>

                  {totalPages > 1 && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-ink-muted tabular-nums">
                      <button
                        type="button"
                        aria-label="Նախորդ հարցերի խումբը"
                        disabled={currentPage === 0}
                        onClick={() => setCurrentIndex(Math.max(0, (currentPage - 1) * PAGE_SIZE))}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-surface text-ufar-navy hover:border-ufar-navy/40 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-24 text-center font-mono font-semibold text-ufar-navy">
                        {pageStartIdx + 1}–{pageEndIdx} / {chapterQuestions.length}
                      </span>
                      <button
                        type="button"
                        aria-label="Հաջորդ հարցերի խումբը"
                        disabled={currentPage >= totalPages - 1}
                        onClick={() =>
                          setCurrentIndex(
                            Math.min(chapterQuestions.length - 1, (currentPage + 1) * PAGE_SIZE),
                          )
                        }
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-surface text-ufar-navy hover:border-ufar-navy/40 disabled:opacity-40"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5" aria-label="Գլխի հարցերի համարներ">
                {visibleStepperQuestions.map((q, offset) => {
                  const idx = pageStartIdx + offset;
                  const isCurrent = idx === safeIndex;
                  const isCorrectPreviously = chapterProg?.correctIds.includes(q.id);
                  const isAnsweredPreviously = chapterProg?.answeredIds.includes(q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`h-9 min-w-9 rounded-md border px-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                        isCurrent
                          ? 'border-ufar-navy bg-ufar-navy text-white'
                          : isCorrectPreviously
                            ? 'border-emerald-700/40 bg-emerald-50 text-emerald-900'
                            : isAnsweredPreviously
                              ? 'border-ufar-crimson/40 bg-red-50 text-ufar-crimson'
                              : 'border-hairline bg-surface text-ink-muted hover:border-ufar-navy/40'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Question Card */}
          {activeQuestion ? (
            <>
              <QuestionCard
                key={activeQuestion.id}
                question={activeQuestion}
                questionNumberLabel={`Հարց ${safeIndex + 1} / ${chapterQuestions.length}`}
                mode="practice"
                value={submittedMap[activeQuestion.id]}
                submitted={Boolean(submittedMap[activeQuestion.id])}
                onSubmitAnswer={handlePracticeSubmit}
                onOpenPdf={onOpenPdf}
              />

              {/* Prev / Next Navigation */}
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline bg-surface px-4 text-sm font-medium text-ufar-navy hover:bg-canvas disabled:opacity-40"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Նախորդ հարցը
                </button>

                <button
                  type="button"
                  disabled={safeIndex >= chapterQuestions.length - 1}
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(chapterQuestions.length - 1, i + 1))
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-4 text-sm font-medium text-white hover:bg-ufar-navy-hover disabled:opacity-40"
                >
                  Հաջորդ հարցը
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
              <p className="text-sm text-ink-muted">
                Այս գլխի համար հարցեր չեն գտնվել։ Կարող եք ստեղծել նոր հարց Gemini AI-ի միջոցով։
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
