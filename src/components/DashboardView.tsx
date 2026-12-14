import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Target,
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
      {/* Header Row with Primary Action */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ufar-crimson">
            UFAR ընդունելության քննություն · Անձնական վահանակ
          </p>
          <h1 className="mt-1.5 font-editorial text-2xl font-bold text-ufar-navy sm:text-3xl">
            «Հասարակագիտություն» նախապատրաստական վահանակ
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Ձեր բոլոր միավորները, անցած գլուխներն ու սխալների բանկն ավտոմատ պահպանվում են սերվերում՝ առանց գրանցման կամ մուտքի։
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('practice')}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline bg-surface px-4 text-sm font-semibold text-ufar-navy transition-colors hover:border-ufar-navy/40 hover:bg-canvas"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Գլուխ առ գլուխ
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exam')}
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ufar-navy-hover"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            Սկսել փորձնական քննություն
          </button>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Հիմնական վիճակագրություն" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-hairline bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Միջին միավոր / պատրաստվածություն</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-ufar-navy tabular-nums">
            {averageScore}%
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            {profile.examHistory.length > 0
              ? `Հիմնված է ${profile.examHistory.length} փորձնական քննության վրա`
              : `Ճշգրտություն՝ ${overallAccuracy}%`}
          </p>
        </div>

        <div className="rounded-lg border border-hairline bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Պատասխանված հարցեր</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-ufar-navy tabular-nums">
            {profile.totalAnswered}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            Ճիշտ պատասխաններ՝{' '}
            <span className="font-mono font-semibold text-ink tabular-nums">
              {profile.totalCorrect}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-hairline bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Ակտիվ սխալներ</p>
          <p
            className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${
              activeMistakes.length > 0 ? 'text-ufar-crimson' : 'text-emerald-800'
            }`}
          >
            {activeMistakes.length}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('mistakes')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-ufar-navy hover:underline"
          >
            {activeMistakes.length > 0 ? 'Անցնել Սխալների բանկ' : 'Սխալներ չկան'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-lg border border-hairline bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Ավարտված գլուխներ</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-ufar-navy tabular-nums">
            {completedChaptersTotal} / {totalChaptersCount}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            Ընդհանուր հարցերի բանկ՝{' '}
            <span className="font-mono font-semibold text-ink tabular-nums">
              {allQuestions.length}
            </span>
          </p>
        </div>
      </section>

      {/* Main 2-Column Analytical Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: 3-Textbook Progress */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-xl font-bold text-ufar-navy">
              Առաջադիմությունը ըստ 3 դասագրքերի
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="text-xs font-semibold text-ufar-navy hover:underline"
            >
              Կոնսպեկտների գրադարան
            </button>
          </div>

          <div className="space-y-3">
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
                  className="rounded-lg border border-hairline bg-surface p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-sans text-base font-semibold text-ufar-navy">
                        {book.shortTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {book.authors} · {book.publisherYear}
                      </p>
                    </div>
                    <div className="text-right text-xs text-ink-muted tabular-nums">
                      <span className="font-mono text-sm font-semibold text-ufar-navy">{pct}%</span> ·{' '}
                      <span className="font-mono">
                        {stat.answeredQuestions}/{stat.totalQuestions}
                      </span>{' '}
                      հարց
                    </div>
                  </div>

                  {/* Clean hairline progress bar */}
                  <div
                    className="mt-3.5 h-2 w-full overflow-hidden rounded-xs bg-canvas"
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

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
                    <span>
                      Ավարտված գլուխներ՝{' '}
                      <strong className="font-mono text-ink tabular-nums">
                        {stat.completedChapters}/{stat.totalChapters}
                      </strong>{' '}
                      · Ճշգրտություն՝{' '}
                      <strong className="font-mono text-ink tabular-nums">
                        {stat.accuracyPercent}%
                      </strong>
                    </span>

                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPdf({
                            textbookId: book.id,
                            bookPage: 3,
                            topicTitle: book.fullTitle,
                          })
                        }
                        className="font-medium text-ink-muted hover:text-ufar-navy hover:underline"
                      >
                        Դիտել դասագիրքը (PDF)
                      </button>
                      {firstChapter && (
                        <button
                          type="button"
                          onClick={() => onPracticeChapter(firstChapter.id, book.id)}
                          className="inline-flex items-center gap-1 font-semibold text-ufar-navy hover:underline"
                        >
                          Մարզվել
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Weak Topics & Focus Recommendations */}
        <section className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-xl font-bold text-ufar-navy">
              Թեմաներ, որտեղ ամենաշատն եք սխալվում
            </h2>
          </div>

          <div className="rounded-lg border border-hairline bg-surface p-5">
            {weakTopics.length === 0 ? (
              <div className="flex flex-col items-start gap-3 py-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  <span>Թույլ թեմաներ դեռ չեն արձանագրվել</span>
                </div>
                <p className="text-sm leading-6 text-ink-muted">
                  Սկսեք գլուխ առ գլուխ վարժություններից կամ անցեք փորձնական քննություն։ Համակարգն
                  ավտոմատ կառանձնացնի այն թեմաները, որոնք լրացուցիչ ուշադրություն են պահանջում։
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('practice')}
                  className="mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-md bg-ufar-navy px-4 text-xs font-semibold text-white hover:bg-ufar-navy-hover"
                >
                  <Target className="h-4 w-4" aria-hidden="true" />
                  Սկսել առաջին գլխից
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {weakTopics.slice(0, 5).map((topic) => {
                  const book = TEXTBOOKS[topic.textbookId];
                  return (
                    <li key={topic.chapterId} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-ink-muted">{book.shortTitle}</p>
                          <p className="mt-0.5 text-sm font-semibold text-ink">
                            {topic.chapterTitle}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-ufar-crimson">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="tabular-nums">
                              {topic.activeMistakes} ակտիվ սխալ · ճշգրտություն՝{' '}
                              {topic.accuracyPercent}%
                            </span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onPracticeChapter(topic.chapterId, topic.textbookId)}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-hairline bg-canvas px-3 text-xs font-semibold text-ufar-navy hover:border-ufar-navy/40 hover:bg-surface"
                        >
                          Կրկնել
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Recent Mock Exams */}
          <div className="pt-2">
            <h2 className="font-editorial text-xl font-bold text-ufar-navy">
              Վերջին փորձնական քննությունները
            </h2>
            <div className="mt-3 rounded-lg border border-hairline bg-surface p-5">
              {profile.examHistory.length === 0 ? (
                <p className="text-sm leading-6 text-ink-muted">
                  Դուք դեռ փորձնական քննություն չեք հանձնել։ Փորձեք 45-րոպեանոց էքսպրես կամ
                  ամբողջական 100-միավորանոց UFAR քննությունը։
                </p>
              ) : (
                <ul className="divide-y divide-hairline">
                  {profile.examHistory.slice(0, 5).map((attempt) => {
                    const dateStr = new Date(attempt.completedAt).toLocaleDateString('hy-AM', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    });
                    return (
                      <li
                        key={attempt.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ufar-navy">
                            {attempt.mode === 'full'
                              ? 'Ամբողջական քննություն (100 մ)'
                              : 'Էքսպրես քննություն (40 մ)'}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {dateStr} · Հատվածներ՝{' '}
                            <span className="font-mono tabular-nums">
                              {attempt.sectionBreakdown.section1.earned}/
                              {attempt.sectionBreakdown.section1.max} ·{' '}
                              {attempt.sectionBreakdown.section2.earned}/
                              {attempt.sectionBreakdown.section2.max} ·{' '}
                              {attempt.sectionBreakdown.section3.earned}/
                              {attempt.sectionBreakdown.section3.max}
                            </span>
                          </p>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <p className="text-base font-bold text-ufar-navy">
                            {attempt.totalPoints} / {attempt.maxPoints}
                          </p>
                          <p className="text-xs text-ink-muted">{attempt.percentage}%</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
