import { useCallback, useEffect, useState } from 'react';
import { getActiveMistakes } from './lib/progressStats';
import type { StudentProfile, TextbookId } from './types/curriculum';
import { fetchDefaultProfile } from './services/api';
import { TopBar, type AppView } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { ChapterPracticeView } from './components/ChapterPracticeView';
import { MockExamView } from './components/MockExamView';
import { MistakesBankView } from './components/MistakesBankView';
import { StudyNotesView } from './components/StudyNotesView';
import { PdfViewerModal, type PdfViewerTarget } from './components/PdfViewerModal';

export default function App() {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [practiceTarget, setPracticeTarget] = useState<{
    textbookId: TextbookId;
    chapterId?: string;
  }>({ textbookId: 'grade9' });
  const [pdfTarget, setPdfTarget] = useState<PdfViewerTarget | null>(null);

  const loadProfile = useCallback(async () => {
    setBootstrapping(true);
    setLoadError(null);
    try {
      const res = await fetchDefaultProfile();
      setProfile(res.profile);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Տվյալները բեռնել չհաջողվեց։ Խնդրում ենք կրկին փորձել։',
      );
    } finally {
      setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  const handlePracticeChapter = (chapterId: string, textbookId: TextbookId) => {
    setPracticeTarget({ chapterId, textbookId });
    setActiveView('practice');
  };

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="text-center">
          <p className="font-editorial text-lg font-bold text-ufar-navy">
            UFAR Հասարակագիտություն
          </p>
          <p className="mt-2 text-sm text-ink-muted">Բեռնվում է նախապատրաստական հարթակը...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-lg border border-hairline bg-surface p-6 text-center">
          <p className="font-editorial text-xl font-bold text-ufar-navy">
            UFAR Հասարակագիտություն
          </p>
          <p className="mt-2 text-sm text-ufar-crimson">
            {loadError ?? 'Հնարավոր չեղավ կապ հաստատել սերվերի հետ։'}
          </p>
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-ufar-navy px-5 text-sm font-semibold text-white hover:bg-ufar-navy-hover"
          >
            Կրկին փորձել
          </button>
        </div>
      </div>
    );
  }

  const activeMistakesCount = getActiveMistakes(profile).length;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        activeView={activeView}
        activeMistakesCount={activeMistakesCount}
        onNavigate={setActiveView}
      />

      <main className="mx-auto w-full max-w-[1640px] px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        {activeView === 'dashboard' && (
          <DashboardView
            profile={profile}
            onNavigate={setActiveView}
            onPracticeChapter={handlePracticeChapter}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'practice' && (
          <ChapterPracticeView
            key={`${practiceTarget.textbookId}-${practiceTarget.chapterId ?? 'default'}`}
            profile={profile}
            initialTextbookId={practiceTarget.textbookId}
            initialChapterId={practiceTarget.chapterId}
            onProfileUpdate={setProfile}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'exam' && (
          <MockExamView
            profile={profile}
            onProfileUpdate={setProfile}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'mistakes' && (
          <MistakesBankView
            profile={profile}
            onProfileUpdate={setProfile}
            onPracticeChapter={handlePracticeChapter}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'notes' && (
          <StudyNotesView
            onPracticeChapter={handlePracticeChapter}
            onOpenPdf={setPdfTarget}
          />
        )}
      </main>

      <PdfViewerModal target={pdfTarget} onClose={() => setPdfTarget(null)} />
    </div>
  );
}
