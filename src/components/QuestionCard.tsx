import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { TEXTBOOKS, getChapterById } from '../data/curriculum';
import { gradeQuestion } from '../lib/examEngine';
import type {
  AiExplanationResult,
  ExamQuestion,
  UserAnswerValue,
} from '../types/curriculum';
import { requestAiExplanation } from '../services/api';
import type { PdfViewerTarget } from './PdfViewerModal';

interface QuestionCardProps {
  question: ExamQuestion;
  questionNumberLabel?: string;
  mode: 'practice' | 'exam' | 'review';
  value?: UserAnswerValue;
  submitted?: boolean;
  autoExplainOnWrong?: boolean;
  onChangeAnswer?: (answer: UserAnswerValue) => void;
  onSubmitAnswer?: (answer: UserAnswerValue) => Promise<void> | void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

const MATCH_KEYS: Array<'1' | '2' | '3' | '4'> = ['1', '2', '3', '4'];
const RIGHT_KEYS: Array<'ա' | 'բ' | 'գ' | 'դ'> = ['ա', 'բ', 'գ', 'դ'];

export function QuestionCard({
  question,
  questionNumberLabel,
  mode,
  value,
  submitted = false,
  autoExplainOnWrong = true,
  onChangeAnswer,
  onSubmitAnswer,
  onOpenPdf,
}: QuestionCardProps) {
  const [localAnswer, setLocalAnswer] = useState<UserAnswerValue | undefined>(value);
  const [aiResult, setAiResult] = useState<AiExplanationResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLocalAnswer(value);
  }, [value, question.id]);

  useEffect(() => {
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
  }, [question.id]);

  const currentAnswer = mode === 'exam' ? value : localAnswer;
  const grade = submitted ? gradeQuestion(question, currentAnswer) : null;
  const book = TEXTBOOKS[question.textbookId];
  const chapter = getChapterById(question.chapterId);

  const sectionLabel =
    question.section === 1
      ? '1-ին հատված · 1 միավոր'
      : question.section === 2
        ? '2-րդ հատված (վերլուծական) · 2 միավոր'
        : '3-րդ հատված (համապատասխանեցում) · 4 միավոր';

  const triggerAiExplanation = async (answerToExplain: UserAnswerValue | null) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAiExplanation({
        questionId: question.id,
        userAnswer: answerToExplain,
      });
      setAiResult(res.explanation);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Gemini AI բացատրությունը ստանալ չհաջողվեց։',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleMcqSelect = async (optionKey: 'ա' | 'բ' | 'գ' | 'դ') => {
    if (submitted && mode !== 'exam') return;
    const next: UserAnswerValue = { type: 'mcq', selected: optionKey };
    setLocalAnswer(next);
    onChangeAnswer?.(next);
  };

  const handleMatchingChange = (
    leftKey: '1' | '2' | '3' | '4',
    rightKey: '' | 'ա' | 'բ' | 'գ' | 'դ',
  ) => {
    if (submitted && mode !== 'exam') return;
    const prevPairs =
      currentAnswer?.type === 'matching' ? { ...currentAnswer.pairs } : {};
    if (!rightKey) {
      delete prevPairs[leftKey];
    } else {
      prevPairs[leftKey] = rightKey;
    }
    const next: UserAnswerValue = { type: 'matching', pairs: prevPairs };
    setLocalAnswer(next);
    onChangeAnswer?.(next);
  };

  const canSubmitPractice = (() => {
    if (!currentAnswer) return false;
    if (currentAnswer.type === 'mcq') return true;
    return MATCH_KEYS.every((k) => Boolean(currentAnswer.pairs[k]));
  })();

  const handleCheckPractice = async () => {
    if (!currentAnswer || !onSubmitAnswer || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitAnswer(currentAnswer);
      const result = gradeQuestion(question, currentAnswer);
      if (!result.isFullyCorrect && autoExplainOnWrong) {
        void triggerAiExplanation(currentAnswer);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article className="rounded-lg border border-hairline bg-surface p-5 sm:p-7">
      {/* Unboxed inline metadata line */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {questionNumberLabel && (
            <span className="font-semibold text-ufar-navy tabular-nums">
              {questionNumberLabel}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-medium text-ufar-navy">{sectionLabel}</span>
          {question.isAiGenerated && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-ufar-crimson">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Gemini AI հարց
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            onOpenPdf({
              textbookId: question.textbookId,
              bookPage: question.pageNumber,
              topicTitle: chapter ? `${chapter.number}. ${chapter.title}` : question.topicTitle,
            })
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ufar-navy underline-offset-4 hover:underline"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {book.shortTitle} · էջ {question.pageNumber}
          </span>
        </button>
      </div>

      {/* Question Prompt */}
      <h3 className="mt-4 font-sans text-base font-semibold leading-7 text-ink sm:text-[17px]">
        {question.prompt}
      </h3>

      {/* Interactive Options: MCQ */}
      {question.type === 'mcq' && (
        <div className="mt-5 space-y-2.5" role="radiogroup" aria-label="Պատասխանի տարբերակներ">
          {question.options.map((opt) => {
            const isSelected =
              currentAnswer?.type === 'mcq' && currentAnswer.selected === opt.key;
            const isCorrectOption = opt.key === question.correctOption;

            let stateClasses =
              'border-hairline bg-canvas/50 text-ink hover:border-ufar-navy/40 hover:bg-surface';
            if (submitted) {
              if (isCorrectOption) {
                stateClasses = 'border-emerald-700 bg-emerald-50/70 text-emerald-950';
              } else if (isSelected && !isCorrectOption) {
                stateClasses = 'border-ufar-crimson bg-red-50/70 text-red-950';
              } else {
                stateClasses = 'border-hairline bg-canvas/30 text-ink-muted';
              }
            } else if (isSelected) {
              stateClasses = 'border-ufar-navy bg-ufar-navy/5 text-ufar-navy ring-1 ring-ufar-navy';
            }

            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={submitted && mode !== 'exam'}
                onClick={() => handleMcqSelect(opt.key)}
                className={`flex min-h-12 w-full items-start justify-between gap-3 rounded-md border px-4 py-3 text-left text-sm leading-6 transition-colors ${stateClasses}`}
              >
                <span className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-current/25 font-mono text-xs font-semibold">
                    {opt.key}
                  </span>
                  <span>{opt.text}</span>
                </span>

                {submitted && isCorrectOption && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Ճիշտ
                  </span>
                )}
                {submitted && isSelected && !isCorrectOption && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ufar-crimson">
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Ձեր ընտրությունը
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Options: 4x4 Matching */}
      {question.type === 'matching' && (
        <div className="mt-5 space-y-5">
          {/* Reference Right Column (ա-դ) */}
          <div className="rounded-md border border-hairline bg-canvas p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Աջ սյունակի տարբերակներ (ա – դ)
            </p>
            <dl className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {question.rightItems.map((item) => (
                <div key={item.id} className="flex items-start gap-2 text-sm leading-6">
                  <dt className="font-mono font-semibold text-ufar-navy">{item.id})</dt>
                  <dd className="text-ink">{item.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Left Column Rows with Accessible Selectors */}
          <div className="space-y-2.5">
            {question.leftItems.map((left) => {
              const key = left.id as '1' | '2' | '3' | '4';
              const picked =
                currentAnswer?.type === 'matching' ? currentAnswer.pairs[key] ?? '' : '';
              const correct = question.correctPairs[key];
              const rowCorrect = submitted && picked === correct;
              const rowWrong = submitted && picked !== correct;

              return (
                <div
                  key={left.id}
                  className={`flex flex-col justify-between gap-3 rounded-md border p-3.5 sm:flex-row sm:items-center ${
                    rowCorrect
                      ? 'border-emerald-700 bg-emerald-50/60'
                      : rowWrong
                        ? 'border-ufar-crimson bg-red-50/60'
                        : 'border-hairline bg-surface'
                  }`}
                >
                  <div className="flex items-start gap-2.5 text-sm leading-6">
                    <span className="font-mono font-semibold text-ufar-navy">{left.id}.</span>
                    <span className="text-ink">{left.text}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <label
                      htmlFor={`match-${question.id}-${left.id}`}
                      className="sr-only"
                    >
                      Ընտրել համապատասխանությունը {left.id}-ի համար
                    </label>
                    <select
                      id={`match-${question.id}-${left.id}`}
                      value={picked}
                      disabled={submitted && mode !== 'exam'}
                      onChange={(e) =>
                        handleMatchingChange(
                          key,
                          e.target.value as '' | 'ա' | 'բ' | 'գ' | 'դ',
                        )
                      }
                      className="min-h-10 min-w-[110px] rounded-md border border-hairline bg-canvas px-3 text-sm font-medium text-ufar-navy focus:border-ufar-navy focus:bg-surface focus:outline-none"
                    >
                      <option value="">Ընտրել...</option>
                      {RIGHT_KEYS.map((rk) => (
                        <option key={rk} value={rk}>
                          {rk} տարբերակ
                        </option>
                      ))}
                    </select>

                    {submitted && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                          rowCorrect ? 'text-emerald-800' : 'text-ufar-crimson'
                        }`}
                      >
                        {rowCorrect ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            +1 մ
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            Ճիշտը՝ {correct}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Practice Submit Button */}
      {mode === 'practice' && !submitted && onSubmitAnswer && (
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-hairline pt-4">
          <p className="text-xs text-ink-muted">
            {question.type === 'matching'
              ? 'Լրացրեք բոլոր 4 զույգերը՝ պատասխանը ստուգելու համար։'
              : 'Ընտրեք ճիշտ տարբերակը և սեղմեք «Ստուգել պատասխանը»։'}
          </p>
          <button
            type="button"
            disabled={!canSubmitPractice || submitting}
            onClick={handleCheckPractice}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ufar-navy-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Ստուգվում է...' : 'Ստուգել պատասխանը'}
          </button>
        </div>
      )}

      {/* Feedback & Explanation Block */}
      {submitted && grade && (
        <div className="mt-6 space-y-4 border-t border-hairline pt-5">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 ${
              grade.isFullyCorrect
                ? 'border-emerald-700/30 bg-emerald-50/70 text-emerald-950'
                : 'border-ufar-crimson/30 bg-red-50/70 text-red-950'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              {grade.isFullyCorrect ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              ) : (
                <XCircle className="h-5 w-5 text-ufar-crimson" aria-hidden="true" />
              )}
              <span>
                {grade.isFullyCorrect
                  ? 'Ճիշտ պատասխան'
                  : 'Սխալ կամ թերի պատասխան — ավելացվեց «Սխալների բանկում»'}
              </span>
            </div>
            <span className="text-sm font-semibold tabular-nums">
              <span className="font-mono">
                {grade.earnedPoints} / {grade.maxPoints}
              </span>{' '}
              միավոր
            </span>
          </div>

          {/* Standard Textbook-Grounded Explanation */}
          <div className="rounded-md border border-hairline bg-canvas p-4 text-sm leading-6 text-ink">
            <p className="text-xs font-semibold uppercase tracking-wide text-ufar-navy">
              Դասագրքային պարզաբանում
            </p>
            <p className="mt-1.5">{question.explanation}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 text-xs text-ink-muted">
              <span>
                Աղբյուր՝ {book.shortTitle} ·{' '}
                {chapter ? `${chapter.number}. ${chapter.title}` : question.topicTitle} · էջ{' '}
                {question.pageNumber}
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenPdf({
                    textbookId: question.textbookId,
                    bookPage: question.pageNumber,
                    topicTitle: chapter ? `${chapter.number}. ${chapter.title}` : question.topicTitle,
                  })
                }
                className="inline-flex items-center gap-1 font-semibold text-ufar-navy hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Բացել դասագրքի էջ {question.pageNumber}-ը
              </button>
            </div>
          </div>

          {/* Gemini AI Detailed Tutor Explanation */}
          {!grade.isFullyCorrect && (
            <div className="rounded-md border border-ufar-navy/20 bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ufar-navy">
                  <Sparkles className="h-4 w-4 text-ufar-crimson" aria-hidden="true" />
                  <span>Gemini AI ուսուցչի մանրամասն վերլուծություն</span>
                </div>

                {!aiResult && !aiLoading && (
                  <button
                    type="button"
                    onClick={() => triggerAiExplanation(currentAnswer ?? null)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ufar-navy px-3.5 text-xs font-semibold text-white hover:bg-ufar-navy-hover"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Ստանալ AI բացատրություն
                  </button>
                )}
              </div>

              {aiLoading && (
                <div className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-ufar-navy" aria-hidden="true" />
                  <span>Gemini-ն վերլուծում է հարցի ծուղակն ու դասագրքի էջը...</span>
                </div>
              )}

              {aiError && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-ufar-crimson/30 bg-red-50/50 px-3 py-2 text-xs text-ufar-crimson">
                  <span>{aiError}</span>
                  <button
                    type="button"
                    onClick={() => triggerAiExplanation(currentAnswer ?? null)}
                    className="font-semibold underline"
                  >
                    Կրկին փորձել
                  </button>
                </div>
              )}

              {aiResult && (
                <div className="mt-3.5 space-y-3 text-sm leading-6">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ufar-crimson">
                      Ինչու է ընտրված տարբերակը սխալ
                    </p>
                    <p className="mt-1 text-ink">{aiResult.whyWrong}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                      Ինչու է ճիշտ պատասխանը ճիշտ
                    </p>
                    <p className="mt-1 text-ink">{aiResult.whyCorrect}</p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 border-t border-hairline pt-3 sm:grid-cols-2">
                    <div className="rounded bg-canvas p-3">
                      <p className="text-xs font-semibold text-ufar-navy">Հիշելու հուշում</p>
                      <p className="mt-1 text-xs leading-5 text-ink-muted">{aiResult.memoryTip}</p>
                    </div>
                    <div className="rounded bg-canvas p-3">
                      <p className="text-xs font-semibold text-ufar-navy">Կրկնել հարակից թեման</p>
                      <p className="mt-1 text-xs leading-5 text-ink-muted">
                        {aiResult.followUpConcept}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
