import { useCallback, useEffect, useRef, useState } from 'react';
import { getActiveMistakes } from './lib/progressStats';
import type { StudentProfile, TextbookId } from './types/curriculum';
import {
  loginWithUsername,
  saveUserProgress,
  setActiveApiUsername,
} from './services/api';
import { LoginView } from './components/LoginView';
import { TopBar, type AppView } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { ChapterPracticeView } from './components/ChapterPracticeView';
import { MockExamView } from './components/MockExamView';
import { MistakesBankView } from './components/MistakesBankView';
import { StudyNotesView } from './components/StudyNotesView';
import { PdfViewerModal, type PdfViewerTarget } from './components/PdfViewerModal';

const USERNAME_STORAGE_KEY = 'ufar_student_username';

function readStoredUsername(): string | null {
  try {
    const val = window.localStorage.getItem(USERNAME_STORAGE_KEY);
    return val && val.trim().length >= 2 ? val.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredUsername(name: string | null): void {
  try {
    if (name && name.trim()) {
      window.localStorage.setItem(USERNAME_STORAGE_KEY, name.trim());
    } else {
      window.localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export default function App() {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState<boolean>(() => Boolean(readStoredUsername()));
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [practiceTarget, setPracticeTarget] = useState<{
    textbookId: TextbookId;
    chapterId?: string;
  }>({ textbookId: 'grade9' });
  const [pdfTarget, setPdfTarget] = useState<PdfViewerTarget | null>(null);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());

  const authenticateUser = useCallback(async (rawName: string) => {
    const res = await loginWithUsername(rawName);
    setActiveApiUsername(res.username);
    writeStoredUsername(res.display_name);
    setProfile(res.profile);
    setBootstrapError(null);
    setActiveView('dashboard');
  }, []);

  const restoreSavedSession = useCallback(async () => {
    const savedName = readStoredUsername();
    if (!savedName) {
      setBootstrapping(false);
      return;
    }

    setBootstrapping(true);
    setBootstrapError(null);
    try {
      await authenticateUser(savedName);
    } catch (err: unknown) {
      setActiveApiUsername(null);
      setProfile(null);
      setBootstrapError(
        err instanceof Error
          ? err.message
          : 'Տվյալները բեռնել չհաջողվեց։ Խնդրում ենք կրկին փորձել։',
      );
    } finally {
      setBootstrapping(false);
    }
  }, [authenticateUser]);

  useEffect(() => {
    void restoreSavedSession();
  }, [restoreSavedSession]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  const handleProfileUpdate = useCallback((updatedProfile: StudentProfile) => {
    setProfile(updatedProfile);

    // Automatically sync full updated progress snapshot to /api/progress/save in order
    syncQueueRef.current = syncQueueRef.current
      .then(async () => {
        await saveUserProgress({
          username: updatedProfile.slug,
          display_name: updatedProfile.displayName,
          progress: updatedProfile,
        });
      })
      .catch(() => {
        // Non-blocking background sync fallback; server routes already persisted latest mutation
      });
  }, []);

  const handleLogout = useCallback(() => {
    writeStoredUsername(null);
    setActiveApiUsername(null);
    setProfile(null);
    setBootstrapError(null);
    setActiveView('dashboard');
    setPdfTarget(null);
  }, []);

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
          <p className="mt-2 text-sm text-ink-muted">Բեռնվում է Ձեր հաշիվը...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <LoginView
        initialError={bootstrapError}
        onLogin={authenticateUser}
      />
    );
  }

  const activeMistakesCount = getActiveMistakes(profile).length;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        activeView={activeView}
        activeMistakesCount={activeMistakesCount}
        displayName={profile.displayName}
        onNavigate={setActiveView}
        onLogout={handleLogout}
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
            key={`${profile.slug}-${practiceTarget.textbookId}-${practiceTarget.chapterId ?? 'default'}`}
            profile={profile}
            initialTextbookId={practiceTarget.textbookId}
            initialChapterId={practiceTarget.chapterId}
            onProfileUpdate={handleProfileUpdate}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'exam' && (
          <MockExamView
            key={profile.slug}
            profile={profile}
            onProfileUpdate={handleProfileUpdate}
            onOpenPdf={setPdfTarget}
          />
        )}

        {activeView === 'mistakes' && (
          <MistakesBankView
            key={profile.slug}
            profile={profile}
            onProfileUpdate={handleProfileUpdate}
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
