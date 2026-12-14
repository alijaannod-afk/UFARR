import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  RotateCcw,
  Send,
} from 'lucide-react';
import { STATIC_QUESTIONS } from '../data/questions';
import {
  buildMockExam,
  evaluateMockExam,
  formatExamTimer,
  type MockExamSpec,
} from '../lib/examEngine';
import type {
  ExamSection,
  MockExamAttempt,
  StudentProfile,
  UserAnswerValue,
} from '../types/curriculum';
import { submitMockExam } from '../services/api';
import { QuestionCard } from './QuestionCard';
import type { PdfViewerTarget } from './PdfViewerModal';

interface MockExamViewProps {
  profile: StudentProfile;
  onProfileUpdate: (profile: StudentProfile) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

type ExamPhase = 'setup' | 'active' | 'results';

export function MockExamView({
  profile,
  onProfileUpdate,
  onOpenPdf,
}: MockExamViewProps) {
  const [phase, setPhase] = useState<ExamPhase>('setup');
  const [examSpec, setExamSpec] = useState<MockExamSpec | null>(null);
  const [startedAt, setStartedAt] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, UserAnswerValue>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [savingExam, setSavingExam] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [completedAttempt, setCompletedAttempt] = useState<MockExamAttempt | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'missed' | 'all'>('missed');

  const questionPool = useMemo(
    () => [...STATIC_QUESTIONS, ...profile.aiGeneratedQuestions],
    [profile.aiGeneratedQuestions],
  );

  const finalizeExam = useCallback(async () => {
    if (!examSpec || savingExam) return;
    setSavingExam(true);
    setSaveError(null);
    setConfirmOpen(false);

    const completedAt = new Date().toISOString();
    const elapsedSeconds = Math.max(1, examSpec.durationSeconds - secondsLeft);
    const { attempt } = evaluateMockExam({
      id: `exam-${Date.now()}`,
      mode: examSpec.mode,
      questions: examSpec.questions,
      answers,
      startedAt,
      completedAt,
      durationSeconds: elapsedSeconds,
    });

    try {
      const res = await submitMockExam({
        attempt,
        questionIds: examSpec.questions.map((q) => q.id),
        answers,
      });
      onProfileUpdate(res.profile);
      setCompletedAttempt(attempt);
      setPhase('results');
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : 'Քննության արդյունքը պահպանել չհաջողվեց։',
      );
      setCompletedAttempt(attempt);
      setPhase('results');
    } finally {
      setSavingExam(false);
    }
  }, [examSpec, savingExam, secondsLeft, answers, startedAt, onProfileUpdate]);

  // Countdown timer while exam is active
  useEffect(() => {
    if (phase !== 'active') return;
    if (secondsLeft <= 0) {
      void finalizeExam();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, secondsLeft, finalizeExam]);

  const startExam = (mode: 'full' | 'express') => {
    const spec = buildMockExam(questionPool, mode, Date.now());
    setExamSpec(spec);
    setStartedAt(new Date().toISOString());
    setSecondsLeft(spec.durationSeconds);
    setCurrentIndex(0);
    setAnswers({});
    setFlaggedIds({});
    setCompletedAttempt(null);
    setSaveError(null);
    setPhase('active');
  };

  const answeredCount = useMemo(() => {
    if (!examSpec) return 0;
    return examSpec.questions.filter((q) => {
      const ans = answers[q.id];
      if (!ans) return false;
      if (ans.type === 'mcq') return true;
      return Object.keys(ans.pairs).length > 0;
    }).length;
  }, [examSpec, answers]);

  const jumpToSection = (section: ExamSection) => {
    if (!examSpec) return;
    const idx = examSpec.questions.findIndex((q) => q.section === section);
    if (idx >= 0) setCurrentIndex(idx);
  };

  // Phase 1: Exam Mode Selection
  if (phase === 'setup') {
    return (
      <div className="space-y-8">
        <section className="border-b border-hairline pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
            Փորձնական քննություն
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
            UFAR ընդունելության քննության ձևաչափով թեստավորում
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">
            Յուրաքանչյուր թեստ կազմվում է UFAR-ի պաշտոնական կառուցվածքով՝ 1-ին հատված (1 միավոր),
            2-րդ վերլուծական հատված (2 միավոր) և 3-րդ համապատասխանեցման հատված (4 միավոր)։ Բոլոր
            սխալ պատասխաններն ավտոմատ ավելանում են Ձեր «Սխալների բանկում»։
          </p>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Full Official Mode */}
          <article className="flex flex-col justify-between rounded-lg border border-ufar-navy/30 bg-surface p-6 sm:p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ufar-crimson">
                Պաշտոնական ձևաչափ
              </p>
              <h2 className="mt-2 font-editorial text-2xl font-bold text-ufar-navy">
                Ամբողջական քննություն (100 միավոր)
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Ճշգրտորեն կրկնում է UFAR-ի իրական ընդունելության քննության ծավալը,
                ժամանակաչափն ու միավորների բաշխումը։
              </p>

              <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-hairline py-4 tabular-nums">
                <div>
                  <dt className="text-xs text-ink-muted">Հարցեր</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-ufar-navy">75</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Միավոր</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-ufar-navy">100</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Տևողություն</dt>
                  <dd className="mt-1 text-xl font-bold text-ufar-navy">2ժ 30ր</dd>
                </div>
              </dl>

              <ul className="mt-5 space-y-2 text-sm text-ink-muted">
                <li>1-ին հատված՝ 60 հարց × 1 միավոր = 60 միավոր</li>
                <li>2-րդ հատված՝ 10 վերլուծական հարց × 2 միավոր = 20 միավոր</li>
                <li>3-րդ հատված՝ 5 համապատասխանեցում × 4 միավոր = 20 միավոր</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => startExam('full')}
              className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ufar-navy-hover"
            >
              Սկսել ամբողջական քննությունը
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </article>

          {/* Express Mode */}
          <article className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-6 sm:p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ufar-navy">
                Արագ ստուգում
              </p>
              <h2 className="mt-2 font-editorial text-2xl font-bold text-ufar-navy">
                Էքսպրես քննություն (40 միավոր)
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Կրճատված տարբերակ՝ նույն 3 հատվածների համամասնությամբ և բարդության սանդղակով՝
                ամենօրյա ինքնաստուգման համար։
              </p>

              <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-hairline py-4 tabular-nums">
                <div>
                  <dt className="text-xs text-ink-muted">Հարցեր</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-ufar-navy">25</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Միավոր</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-ufar-navy">40</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Տևողություն</dt>
                  <dd className="mt-1 text-xl font-bold text-ufar-navy">45 ր</dd>
                </div>
              </dl>

              <ul className="mt-5 space-y-2 text-sm text-ink-muted">
                <li>1-ին հատված՝ 16 հարց × 1 միավոր = 16 միավոր</li>
                <li>2-րդ հատված՝ 6 վերլուծական հարց × 2 միավոր = 12 միավոր</li>
                <li>3-րդ հատված՝ 3 համապատասխանեցում × 4 միավոր = 12 միավոր</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => startExam('express')}
              className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md border border-ufar-navy bg-surface px-5 text-sm font-semibold text-ufar-navy transition-colors hover:bg-ufar-navy hover:text-white"
            >
              Սկսել էքսպրես քննությունը
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </article>
        </div>
      </div>
    );
  }

  // Phase 2: Active Timed Exam
  if (phase === 'active' && examSpec) {
    const activeQuestion = examSpec.questions[currentIndex];
    const isUrgent = secondsLeft <= 300;
    const isFlagged = Boolean(flaggedIds[activeQuestion.id]);

    return (
      <div className="space-y-5">
        {/* Compact Exam Status Bar (non-sticky on mobile to preserve viewport height) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <div
              className={`inline-flex items-center gap-2 font-mono text-base font-bold tabular-nums ${
                isUrgent ? 'text-ufar-crimson' : 'text-ufar-navy'
              }`}
              aria-live="off"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>{formatExamTimer(secondsLeft)}</span>
            </div>
            <span className="text-xs text-ink-muted tabular-nums">
              Պատասխանված՝ <strong className="font-mono text-ink">{answeredCount}</strong> /{' '}
              {examSpec.questions.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToSection(1)}
              className={`min-h-9 rounded px-3 text-xs font-medium ${
                activeQuestion.section === 1
                  ? 'bg-ufar-navy text-white'
                  : 'border border-hairline text-ink-muted hover:text-ufar-navy'
              }`}
            >
              1-ին հատված
            </button>
            <button
              type="button"
              onClick={() => jumpToSection(2)}
              className={`min-h-9 rounded px-3 text-xs font-medium ${
                activeQuestion.section === 2
                  ? 'bg-ufar-navy text-white'
                  : 'border border-hairline text-ink-muted hover:text-ufar-navy'
              }`}
            >
              2-րդ հատված
            </button>
            <button
              type="button"
              onClick={() => jumpToSection(3)}
              className={`min-h-9 rounded px-3 text-xs font-medium ${
                activeQuestion.section === 3
                  ? 'bg-ufar-navy text-white'
                  : 'border border-hairline text-ink-muted hover:text-ufar-navy'
              }`}
            >
              3-րդ հատված
            </button>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ufar-crimson px-4 text-xs font-semibold text-white hover:bg-ufar-crimson-hover"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Ավարտել քննությունը
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Active Question */}
          <div className="space-y-4 lg:col-span-8">
            <QuestionCard
              key={activeQuestion.id}
              question={activeQuestion}
              questionNumberLabel={`Հարց ${currentIndex + 1} / ${examSpec.questions.length}`}
              mode="exam"
              value={answers[activeQuestion.id]}
              submitted={false}
              onChangeAnswer={(val) =>
                setAnswers((prev) => ({ ...prev, [activeQuestion.id]: val }))
              }
              onOpenPdf={onOpenPdf}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline bg-surface px-4 text-sm font-medium text-ufar-navy disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Նախորդը
              </button>

              <button
                type="button"
                onClick={() =>
                  setFlaggedIds((prev) => ({
                    ...prev,
                    [activeQuestion.id]: !prev[activeQuestion.id],
                  }))
                }
                className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium ${
                  isFlagged
                    ? 'border-ufar-crimson bg-red-50 text-ufar-crimson'
                    : 'border-hairline bg-surface text-ink-muted hover:text-ufar-navy'
                }`}
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                {isFlagged ? 'Նշված է վերանայման' : 'Նշել վերանայման'}
              </button>

              <button
                type="button"
                disabled={currentIndex >= examSpec.questions.length - 1}
                onClick={() =>
                  setCurrentIndex((i) => Math.min(examSpec.questions.length - 1, i + 1))
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-4 text-sm font-medium text-white disabled:opacity-40"
              >
                Հաջորդը
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Question Palette Grid */}
          <aside className="rounded-lg border border-hairline bg-surface p-4 lg:col-span-4">
            <h2 className="font-sans text-sm font-semibold text-ufar-navy">
              Հարցերի նավիգացիա
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Կապույտ՝ պատասխանված · Կարմիր եզրագիծ՝ նշված վերանայման
            </p>
            <div className="mt-3 grid grid-cols-5 gap-1.5 sm:grid-cols-8 lg:grid-cols-5">
              {examSpec.questions.map((q, idx) => {
                const ans = answers[q.id];
                const isAnswered =
                  ans && (ans.type === 'mcq' || Object.keys(ans.pairs).length > 0);
                const isCurrent = idx === currentIndex;
                const flagged = Boolean(flaggedIds[q.id]);

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-9 rounded border font-mono text-xs font-semibold tabular-nums transition-colors ${
                      isCurrent
                        ? 'border-ufar-navy bg-ufar-navy text-white'
                        : isAnswered
                          ? 'border-ufar-navy/30 bg-ufar-navy/10 text-ufar-navy'
                          : 'border-hairline bg-canvas text-ink-muted hover:border-ufar-navy/40'
                    } ${flagged ? 'ring-2 ring-ufar-crimson' : ''}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* Accessible Confirmation Dialog (no window.confirm) */}
        {confirmOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-ufar-navy/60 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finish-exam-title"
          >
            <div className="w-full max-w-md rounded-lg border border-hairline bg-surface p-6 shadow-xl">
              <h2 id="finish-exam-title" className="font-editorial text-xl font-bold text-ufar-navy">
                Ավարտե՞լ փորձնական քննությունը
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Դուք պատասխանել եք{' '}
                <strong className="font-mono text-ink tabular-nums">
                  {answeredCount} / {examSpec.questions.length}
                </strong>{' '}
                հարցի։ Հաստատելուց հետո կհաշվարկվի Ձեր միավորը, իսկ սխալված հարցերը կավելանան
                «Սխալների բանկում»։
              </p>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="min-h-10 rounded-md border border-hairline px-4 text-sm font-medium text-ink hover:bg-canvas"
                >
                  Շարունակել քննությունը
                </button>
                <button
                  type="button"
                  disabled={savingExam}
                  onClick={() => void finalizeExam()}
                  className="min-h-10 rounded-md bg-ufar-crimson px-4 text-sm font-semibold text-white hover:bg-ufar-crimson-hover disabled:opacity-60"
                >
                  {savingExam ? 'Հաշվարկվում է...' : 'Հաստատել և ավարտել'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Phase 3: Results & Missed Question Review
  if (phase === 'results' && examSpec && completedAttempt) {
    const missedSet = new Set(completedAttempt.missedQuestionIds);
    const reviewQuestions =
      reviewFilter === 'missed'
        ? examSpec.questions.filter((q) => missedSet.has(q.id))
        : examSpec.questions;

    return (
      <div className="space-y-8">
        <section className="rounded-lg border border-hairline bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
                Քննության արդյունք
              </p>
              <h1 className="mt-1 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
                {completedAttempt.mode === 'full'
                  ? 'Ամբողջական քննությունը ավարտված է'
                  : 'Էքսպրես քննությունը ավարտված է'}
              </h1>
              {saveError && (
                <p role="alert" className="mt-2 text-xs text-ufar-crimson">
                  {saveError}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline bg-canvas px-4 text-sm font-semibold text-ufar-navy hover:bg-surface"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Անցնել նոր քննություն
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-hairline pt-6 sm:grid-cols-4">
            <div className="rounded-md border border-ufar-navy/20 bg-canvas p-4">
              <p className="text-xs text-ink-muted">Ընդհանուր միավոր</p>
              <p className="mt-1 font-mono text-3xl font-bold text-ufar-navy tabular-nums">
                {completedAttempt.totalPoints} / {completedAttempt.maxPoints}
              </p>
              <p className="mt-1 text-xs font-semibold text-ufar-crimson tabular-nums">
                <span className="font-mono">{completedAttempt.percentage}%</span> արդյունք
              </p>
            </div>

            <div className="rounded-md border border-hairline bg-surface p-4">
              <p className="text-xs text-ink-muted">1-ին հատված (1 մ)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ufar-navy tabular-nums">
                {completedAttempt.sectionBreakdown.section1.earned} /{' '}
                {completedAttempt.sectionBreakdown.section1.max}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {completedAttempt.sectionBreakdown.section1.correct} ճիշտ /{' '}
                {completedAttempt.sectionBreakdown.section1.total} հարց
              </p>
            </div>

            <div className="rounded-md border border-hairline bg-surface p-4">
              <p className="text-xs text-ink-muted">2-րդ հատված (2 մ)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ufar-navy tabular-nums">
                {completedAttempt.sectionBreakdown.section2.earned} /{' '}
                {completedAttempt.sectionBreakdown.section2.max}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {completedAttempt.sectionBreakdown.section2.correct} ճիշտ /{' '}
                {completedAttempt.sectionBreakdown.section2.total} հարց
              </p>
            </div>

            <div className="rounded-md border border-hairline bg-surface p-4">
              <p className="text-xs text-ink-muted">3-րդ հատված (4 մ)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ufar-navy tabular-nums">
                {completedAttempt.sectionBreakdown.section3.earned} /{' '}
                {completedAttempt.sectionBreakdown.section3.max}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {completedAttempt.sectionBreakdown.section3.correct} լիարժեք ճիշտ /{' '}
                {completedAttempt.sectionBreakdown.section3.total} աղյուսակ
              </p>
            </div>
          </div>
        </section>

        {/* Detailed Question Review */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl font-bold text-ufar-navy">
              Հարցերի մանրամասն վերլուծություն
            </h2>
            <div className="inline-flex rounded-md border border-hairline bg-surface p-1">
              <button
                type="button"
                onClick={() => setReviewFilter('missed')}
                className={`min-h-9 rounded px-3 text-xs font-semibold ${
                  reviewFilter === 'missed'
                    ? 'bg-ufar-navy text-white'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                Միայն սխալվածները ({completedAttempt.missedQuestionIds.length})
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('all')}
                className={`min-h-9 rounded px-3 text-xs font-semibold ${
                  reviewFilter === 'all'
                    ? 'bg-ufar-navy text-white'
                    : 'text-ink-muted hover:text-ufar-navy'
                }`}
              >
                Բոլոր հարցերը ({examSpec.questions.length})
              </button>
            </div>
          </div>

          {reviewQuestions.length === 0 ? (
            <div className="flex items-center gap-3 rounded-lg border border-emerald-700/30 bg-emerald-50/70 p-6 text-emerald-950">
              <CheckCircle2 className="h-6 w-6 text-emerald-700" aria-hidden="true" />
              <p className="text-sm font-semibold">
                Գերազանց արդյունք՝ այս քննության մեջ սխալ պատասխաններ չկան։
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {reviewQuestions.map((q) => {
                const originalNum = examSpec.questions.findIndex((item) => item.id === q.id) + 1;
                return (
                  <QuestionCard
                    key={q.id}
                    question={q}
                    questionNumberLabel={`Հարց ${originalNum}`}
                    mode="review"
                    value={answers[q.id]}
                    submitted={true}
                    autoExplainOnWrong={false}
                    onOpenPdf={onOpenPdf}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  return null;
}
