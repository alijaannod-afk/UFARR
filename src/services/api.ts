import type {
  AiExplanationResult,
  AiStudyGuidanceResult,
  ExamQuestion,
  ExamSection,
  MockExamAttempt,
  StudentProfile,
  TextbookId,
  UserAnswerValue,
} from '../types/curriculum';

let activeApiUsername: string | null = null;

export function setActiveApiUsername(username: string | null): void {
  activeApiUsername = username && username.trim() ? username.trim() : null;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) ?? {}),
  };

  if (activeApiUsername && !headers['X-Username']) {
    headers['X-Username'] = encodeURIComponent(activeApiUsername);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'Սերվերի հարցման ժամանակ առաջացավ սխալ։';
    throw new Error(message);
  }
  return payload as T;
}

export interface LoginResponse {
  username: string;
  display_name: string;
  profile: StudentProfile;
  progress: StudentProfile;
  updated_at: string;
  isReturning: boolean;
}

export interface SaveProgressResponse {
  ok: boolean;
  username: string;
  display_name: string;
  profile: StudentProfile;
  progress: StudentProfile;
  updated_at: string;
}

export function loginWithUsername(username: string): Promise<LoginResponse> {
  return requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

export function saveUserProgress(params: {
  username: string;
  display_name?: string;
  progress: StudentProfile;
}): Promise<SaveProgressResponse> {
  return requestJson('/api/progress/save', {
    method: 'POST',
    body: JSON.stringify({
      username: params.username,
      display_name: params.display_name,
      progress: params.progress,
    }),
  });
}

export function submitPracticeAnswer(params: {
  questionId: string;
  answer: UserAnswerValue;
  fromMistakesReview?: boolean;
}): Promise<{
  profile: StudentProfile;
  earnedPoints: number;
  maxPoints: number;
  isFullyCorrect: boolean;
}> {
  return requestJson('/api/profile/answer', {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
      questionId: params.questionId,
      answer: params.answer,
      fromMistakesReview: Boolean(params.fromMistakesReview),
    }),
  });
}

export function submitMockExam(params: {
  attempt: MockExamAttempt;
  questionIds: string[];
  answers: Record<string, UserAnswerValue>;
}): Promise<{ profile: StudentProfile }> {
  return requestJson('/api/profile/exam', {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
      attempt: params.attempt,
      questionIds: params.questionIds,
      answers: params.answers,
    }),
  });
}

export function markMistakeResolved(questionId: string): Promise<{ profile: StudentProfile }> {
  return requestJson(`/api/profile/mistake/${encodeURIComponent(questionId)}/resolve`, {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
    }),
  });
}

export function requestAiExplanation(params: {
  questionId: string;
  userAnswer: UserAnswerValue | null;
}): Promise<{ explanation: AiExplanationResult }> {
  return requestJson('/api/ai/explain', {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
      ...params,
    }),
  });
}

export function generateAiChapterQuestion(params: {
  chapterId: string;
  preferredSection: ExamSection;
}): Promise<{ question: ExamQuestion; profile: StudentProfile }> {
  return requestJson('/api/ai/generate-question', {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
      ...params,
    }),
  });
}

export function requestAiStudyGuidance(): Promise<{ guidance: AiStudyGuidanceResult }> {
  return requestJson('/api/ai/study-guidance', {
    method: 'POST',
    body: JSON.stringify({
      username: activeApiUsername ?? undefined,
    }),
  });
}

export function fetchTextbookExcerpt(
  textbookId: TextbookId,
  page: number,
): Promise<{
  textbookId: TextbookId;
  bookPage: number;
  pdfPage: number;
  text: string;
}> {
  return requestJson(
    `/api/pdf/excerpt?textbookId=${encodeURIComponent(textbookId)}&page=${encodeURIComponent(String(page))}`,
  );
}
