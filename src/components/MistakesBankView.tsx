import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { TEXTBOOKS, getChapterById } from '../data/curriculum';
import { getActiveMistakes } from '../lib/progressStats';
import type {
  AiStudyGuidanceResult,
  StudentProfile,
  TextbookId,
  UserAnswerValue,
} from '../types/curriculum';
import {
  markMistakeResolved,
  requestAiStudyGuidance,
  submitPracticeAnswer,
} from '../services/api';
import { QuestionCard } from './QuestionCard';
import type { PdfViewerTarget } from './PdfViewerModal';

interface MistakesBankViewProps {
  profile: StudentProfile;
  onProfileUpdate: (profile: StudentProfile) => void;
  onPracticeChapter: (chapterId: string, textbookId: TextbookId) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

export function MistakesBankView({
  profile,
  onProfileUpdate,
  onPracticeChapter,
  onOpenPdf,
}: MistakesBankViewProps) {
  const [filterTextbook, setFilterTextbook] = useState<'all' | TextbookId>('all');
  const [retakeActive, setRetakeActive] = useState(false);
  const [retakeIds, setRetakeIds] = useState<string[]>([]);
  const [retakeIndex, setRetakeIndex] = useState(0);
  const [retakeSubmitted, setRetakeSubmitted] = useState<Record<string, UserAnswerValue>>({});
  const [guidance, setGuidance] = useState<AiStudyGuidanceResult | null>(null);
  const [guidanceLoading, setGuidanceLoading] = useState(false);
  const [guidanceError, setGuidanceError] = useState<string | null>(null);

  const activeMistakes = useMemo(() => getActiveMistakes(profile), [profile]);
  const resolvedCount = useMemo(
    () => Object.values(profile.mistakes).filter((m) => m.resolved).length,
    [profile.mistakes],
  );

  const filteredMistakes = useMemo(
    () =>
      filterTextbook === 'all'
        ? activeMistakes
        : activeMistakes.filter((m) => m.questionSnapshot.textbookId === filterTextbook),
    [activeMistakes, filterTextbook],
  );

  const startRetakeSession = (ids: string[]) => {
    if (ids.length === 0) return;
    setRetakeIds(ids);
    setRetakeIndex(0);
    setRetakeSubmitted({});
    setRetakeActive(true);
  };

  const handleRetakeSubmit = async (questionId: string, answer: UserAnswerValue) => {
    const res = await submitPracticeAnswer({
      questionId,
      answer,
      fromMistakesReview: true,
    });
    setRetakeSubmitted((prev) => ({ ...prev, [questionId]: answer }));
    onProfileUpdate(res.profile);
  };

  const handleManualResolve = async (questionId: string) => {
    const res = await markMistakeResolved(questionId);
    onProfileUpdate(res.profile);
  };

  const handleRequestGuidance = async () => {
    setGuidanceLoading(true);
    setGuidanceError(null);
    try {
      const res = await requestAiStudyGuidance();
      setGuidance(res.guidance);
    } catch (err: unknown) {
      setGuidanceError(
        err instanceof Error
          ? err.message
          : 'Անհատական տեսական ուղղորդումը ստանալ չհաջողվեց։',
      );
    } finally {
      setGuidanceLoading(false);
    }
  };

  // Interactive Retake Mode
  if (retakeActive && retakeIds.length > 0) {
    const safeIdx = Math.min(retakeIndex, retakeIds.length - 1);
    const currentId = retakeIds[safeIdx];
    const currentRecord = profile.mistakes[currentId];

    if (!currentRecord) {
      setRetakeActive(false);
      return null;
    }

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
              Սխալների կրկնություն
            </p>
            <h1 className="mt-1 font-editorial text-2xl font-bold text-ufar-navy">
              Հարց {safeIdx + 1} / {retakeIds.length}
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Ճիշտ պատասխանելու դեպքում հարցն ավտոմատ կհամարվի ամրապնդված և կհեռացվի ակտիվ
              սխալների ցանկից։
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRetakeActive(false)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-hairline bg-surface px-4 text-xs font-semibold text-ufar-navy hover:bg-canvas"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Վերադառնալ ցանկին
          </button>
        </div>

        <QuestionCard
          key={currentRecord.questionId}
          question={currentRecord.questionSnapshot}
          questionNumberLabel={`Սխալված է ${currentRecord.wrongCount} անգամ`}
          mode="practice"
          value={retakeSubmitted[currentRecord.questionId]}
          submitted={Boolean(retakeSubmitted[currentRecord.questionId])}
          onSubmitAnswer={(ans) => handleRetakeSubmit(currentRecord.questionId, ans)}
          onOpenPdf={onOpenPdf}
        />

        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={safeIdx === 0}
            onClick={() => setRetakeIndex((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline bg-surface px-4 text-sm font-medium text-ufar-navy disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Նախորդը
          </button>

          {safeIdx < retakeIds.length - 1 ? (
            <button
              type="button"
              onClick={() => setRetakeIndex((i) => Math.min(retakeIds.length - 1, i + 1))}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-4 text-sm font-medium text-white"
            >
              Հաջորդ սխալը
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setRetakeActive(false)}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white"
            >
              Ավարտել կրկնությունը
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
            Սխալների բանկ
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
            Բաց թողնված հարցերի վերլուծություն և ամրապնդում
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted tabular-nums">
            Ակտիվ սխալներ՝ <strong className="font-mono text-ufar-crimson">{activeMistakes.length}</strong>{' '}
            · Արդեն ուղղված և ամրապնդված՝{' '}
            <strong className="font-mono text-emerald-800">{resolvedCount}</strong>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {activeMistakes.length > 0 && (
            <>
              <button
                type="button"
                disabled={guidanceLoading}
                onClick={handleRequestGuidance}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-ufar-navy/30 bg-surface px-4 text-sm font-semibold text-ufar-navy hover:bg-canvas disabled:opacity-60"
              >
                {guidanceLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Վերլուծվում է...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-ufar-crimson" aria-hidden="true" />
                    Անհատական ուղղորդում (Gemini AI)
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => startRetakeSession(filteredMistakes.map((m) => m.questionId))}
                disabled={filteredMistakes.length === 0}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white hover:bg-ufar-navy-hover disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Անցնել սխալների վրայով ({filteredMistakes.length})
              </button>
            </>
          )}
        </div>
      </section>

      {/* Personalized Gemini Guidance Panel */}
      {guidanceError && (
        <div
          role="alert"
          className="rounded-md border border-ufar-crimson/30 bg-red-50/70 px-4 py-3 text-sm text-ufar-crimson"
        >
          {guidanceError}
        </div>
      )}

      {guidance && (
        <section className="rounded-lg border border-ufar-navy/25 bg-surface p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-ufar-navy">
            <Sparkles className="h-4 w-4 text-ufar-crimson" aria-hidden="true" />
            <span>Gemini AI անհատական տեսական ուղղորդում</span>
          </div>
          <p className="mt-2.5 text-sm leading-6 text-ink">{guidance.summary}</p>

          {guidance.priorityTopics.length > 0 && (
            <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
              {guidance.priorityTopics.map((topic, i) => {
                const ch = getChapterById(topic.chapterId);
                return (
                  <div
                    key={`${topic.chapterId}-${i}`}
                    className="rounded-md border border-hairline bg-canvas p-4"
                  >
                    <p className="text-xs font-medium text-ink-muted">
                      {topic.textbookTitle} · էջ {topic.pageNumber}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-ufar-navy">
                      {topic.topicTitle}
                    </p>
                    <p className="mt-1.5 text-xs leading-5 text-ink-muted">{topic.advice}</p>
                    {ch && (
                      <button
                        type="button"
                        onClick={() => onPracticeChapter(ch.id, ch.textbookId)}
                        className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-ufar-navy hover:underline"
                      >
                        Մարզվել այս գլխից
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {guidance.actionPlan.length > 0 && (
            <div className="mt-5 border-t border-hairline pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ufar-navy">
                Գործողությունների առաջարկվող պլան
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink">
                {guidance.actionPlan.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {/* Filter Tabs */}
      {activeMistakes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `Բոլորը (${activeMistakes.length})` },
              { id: 'grade9', label: '9-րդ դասարան' },
              { id: 'grade10', label: '10-րդ դասարան' },
              { id: 'grade11', label: '11-րդ դասարան' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTextbook(tab.id)}
              className={`min-h-9 rounded-md border px-3.5 text-xs font-semibold transition-colors ${
                filterTextbook === tab.id
                  ? 'border-ufar-navy bg-ufar-navy text-white'
                  : 'border-hairline bg-surface text-ink-muted hover:text-ufar-navy'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Mistakes List or Empty State */}
      {filteredMistakes.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
          <h2 className="mt-3 font-editorial text-xl font-bold text-ufar-navy">
            {activeMistakes.length === 0
              ? 'Սխալների բանկը դատարկ է'
              : 'Ընտրված դասագրքից ակտիվ սխալներ չկան'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-muted">
            Երբ գլուխ առ գլուխ պրակտիկայում կամ փորձնական քննության ժամանակ սխալվեք որևէ հարցում,
            այն ավտոմատ կհավաքվի այստեղ՝ հետագա կրկնության համար։
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredMistakes.map((record) => {
            const q = record.questionSnapshot;
            const book = TEXTBOOKS[q.textbookId];
            const chapter = getChapterById(q.chapterId);

            return (
              <li
                key={record.questionId}
                className="rounded-lg border border-hairline bg-surface p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    {book.shortTitle} · {chapter ? `${chapter.number}. ${chapter.title}` : q.topicTitle}{' '}
                    · էջ {q.pageNumber}
                  </span>
                  <span className="text-xs font-semibold text-ufar-crimson tabular-nums">
                    Սխալվել է {record.wrongCount} անգամ
                  </span>
                </div>

                <p className="mt-2.5 text-sm font-semibold leading-6 text-ink">{q.prompt}</p>
                <p className="mt-2 text-xs leading-5 text-ink-muted">{q.explanation}</p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPdf({
                        textbookId: q.textbookId,
                        bookPage: q.pageNumber,
                        topicTitle: chapter ? `${chapter.number}. ${chapter.title}` : q.topicTitle,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-ufar-navy hover:underline"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Դասագրքի էջ {q.pageNumber}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleManualResolve(record.questionId)}
                      className="min-h-9 rounded-md border border-hairline px-3 text-xs font-medium text-ink-muted hover:text-emerald-800"
                    >
                      Նշել որպես ամրապնդված
                    </button>
                    <button
                      type="button"
                      onClick={() => startRetakeSession([record.questionId])}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ufar-navy px-3.5 text-xs font-semibold text-white hover:bg-ufar-navy-hover"
                    >
                      Լուծել կրկին
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
