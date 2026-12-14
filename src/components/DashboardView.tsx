import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
} from 'lucide-react';
import { CHAPTERS, TEXTBOOKS, TEXTBOOK_LIST } from '../data/curriculum';
import { STATIC_QUESTIONS } from '../data/questions';
import {
  computeAverageScore,
  computeTextbookProgress,
  computeWeakTopics,
  getActiveMistakes,
} from '../lib/progressStats';
import type { StudentProfile, TextbookId } from '../types/curriculum';
import type { AppView } from './TopBar';
import type { PdfViewerTarget } from './PdfViewerModal';

interface DashboardViewProps {
  profile: StudentProfile;
  onNavigate: (view: AppView) => void;
  onPracticeChapter: (chapterId: string, textbookId: TextbookId) => void;
  onOpenPdf: (target: PdfViewerTarget) => void;
}

export function DashboardView({
  profile,
  onNavigate,
  onPracticeChapter,
  onOpenPdf,
}: DashboardViewProps) {
  const allQuestions = [...STATIC_QUESTIONS, ...profile.aiGeneratedQuestions];
  const averageScore = computeAverageScore(profile);
  const activeMistakes = getActiveMistakes(profile);
  const weakTopics = computeWeakTopics(profile, CHAPTERS);
  const textbookProgress = computeTextbookProgress(profile, CHAPTERS, allQuestions);

  const completedChaptersTotal = Object.values(textbookProgress).reduce(
    (sum, item) => sum + item.completedChapters,
    0,
  );
  const totalChaptersCount = CHAPTERS.length;

  const overallAccuracy =
    profile.totalAnswered > 0
      ? Math.round((profile.totalCorrect / profile.totalAnswered) * 100)
      : 0;

  return (
    <div className="space-y-8">
      {/* Minimal Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-center">
        <h1 className="font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
          Հասարակագիտություն
        </h1>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('practice')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-surface px-5 text-sm font-semibold text-ufar-navy transition-colors hover:border-ufar-navy/40 hover:bg-canvas whitespace-nowrap"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Գլուխ առ գլուխ
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exam')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-ufar-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ufar-navy-hover whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            Փորձնական քննություն
          </button>
        </div>
      </section>

      {/* Wide 4-Column KPI Strip */}
      <section
        aria-label="Հիմնական վիճակագրություն"
        className="grid grid-cols-2 gap-5 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-hairline bg-surface p-6">
          <p className="text-xs font-medium text-ink-muted">Պատրաստվածություն</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-ufar-navy tabular-nums">
            {averageScore}%
          </p>
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            Ճշգրտություն՝ {overallAccuracy}%
          </p>
        </div>

        <div className="rounded-xl border border-hairline bg-surface p-6">
          <p className="text-xs font-medium text-ink-muted">Պատասխանված</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-ufar-navy tabular-nums">
            {profile.totalAnswered}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            Ճիշտ՝ {profile.totalCorrect}
          </p>
        </div>

        <div className="rounded-xl border border-hairline bg-surface p-6">
          <p className="text-xs font-medium text-ink-muted">Ակտիվ սխալներ</p>
          <p
            className={`mt-2.5 font-mono text-3xl font-bold tabular-nums ${
              activeMistakes.length > 0 ? 'text-ufar-crimson' : 'text-ufar-navy'
            }`}
          >
            {activeMistakes.length}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('mistakes')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-ufar-crimson hover:underline"
          >
            {activeMistakes.length > 0 ? 'Ուղղել սխալները' : 'Սխալների բանկ'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl border border-hairline bg-surface p-6">
          <p className="text-xs font-medium text-ink-muted">Ավարտված գլուխներ</p>
          <p className="mt-2.5 font-mono text-3xl font-bold text-ufar-navy tabular-nums">
            {completedChaptersTotal} / {totalChaptersCount}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            Բանկ՝ {allQuestions.length} հարց
          </p>
        </div>
      </section>

      {/* Wide 3-Column Textbook Modules */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-xl font-bold text-ufar-navy">
            Դասագրքեր
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('notes')}
            className="text-xs font-semibold text-ufar-navy hover:text-ufar-crimson transition-colors"
          >
            Կոնսպեկտներ →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {TEXTBOOK_LIST.map((book) => {
            const stat = textbookProgress[book.id];
            const pct =
              stat.totalQuestions > 0
                ? Math.min(100, Math.round((stat.answeredQuestions / stat.totalQuestions) * 100))
                : 0;
            const firstChapter = CHAPTERS.find((c) => c.textbookId === book.id);

            return (
              <div
                key={book.id}
                className="flex flex-col justify-between rounded-xl border border-hairline bg-surface p-6"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-sans text-lg font-bold text-ufar-navy">
                      {book.shortTitle}
                    </h3>
                    <span className="font-mono text-sm font-bold text-ufar-crimson tabular-nums">
                      {pct}%
                    </span>
                  </div>

                  <div
                    className="mt-4 h-2 w-full overflow-hidden rounded-full bg-hairline/70"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${book.shortTitle} առաջադիմություն`}
                  >
                    <div
                      className="h-full bg-ufar-navy transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <p className="mt-3 text-xs text-ink-muted tabular-nums">
                    {stat.completedChapters}/{stat.totalChapters} գլուխ ·{' '}
                    {stat.answeredQuestions}/{stat.totalQuestions} հարց
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-hairline pt-4 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPdf({
                        textbookId: book.id,
                        bookPage: 3,
                        topicTitle: book.shortTitle,
                      })
                    }
                    className="font-medium text-ink-muted hover:text-ufar-navy transition-colors"
                  >
                    PDF դասագիրք
                  </button>
                  {firstChapter && (
                    <button
                      type="button"
                      onClick={() => onPracticeChapter(firstChapter.id, book.id)}
                      className="inline-flex items-center gap-1.5 font-semibold text-ufar-navy hover:text-ufar-crimson transition-colors"
                    >
                      Մարզվել
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Wide 2-Column Focus Row: Weak Topics + Recent Mock Exams */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-hairline bg-surface p-6">
          <h2 className="font-editorial text-lg font-bold text-ufar-navy">
            Թույլ թեմաներ
          </h2>

          {weakTopics.length === 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-ink-muted">Թույլ թեմաներ դեռ չկան։</p>
              <button
                type="button"
                onClick={() => onNavigate('practice')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-ufar-navy px-4 text-xs font-semibold text-white hover:bg-ufar-navy-hover whitespace-nowrap"
              >
                Սկսել վարժությունները
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-hairline">
              {weakTopics.slice(0, 5).map((topic) => {
                const book = TEXTBOOKS[topic.textbookId];
                return (
                  <li key={topic.chapterId} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {topic.chapterTitle}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ufar-crimson tabular-nums">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {book.shortTitle} · {topic.activeMistakes} սխալ · {topic.accuracyPercent}%
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPracticeChapter(topic.chapterId, topic.textbookId)}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-hairline px-3 text-xs font-semibold text-ufar-navy hover:border-ufar-navy/40 hover:bg-canvas"
                    >
                      Կրկնել
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-hairline bg-surface p-6">
          <h2 className="font-editorial text-lg font-bold text-ufar-navy">
            Վերջին քննություններ
          </h2>

          {profile.examHistory.length === 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-ink-muted">Փորձնական քննություններ դեռ չկան։</p>
              <button
                type="button"
                onClick={() => onNavigate('exam')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-ufar-crimson px-4 text-xs font-semibold text-ufar-crimson hover:bg-ufar-crimson hover:text-white transition-colors whitespace-nowrap"
              >
                Սկսել քննություն
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-hairline">
              {profile.examHistory.slice(0, 5).map((attempt) => {
                const dateStr = new Date(attempt.completedAt).toLocaleDateString('hy-AM', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                });
                return (
                  <li
                    key={attempt.id}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ufar-navy">
                        {attempt.mode === 'full' ? 'Ամբողջական (100 մ)' : 'Էքսպրես (40 մ)'}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                        {dateStr}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-base font-bold text-ufar-navy">
                        {attempt.totalPoints} / {attempt.maxPoints}
                      </p>
                      <p className="text-xs font-semibold text-ufar-crimson">
                        {attempt.percentage}%
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
