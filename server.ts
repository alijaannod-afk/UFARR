import 'dotenv/config';
import express from 'express';
import type { Request } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getActiveMistakes } from './src/lib/progressStats.ts';
import { getQuestionById, getQuestionsByChapter } from './src/data/questions.ts';
import type {
  ExamQuestion,
  ExamSection,
  MockExamAttempt,
  TextbookId,
  UserAnswerValue,
} from './src/types/curriculum.ts';
import {
  getUserRecord,
  initUserStore,
  loginOrCreateUser,
  recordUserMockExamAttempt,
  recordUserPracticeAnswer,
  resolveUserMistake,
  saveAiQuestionToUser,
  saveUserProgress,
  userStore,
  validateLoginName,
} from './server/userStore.ts';
import { extractTextbookPageText } from './server/pdfExtractor.ts';
import {
  explainMistakeWithGemini,
  generateChapterQuestionWithGemini,
  generateStudyGuidanceWithGemini,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function isValidTextbookId(value: unknown): value is TextbookId {
  return value === 'grade9' || value === 'grade10' || value === 'grade11';
}

function isValidUserAnswer(value: unknown): value is UserAnswerValue {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (v.type === 'mcq') {
    return v.selected === 'ա' || v.selected === 'բ' || v.selected === 'գ' || v.selected === 'դ';
  }
  if (v.type === 'matching' && v.pairs && typeof v.pairs === 'object') {
    return true;
  }
  return false;
}

function extractRequestUsername(req: Request): string {
  const fromBody =
    typeof req.body?.username === 'string'
      ? req.body.username
      : typeof req.body?.name === 'string'
        ? req.body.name
        : '';
  if (fromBody.trim()) {
    return fromBody.trim();
  }

  const fromQuery = typeof req.query.username === 'string' ? req.query.username : '';
  if (fromQuery.trim()) {
    return fromQuery.trim();
  }

  const headerVal = req.header('x-username');
  if (typeof headerVal === 'string' && headerVal.trim()) {
    try {
      return decodeURIComponent(headerVal.trim());
    } catch {
      return headerVal.trim();
    }
  }

  return '';
}

async function startServer() {
  await initUserStore();

  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storageMode: userStore.mode });
  });

  // 1. Username-based login (loads existing user or creates fresh account)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const rawName =
        typeof req.body?.username === 'string'
          ? req.body.username
          : typeof req.body?.name === 'string'
            ? req.body.name
            : '';

      const validation = validateLoginName(rawName);
      if (!validation.valid) {
        res.status(400).json({ error: validation.error ?? 'Անվավեր անուն։' });
        return;
      }

      const { record, isReturning } = await loginOrCreateUser(validation.displayName);
      res.json({
        username: record.username,
        display_name: record.display_name,
        profile: record.progress,
        progress: record.progress,
        updated_at: record.updated_at,
        isReturning,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Մուտք գործել չհաջողվեց։';
      res.status(400).json({ error: message });
    }
  });

  // 2. Full progress sync endpoint
  app.post('/api/progress/save', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Պրոգրեսը պահպանելու համար անհրաժեշտ է մուտք գործել։' });
        return;
      }

      const progressPayload = req.body?.progress;
      if (!progressPayload || typeof progressPayload !== 'object' || Array.isArray(progressPayload)) {
        res.status(400).json({ error: 'Պրոգրեսի տվյալները անվավեր են։' });
        return;
      }

      const displayNameOverride =
        typeof req.body?.display_name === 'string'
          ? req.body.display_name
          : typeof req.body?.displayName === 'string'
            ? req.body.displayName
            : undefined;

      const saved = await saveUserProgress(
        validation.username,
        progressPayload,
        displayNameOverride,
      );

      res.json({
        ok: true,
        username: saved.username,
        display_name: saved.display_name,
        profile: saved.progress,
        progress: saved.progress,
        updated_at: saved.updated_at,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Պրոգրեսը պահպանել չհաջողվեց։';
      res.status(500).json({ error: message });
    }
  });

  // 3. Profile lookup by authenticated username
  app.get('/api/profile', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const record = await getUserRecord(validation.username);
      if (!record) {
        res.status(404).json({ error: 'Օգտատիրոջ հաշիվը չի գտնվել։' });
        return;
      }
      res.json({
        username: record.username,
        display_name: record.display_name,
        profile: record.progress,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Տվյալների բեռնման սխալ։';
      res.status(500).json({ error: message });
    }
  });

  // 4. Record practice or mistake-bank answer
  app.post('/api/profile/answer', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
      const answer = req.body?.answer;

      if (!questionId || !isValidUserAnswer(answer)) {
        res.status(400).json({ error: 'Անվավեր հարցի կամ պատասխանի տվյալներ։' });
        return;
      }

      const { record } = await loginOrCreateUser(validation.displayName);
      const question =
        getQuestionById(questionId, record.progress.aiGeneratedQuestions) ??
        record.progress.mistakes[questionId]?.questionSnapshot;
      if (!question) {
        res.status(404).json({ error: 'Հարցը չի գտնվել հարցերի բանկում։' });
        return;
      }

      const result = await recordUserPracticeAnswer({
        username: record.username,
        question,
        answer,
      });
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Պատասխանի պահպանման սխալ։';
      res.status(400).json({ error: message });
    }
  });

  // 5. Save completed mock exam attempt
  app.post('/api/profile/exam', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const attempt = req.body?.attempt as MockExamAttempt | undefined;
      const questionIds = Array.isArray(req.body?.questionIds)
        ? (req.body.questionIds as string[])
        : [];
      const answers =
        req.body?.answers && typeof req.body.answers === 'object'
          ? (req.body.answers as Record<string, UserAnswerValue>)
          : {};

      if (!attempt || typeof attempt.id !== 'string' || questionIds.length === 0) {
        res.status(400).json({ error: 'Քննության արդյունքների տվյալները թերի են։' });
        return;
      }

      const { record } = await loginOrCreateUser(validation.displayName);
      const resolvedQuestions: ExamQuestion[] = [];
      for (const qId of questionIds) {
        const q = getQuestionById(qId, record.progress.aiGeneratedQuestions);
        if (q) resolvedQuestions.push(q);
      }

      const profile = await recordUserMockExamAttempt({
        username: record.username,
        attempt,
        questions: resolvedQuestions,
        answers,
      });
      res.json({ profile });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Քննության պահպանման սխալ։';
      res.status(400).json({ error: message });
    }
  });

  // 6. Manually mark mistake as resolved
  app.post('/api/profile/mistake/:questionId/resolve', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const profile = await resolveUserMistake(validation.username, req.params.questionId);
      res.json({ profile });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Սխալը թարմացնելու խափանում։';
      res.status(400).json({ error: message });
    }
  });

  // 7. Textbook PDF page text excerpt
  app.get('/api/pdf/excerpt', async (req, res) => {
    try {
      const textbookId = req.query.textbookId;
      const pageNum = Number(req.query.page);
      if (!isValidTextbookId(textbookId) || !Number.isFinite(pageNum)) {
        res.status(400).json({ error: 'Անվավեր դասագիրք կամ էջի համար։' });
        return;
      }
      const data = await extractTextbookPageText(textbookId, pageNum, false);
      res.json(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Դասագրքի էջը ընթերցել չհաջողվեց։';
      res.status(500).json({ error: message });
    }
  });

  // 8. Gemini AI: Instant detailed explanation for wrong or unanswered question
  app.post('/api/ai/explain', async (req, res) => {
    try {
      const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
      const rawUserAnswer = req.body?.userAnswer;
      const userAnswer =
        rawUserAnswer === null || rawUserAnswer === undefined
          ? null
          : isValidUserAnswer(rawUserAnswer)
            ? rawUserAnswer
            : undefined;

      if (!questionId || userAnswer === undefined) {
        res.status(400).json({ error: 'Անհրաժեշտ է հարցի և պատասխանի վավեր տվյալ։' });
        return;
      }

      const rawUsername = extractRequestUsername(req);
      const userRecord = rawUsername ? await getUserRecord(rawUsername) : null;
      const aiQuestions = userRecord?.progress.aiGeneratedQuestions ?? [];
      const question =
        getQuestionById(questionId, aiQuestions) ??
        userRecord?.progress.mistakes[questionId]?.questionSnapshot;

      if (!question) {
        res.status(404).json({ error: 'Հարցը չի գտնվել։' });
        return;
      }

      const explanation = await explainMistakeWithGemini(question, userAnswer);
      res.json({ explanation });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gemini AI բացատրությունը ստանալ չհաջողվեց։ Խնդրում ենք կրկին փորձել։';
      res.status(502).json({ error: message });
    }
  });

  // 9. Gemini AI: Dynamic non-repeating UFAR-calibrated chapter question generation
  app.post('/api/ai/generate-question', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const chapterId = typeof req.body?.chapterId === 'string' ? req.body.chapterId : '';
      const preferredSectionRaw = Number(req.body?.preferredSection);
      const preferredSection: ExamSection =
        preferredSectionRaw === 2 || preferredSectionRaw === 3 ? preferredSectionRaw : 1;

      if (!chapterId) {
        res.status(400).json({ error: 'Անհրաժեշտ է ընտրել գլուխը։' });
        return;
      }

      const { record } = await loginOrCreateUser(validation.displayName);
      const existing = getQuestionsByChapter(chapterId, record.progress.aiGeneratedQuestions).map(
        (q) => q.prompt,
      );

      const newQuestion = await generateChapterQuestionWithGemini({
        chapterId,
        preferredSection,
        existingPrompts: existing,
      });

      const updatedProfile = await saveAiQuestionToUser(record.username, newQuestion);
      res.json({ question: newQuestion, profile: updatedProfile });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Նոր հարց գեներացնել չհաջողվեց։ Խնդրում ենք կրկին փորձել։';
      res.status(502).json({ error: message });
    }
  });

  // 10. Gemini AI: Personalized theoretical guidance for repeated mistakes
  app.post('/api/ai/study-guidance', async (req, res) => {
    try {
      const rawUsername = extractRequestUsername(req);
      const validation = validateLoginName(rawUsername);
      if (!validation.valid) {
        res.status(401).json({ error: 'Անհրաժեշտ է մուտք գործել անունով։' });
        return;
      }

      const { record } = await loginOrCreateUser(validation.displayName);
      const activeMistakes = getActiveMistakes(record.progress);
      if (activeMistakes.length === 0) {
        res.status(400).json({ error: 'Ակտիվ սխալներ չկան անհատական ուղղորդման համար։' });
        return;
      }

      const guidance = await generateStudyGuidanceWithGemini({ activeMistakes });
      res.json({ guidance });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Անհատական ուղղորդումը ստանալ չհաջողվեց։ Խնդրում ենք կրկին փորձել։';
      res.status(502).json({ error: message });
    }
  });

  // Serve textbook PDFs from public/assets
  app.use(
    '/assets',
    express.static(path.resolve(__dirname, 'public', 'assets'), {
      maxAge: IS_PROD ? '7d' : 0,
    }),
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `UFAR Social Sciences Prep server listening on http://localhost:${PORT} (storage: ${userStore.mode})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
