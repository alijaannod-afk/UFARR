import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CHAPTERS,
  EXCLUDED_CHAPTER_IDS,
  LESSON_NOTES,
  TEXTBOOKS,
  getChapterById,
  getTextbookPdfPageUrl,
} from '../src/data/curriculum.ts';
import type {
  AiExplanationResult,
  AiStudyGuidanceResult,
  ExamQuestion,
  ExamSection,
  MistakeRecord,
  UserAnswerValue,
} from '../src/types/curriculum.ts';
import { extractTextbookPageText } from './pdfExtractor.ts';

// Both are active free-tier text models per @google/genai guidelines.
// gemini-3.5-flash-lite has high throughput & low latency (~3s), avoiding
// gemini-4-hydrogen's strict 20 RPD free-tier cap while still falling back automatically.
const FAST_MODEL = 'gemini-3.5-flash-lite';
const REASONING_MODEL = 'gemini-4-hydrogen';

const modelCooldownUntil: Record<string, number> = {};
const explanationCache = new Map<string, AiExplanationResult>();
const MAX_EXPLANATION_CACHE = 200;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY-ը կարգավորված չէ սերվերում։ Խնդրում ենք ստուգել բանալին AI Studio-ի Settings > Secrets բաժնում։',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const n = Number((err as { status?: unknown }).status);
    if (Number.isFinite(n)) return n;
  }
  if (err instanceof Error) {
    if (err.message.includes('429') || err.message.includes('RESOURCE_EXHAUSTED')) return 429;
    if (err.message.includes('403') || err.message.includes('PERMISSION_DENIED')) return 403;
    if (err.message.includes('400') || err.message.includes('API_KEY_INVALID')) return 400;
    if (err.message.includes('404') || err.message.includes('NOT_FOUND')) return 404;
  }
  return undefined;
}

function formatFriendlyGeminiError(err: unknown): Error {
  const status = getErrorStatus(err);
  const rawMsg = err instanceof Error ? err.message : '';

  if (status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    return new Error(
      'Gemini API բանալին անվավեր է կամ թույլտվություն չունի։ Խնդրում ենք ստուգել բանալին Settings > Secrets բաժնում։',
    );
  }
  if (status === 503 || rawMsg.includes('UNAVAILABLE')) {
    return new Error(
      'Gemini սերվերը պահի դրությամբ ծանրաբեռնված է։ Խնդրում ենք մի քանի վայրկյան անց կրկին սեղմել։',
    );
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return new Error(
      'Gemini API-ի անվճար հարցումների օրական կամ րոպեական սահմանաչափը ժամանակավորապես սպառվել է։ Փորձեք քիչ անց կամ ընտրեք վճարովի բանալի Settings > Secrets բաժնում։',
    );
  }
  if (err instanceof Error && err.message && !err.message.startsWith('{"error"')) {
    return err;
  }
  return new Error('Gemini արհեստական բանականության հետ կապի ժամանակավոր խափանում։ Խնդրում ենք կրկին փորձել։');
}

function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil[model] ?? 0;
  return Date.now() < until;
}

function markModelCooldown(model: string, durationMs = 15 * 60 * 1000): void {
  modelCooldownUntil[model] = Date.now() + durationMs;
}

async function generateWithFallback(params: {
  preferredOrder: string[];
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  thinkingLevel: ThinkingLevel;
}): Promise<string> {
  const ai = getAiClient();
  const candidates = params.preferredOrder.filter((m) => !isModelInCooldown(m));
  const orderedModels = candidates.length > 0 ? candidates : params.preferredOrder;

  let primaryError: unknown;
  let lastError: unknown;

  for (let modelIdx = 0; modelIdx < orderedModels.length; modelIdx++) {
    const model = orderedModels[modelIdx];
    const maxAttempts = model === FAST_MODEL ? 4 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const effectiveThinking =
          attempt >= 2 && params.thinkingLevel === ThinkingLevel.MEDIUM
            ? ThinkingLevel.LOW
            : params.thinkingLevel;

        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
            thinkingConfig: { thinkingLevel: effectiveThinking },
          },
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('Gemini-ն վերադարձրեց դատարկ պատասխան։');
        }
        return text;
      } catch (err: unknown) {
        lastError = err;
        if (modelIdx === 0) primaryError = err;
        const status = getErrorStatus(err);

        // Immediately switch model on quota exhaustion (429) without slow retries
        if (status === 429) {
          markModelCooldown(model);
          break;
        }
        // Auth / invalid key errors won't be fixed by retrying or switching models
        if (status === 403 || (status === 400 && String(err).includes('API_KEY_INVALID'))) {
          throw formatFriendlyGeminiError(err);
        }
        // Transient 5xx / 503 overload: retry with progressive backoff
        if ((status === undefined || status >= 500) && attempt < maxAttempts - 1) {
          const delayMs = 800 * Math.pow(1.8, attempt) + Math.floor(Math.random() * 250);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
        break;
      }
    }
  }

  // If primary failed with transient 503 and fallback hit 429, surface the true 503 cause
  const primaryStatus = getErrorStatus(primaryError);
  const lastStatus = getErrorStatus(lastError);
  if (primaryStatus === 503 && lastStatus === 429) {
    throw formatFriendlyGeminiError(primaryError);
  }
  throw formatFriendlyGeminiError(lastError);
}

function parseJsonResponse<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function formatQuestionForPrompt(question: ExamQuestion): string {
  if (question.type === 'mcq') {
    const opts = question.options.map((o) => `${o.key}) ${o.text}`).join('\n');
    return `Հարց (${question.section}-ին/րդ հատված, ${question.points} միավոր):\n${question.prompt}\nՏարբերակներ:\n${opts}\nՃիշտ պատասխան՝ ${question.correctOption}`;
  }
  const left = question.leftItems.map((l) => `${l.id}. ${l.text}`).join('\n');
  const right = question.rightItems.map((r) => `${r.id}) ${r.text}`).join('\n');
  const pairs = Object.entries(question.correctPairs)
    .map(([k, v]) => `${k} → ${v}`)
    .join(', ');
  return `Համապատասխանեցման առաջադրանք (3-րդ հատված, 4 միավոր):\n${question.prompt}\nՁախ սյունակ:\n${left}\nԱջ սյունակ:\n${right}\nՃիշտ զույգեր՝ ${pairs}`;
}

function formatUserAnswerForPrompt(
  question: ExamQuestion,
  answer: UserAnswerValue | null | undefined,
): string {
  if (!answer) {
    return 'Դիմորդը այս հարցին պատասխան չի նշել (բաց է թողել)։';
  }
  if (question.type === 'mcq' && answer.type === 'mcq') {
    const pickedOpt = question.options.find((o) => o.key === answer.selected);
    return `Դիմորդը ընտրել է՝ ${answer.selected}) ${pickedOpt?.text ?? ''}`;
  }
  if (question.type === 'matching' && answer.type === 'matching') {
    const pairs = (['1', '2', '3', '4'] as const)
      .map((k) => `${k} → ${answer.pairs[k] ?? 'չի նշվել'}`)
      .join(', ');
    return `Դիմորդի նշած զույգերը՝ ${pairs}`;
  }
  return 'Դիմորդը պատասխան չի նշել։';
}

export async function explainMistakeWithGemini(
  question: ExamQuestion,
  userAnswer: UserAnswerValue | null | undefined,
): Promise<AiExplanationResult> {
  const cacheKey = `${question.id}::${JSON.stringify(userAnswer ?? null)}`;
  const cached = explanationCache.get(cacheKey);
  if (cached) return cached;

  const book = TEXTBOOKS[question.textbookId];
  const chapter = getChapterById(question.chapterId);
  const extracted = await extractTextbookPageText(question.textbookId, question.pageNumber, true);

  const systemInstruction = `Դուք Հայաստանում Ֆրանսիական համալսարանի (UFAR) «Հասարակագիտություն» առարկայի ընդունելության քննության փորձառու դասախոս-փորձագետ եք։
ԽԻՍՏ ՊԱՀԱՆՋՆԵՐ․
1. Ամբողջ պատասխանը պետք է լինի գրագետ, հստակ և ակադեմիական հայերենով։
2. Աղբյուրների խիստ համապատասխանություն. հիմնվեք ԲԱՑԱՌԱՊԵՍ տրամադրված դասագրքի էջի հատվածի, հիմնական բացատրության և UFAR-ի քննական նյութի վրա։ ՄԻ ՀՈՐԻՆԵՔ փաստեր, հոդվածների համարներ կամ էջերի համարներ։
3. Բացահայտեք հարցի տրամաբանական, գաղափարական կամ իրավական «ծուղակը» (օրինակ՝ «չէ», «սխալ է», նման հասկացությունների կամ գաղափարախոսությունների սահմանազատում, իրավական ժամկետների կամ լիազորությունների նուրբ տարբերություն)։
4. Հակիրճ ու հստակ պարզաբանեք՝ ինչու է դիմորդի ընտրությունը սխալ (կամ բաց թողնված), ինչու է ճիշտ պատասխանը ճիշտ, տվեք հիշելու գործնական մեթոդ (memoryTip) և կրկնելու ենթաթեմա (followUpConcept)։`;

  const userPrompt = `${formatQuestionForPrompt(question)}

${formatUserAnswerForPrompt(question, userAnswer)}

Հիմնական բացատրություն՝ ${question.explanation}
Աղբյուր՝ ${question.sourceLabel}
Դասագիրք՝ ${book.shortTitle} (${book.authors})
Գլուխ՝ ${chapter ? `${chapter.number}. ${chapter.title}` : question.topicTitle}
Էջ՝ ${question.pageNumber}

Դասագրքի տվյալ էջի հատվածը՝
${extracted.text ? extracted.text.slice(0, 1800) : 'Դասագրքի էջի տեքստը հասանելի չէ, հիմնվիր ներկայացված հիմնական բացատրության և թեմայի վրա։'}`;

  const rawText = await generateWithFallback({
    preferredOrder: [FAST_MODEL, REASONING_MODEL],
    contents: userPrompt,
    systemInstruction,
    thinkingLevel: ThinkingLevel.LOW,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        whyWrong: {
          type: Type.STRING,
          description:
            'Մանրամասն բացատրություն հայերենով, թե ինչու է դիմորդի պատասխանը սխալ կամ ինչ ծուղակ կար հարցում',
        },
        whyCorrect: {
          type: Type.STRING,
          description:
            'Հստակ ակադեմիական հիմնավորում հայերենով, թե ինչու է ճիշտ պատասխանը ճիշտ՝ հղում անելով նյութին',
        },
        memoryTip: {
          type: Type.STRING,
          description: 'Կարճ, հեշտ հիշվող քննական հուշում հայերենով',
        },
        followUpConcept: {
          type: Type.STRING,
          description: 'Հարակից կարևոր հասկացություն կամ ենթաթեմա, որը խորհուրդ է տրվում կրկնել',
        },
      },
      required: ['whyWrong', 'whyCorrect', 'memoryTip', 'followUpConcept'],
    },
  });

  const parsed = parseJsonResponse<{
    whyWrong: string;
    whyCorrect: string;
    memoryTip: string;
    followUpConcept: string;
  }>(rawText);

  const result: AiExplanationResult = {
    whyWrong: parsed.whyWrong,
    whyCorrect: parsed.whyCorrect,
    memoryTip: parsed.memoryTip,
    followUpConcept: parsed.followUpConcept,
    textbookReference: {
      textbookTitle: book.shortTitle,
      chapterTitle: chapter ? `${chapter.number}. ${chapter.title}` : question.topicTitle,
      pageNumber: question.pageNumber,
      pdfUrl: getTextbookPdfPageUrl(question.textbookId, question.pageNumber),
    },
  };

  if (explanationCache.size >= MAX_EXPLANATION_CACHE) {
    const firstKey = explanationCache.keys().next().value;
    if (firstKey) explanationCache.delete(firstKey);
  }
  explanationCache.set(cacheKey, result);

  return result;
}

async function extractChapterContextPages(
  textbookId: 'grade9' | 'grade10' | 'grade11',
  pageStart: number,
  pageEnd: number,
): Promise<{ anchorPage: number; pagesText: string; validPages: number[] }> {
  const span = Math.max(1, pageEnd - pageStart + 1);
  const anchorPage = Math.min(pageEnd, pageStart + Math.floor(Math.random() * span));
  const candidatePages = Array.from(
    new Set(
      [anchorPage, anchorPage < pageEnd ? anchorPage + 1 : Math.max(pageStart, anchorPage - 1)].filter(
        (p) => p >= pageStart && p <= pageEnd,
      ),
    ),
  ).sort((a, b) => a - b);

  const chunks: string[] = [];
  const validPages: number[] = [];

  for (const p of candidatePages) {
    const ext = await extractTextbookPageText(textbookId, p, false);
    if (ext.text && ext.text.trim().length > 60) {
      validPages.push(p);
      chunks.push(`--- [ԷՋ ${p}] ---\n${ext.text.slice(0, 1600)}`);
    }
  }

  return {
    anchorPage: validPages[0] ?? anchorPage,
    pagesText: chunks.join('\n\n'),
    validPages: validPages.length > 0 ? validPages : [anchorPage],
  };
}

function isBijection(pairs: Array<'ա' | 'բ' | 'գ' | 'դ'>): boolean {
  return pairs.length === 4 && new Set(pairs).size === 4;
}

const FORBIDDEN_TECHNICAL_PATTERNS: RegExp[] = [
  /դասագրք(?:ի|ում|ը)\s+հեղինակ/i,
  /գրք(?:ի|ում|ը)\s+հեղինակ/i,
  /հեղինակային\s+խումբ/i,
  /հրատարակչություն/i,
  /խմբագիր/i,
  /տպագրության\s+տարեթիվ/i,
  /էջերի\s+քանակ/i,
  /դասագրքի\s+կառուցվածք/i,
  /\bISBN\b/i,
  /\bQR\b/i,
  /Զանգակ/i,
  /Գյուլբուդաղյան/i,
  /Գալստյան/i,
  /Մանուչարյան/i,
  /Բարսեղյան/i,
  /Թովմասյան/i,
];

function isForbiddenTechnicalQuestion(parts: string[]): boolean {
  const combined = parts.join(' ');
  return FORBIDDEN_TECHNICAL_PATTERNS.some((re) => re.test(combined));
}

export async function generateChapterQuestionWithGemini(params: {
  chapterId: string;
  preferredSection: ExamSection;
  existingPrompts: string[];
}): Promise<ExamQuestion> {
  if (EXCLUDED_CHAPTER_IDS.has(params.chapterId)) {
    throw new Error('Այս թեման ներառված չէ UFAR-ի քննական ծրագրում։');
  }

  const chapter = getChapterById(params.chapterId);
  if (!chapter) {
    throw new Error('Ընտրված գլուխը չի գտնվել կամ ներառված չէ քննական ծրագրում։');
  }

  const book = TEXTBOOKS[chapter.textbookId];
  const chapterLessons = LESSON_NOTES.filter((l) => l.chapterId === chapter.id);
  const { anchorPage, pagesText, validPages } = await extractChapterContextPages(
    chapter.textbookId,
    chapter.pageStart,
    chapter.pageEnd,
  );

  const lessonsContext = chapterLessons
    .map(
      (l) =>
        `${l.code} «${l.title}» (էջ ${l.pageStart}–${l.pageEnd}): ${l.summary} Հիմնական փաստեր՝ ${l.keyPoints.join(' ')}`,
    )
    .join('\n\n');

  const avoidList = params.existingPrompts
    .slice(0, 25)
    .map((p, idx) => `${idx + 1}. ${p}`)
    .join('\n');

  const isMatching = params.preferredSection === 3;
  const lessonId = chapterLessons[0]?.id ?? chapter.lessonIds[0] ?? `${chapter.id}-l1`;

  if (isMatching) {
    const systemInstruction = `Դուք Հայաստանում Ֆրանսիական համալսարանի (UFAR) «Հասարակագիտություն» ընդունելության քննության պաշտոնական թեստերի ավագ հեղինակ եք։
Կազմեք 1 ԲԱՑԱՐՁԱԿ ՆՈՐ, չկրկնվող, բարձր բարդության 3-րդ հատվածի (4 միավորանոց) համապատասխանեցման առաջադրանք՝ 4 ձախ կետով (1, 2, 3, 4) և 4 աջ կետով (ա, բ, գ, դ)։

ԽԻՍՏ ՊԱՀԱՆՋՆԵՐ․
1. ԱՂԲՅՈՒՐՆԵՐԻ ԽԻՍՏ ՀԱՄԱՊԱՏԱՍԽԱՆՈՒԹՅՈՒՆ (Source Grounding)․ օգտագործեք ԲԱՑԱՌԱՊԵՍ ստորև տրված դասագրքի էջերի բառացի բովանդակությունն ու գլխի ամփոփումը։ ԱՐԳԵԼՎՈՒՄ Է հորինել փաստեր, տարեթվեր կամ էջերի համարներ։ «pageNumber» դաշտում նշեք ճշգրիտ այն էջի համարը տրված էջերից ([${validPages.join(', ')}]), որտեղից վերցված է նյութը։
2. ԲԱՐԴ ՏՐԱՄԱԲԱՆԱԿԱՆ ԵՎ ԳԱՂԱՓԱՐԱԿԱՆ ՄԱԿԱՐԴԱԿ (UFAR ՕՐԻԳԻՆԱԼ ՈՃ)․ 4 զույգերը պետք է լինեն խորը գաղափարական, իրավական, քաղաքագիտական, փիլիսոփայական կամ տնտեսագիտական իրար մոտ հասկացություններ (օրինակ՝ գաղափարախոսությունների/մտածողների առանցքային թեզեր, իրավունքի ինստիտուտներ, սահմանադրական լիազորություններ), որպեսզի բացառվի պատահական գուշակումը։
3. ՏԵԽՆԻԿԱԿԱՆ ՀԱՐՑԵՐԻ ԲԱՑԱՌՁԱԿ ԱՐԳԵԼՔ․ ԽՍՏԻՎ ԱՐԳԵԼՎՈՒՄ են դասագրքի հեղինակների, խմբագիրների, հրատարակչության, տպագրության տարեթվի, գլուխների համարակալման, էջերի քանակի, QR կոդերի, ISBN-ի կամ գրքի տեխնիկական կառուցվածքի մասին ցանկացած ձևակերպումներ։
4. ՄԵԿ-ԱՌ-ՄԵԿ ՀԱՄԱՊԱՏԱՍԽԱՆՈՒԹՅՈՒՆ․ match1, match2, match3, match4 արժեքները ՊԵՏՔ Է լինեն «ա», «բ», «գ», «դ» տառերի չկրկնվող տեղափոխություն (յուրաքանչյուր տառը՝ ճիշտ մեկ անգամ)։
5. ԼԵԶՈՒ․ 100% գրագետ ակադեմիական հայերեն։`;

    const userPrompt = `Դասագիրք՝ ${book.shortTitle}
Գլուխ՝ ${chapter.number}. ${chapter.title} (էջ ${chapter.pageStart}–${chapter.pageEnd})

Դասագրքի ստուգված էջերի բառացի տեքստը՝
${pagesText || 'Օգտագործիր միայն գլխի ստորև տրված ամփոփումը։'}

Գլխի ամփոփում՝
${lessonsContext}

Արդեն գոյություն ունեցող հարցեր (ՄԻ ԿՐԿՆԻՐ դրանք)՝
${avoidList || 'Չկան'}`;

    const schema = {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: 'Համապատասխանեցման առաջադրանքի հստակ ձևակերպում հայերենով',
        },
        pageNumber: {
          type: Type.INTEGER,
          description: `Դասագրքի ստուգված էջի համարը (${validPages.join(', ')} էջերից կամ ${chapter.pageStart}–${chapter.pageEnd} տիրույթից)`,
        },
        left1: { type: Type.STRING },
        left2: { type: Type.STRING },
        left3: { type: Type.STRING },
        left4: { type: Type.STRING },
        rightA: { type: Type.STRING },
        rightB: { type: Type.STRING },
        rightG: { type: Type.STRING },
        rightD: { type: Type.STRING },
        match1: { type: Type.STRING, enum: ['ա', 'բ', 'գ', 'դ'] },
        match2: { type: Type.STRING, enum: ['ա', 'բ', 'գ', 'դ'] },
        match3: { type: Type.STRING, enum: ['ա', 'բ', 'գ', 'դ'] },
        match4: { type: Type.STRING, enum: ['ա', 'բ', 'գ', 'դ'] },
        explanation: {
          type: Type.STRING,
          description: 'Հստակ բացատրություն հայերենով՝ բոլոր 4 զույգերի դասագրքային հիմնավորմամբ',
        },
      },
      required: [
        'prompt',
        'pageNumber',
        'left1',
        'left2',
        'left3',
        'left4',
        'rightA',
        'rightB',
        'rightG',
        'rightD',
        'match1',
        'match2',
        'match3',
        'match4',
        'explanation',
      ],
    };

    type MatchingParsed = {
      prompt: string;
      pageNumber: number;
      left1: string;
      left2: string;
      left3: string;
      left4: string;
      rightA: string;
      rightB: string;
      rightG: string;
      rightD: string;
      match1: 'ա' | 'բ' | 'գ' | 'դ';
      match2: 'ա' | 'բ' | 'գ' | 'դ';
      match3: 'ա' | 'բ' | 'գ' | 'դ';
      match4: 'ա' | 'բ' | 'գ' | 'դ';
      explanation: string;
    };

    let parsed: MatchingParsed | null = null;
    for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
      const rawText = await generateWithFallback({
        preferredOrder: [FAST_MODEL, REASONING_MODEL],
        contents: userPrompt,
        systemInstruction,
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: schema,
      });
      const candidate = parseJsonResponse<MatchingParsed>(rawText);
      const isCleanContent = !isForbiddenTechnicalQuestion([
        candidate.prompt,
        candidate.left1,
        candidate.left2,
        candidate.left3,
        candidate.left4,
        candidate.rightA,
        candidate.rightB,
        candidate.rightG,
        candidate.rightD,
      ]);
      if (
        isCleanContent &&
        isBijection([candidate.match1, candidate.match2, candidate.match3, candidate.match4])
      ) {
        parsed = candidate;
        break;
      }
    }

    if (!parsed) {
      throw new Error('Չհաջողվեց կազմել վավեր 4×4 համապատասխանեցման աղյուսակ։ Խնդրում ենք կրկին փորձել։');
    }

    const clampedPage = validPages.includes(Number(parsed.pageNumber))
      ? Number(parsed.pageNumber)
      : Math.max(chapter.pageStart, Math.min(chapter.pageEnd, Number(parsed.pageNumber) || anchorPage));

    return {
      id: `ai-m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type: 'matching',
      section: 3,
      points: 4,
      difficulty: 'matching',
      textbookId: chapter.textbookId,
      chapterId: chapter.id,
      lessonId,
      topicTitle: chapter.title,
      pageNumber: clampedPage,
      sourceLabel: `Gemini AI · ${book.shortTitle}, էջ ${clampedPage}`,
      prompt: parsed.prompt,
      leftItems: [
        { id: '1', text: parsed.left1 },
        { id: '2', text: parsed.left2 },
        { id: '3', text: parsed.left3 },
        { id: '4', text: parsed.left4 },
      ],
      rightItems: [
        { id: 'ա', text: parsed.rightA },
        { id: 'բ', text: parsed.rightB },
        { id: 'գ', text: parsed.rightG },
        { id: 'դ', text: parsed.rightD },
      ],
      correctPairs: {
        '1': parsed.match1,
        '2': parsed.match2,
        '3': parsed.match3,
        '4': parsed.match4,
      },
      explanation: parsed.explanation,
      isAiGenerated: true,
    };
  }

  // MCQ Section 1 (1 pt) or Section 2 (2 pt analytical / trap case study)
  const isAnalytical = params.preferredSection === 2;
  const trapStyleHint = isAnalytical
    ? `Կազմեք ԲԱՐԴ 2-րդ հատվածի (2 միավորանոց) խորը վերլուծական, գաղափարական կամ իրավիճակային (case study) ծուղակային հարց՝ UFAR-ի իրական քննական թեստերի բարդության սանդղակով․
- Իրավիճակային կեյս (օրինակ՝ իրավական, սահմանադրական, քաղաքական կամ տնտեսական կոնկրետ կոնֆլիկտ, որտեղ կողմերի իրավունքների կամ սկզբունքների սահմանազատումը պահանջում է տրամաբանական կիրառում, իսկ սխալ տարբերակներից մեկը թվում է հնարավոր, բայց իրավաբանորեն/տեսականորեն սխալ է՝ օրինակ «իրավունք ունի հրաժարվել» ընդդեմ «արգելվում է ցուցմունք տալ»)։
- Կամ բարդ տրամաբանական-գաղափարական համադրություն («Հետևյալ դատողություններից ո՞րն է սխալ/ճիշտ», որտեղ բոլոր 4 պնդումները գիտական ու համոզիչ են, և միայն մեկն է պարունակում նուրբ հայեցակարգային կամ տրամաբանական շեղում)։`
    : `Կազմեք ԲԱՐԴ 1-ին հատվածի (1 միավորանոց) տրամաբանական-գաղափարական ծուղակային հարց՝ UFAR-ի իրական քննական թեստերի տրամաբանությամբ․
- Օգտագործեք UFAR-ի օրիգինալ թեստերի ծուղակային մեխանիզմներից մեկը՝
  1) ժխտական բացառման հարց («Նշվածներից ո՞րը ... չէ», «Հետևյալ դատողություններից ո՞րն է սխալ», «Սկզբունքներից չէ...»),
  2) բաղադրյալ տարբերակ («դ) ճիշտ են ա և բ պատասխանները», «դ) ճիշտ են բ և գ պատասխանները», «դ) բոլոր պատասխանները ճիշտ են» կամ «դ) ճիշտ պատասխանը բացակայում է»),
  3) նուրբ գաղափարական, փիլիսոփայական, իրավական կամ քաղաքագիտական սահմանազատում (օրինակ՝ ազգայնականություն ընդդեմ ազգայնամոլության, իմպերատիվ ընդդեմ դիսպոզիտիվ մեթոդի, առոչինչ ընդդեմ վիճահարույց գործարքի, աշխարհայացք ընդդեմ գաղափարախոսության)։
- ԱՐԳԵԼՎՈՒՄ են պարզունակ, ակնհայտ կամ մակերեսային սխալ տարբերակները։`;

  const systemInstruction = `Դուք Հայաստանում Ֆրանսիական համալսարանի (UFAR) «Հասարակագիտություն» ընդունելության քննության պաշտոնական թեստերի ավագ հեղինակ եք։
${trapStyleHint}

ԽԻՍՏ ՊԱՀԱՆՋՆԵՐ․
1. ԱՂԲՅՈՒՐՆԵՐԻ ԽԻՍՏ ՀԱՄԱՊԱՏԱՍԽԱՆՈՒԹՅՈՒՆ (Source Grounding)․ բոլոր փաստերը, սահմանումները, թվերն ու տերմինները պետք է ԲԱՑԱՌԱՊԵՍ բխեն ստորև տրված դասագրքի էջերի բառացի տեքստից և գլխի ամփոփումից։ ԱՐԳԵԼՎՈՒՄ Է հորինել փաստեր կամ էջերի համարներ։ «pageNumber» դաշտում նշեք ճշգրիտ այն էջի համարը ([${validPages.join(', ')}]), որտեղ գտնվում է տվյալ փաստը։
2. ՏԵԽՆԻԿԱԿԱՆ ՀԱՐՑԵՐԻ ԲԱՑԱՌՁԱԿ ԱՐԳԵԼՔ․ ԽՍՏԻՎ ԱՐԳԵԼՎՈՒՄ են դասագրքի հեղինակների, խմբագիրների, հրատարակչության, տպագրության տարեթվի, գլուխների համարակալման, էջերի քանակի, QR կոդերի, ISBN-ի կամ գրքի տեխնիկական կառուցվածքի մասին ցանկացած հարցեր։ Հարցը ՊԵՏՔ Է լինի ամբողջովին բովանդակային, տրամաբանական և գաղափարական։
3. ՄԻԱՐԺԵՔ ՃԻՇՏ ՊԱՏԱՍԽԱՆ․ 4 տարբերակներից (ա, բ, գ, դ) ՄԻԱՅՆ ՄԵԿՆ է աներկբա ճիշտ՝ առանց երկիմաստության։ Բացատրության մեջ հստակ նշեք, թե ինչու է ճիշտ ընտրված տարբերակը և որտեղ է հարցի ծուղակը։
4. ԼԵԶՈՒ․ 100% գրագետ ակադեմիական հայերեն։`;

  const userPrompt = `Դասագիրք՝ ${book.shortTitle}
Գլուխ՝ ${chapter.number}. ${chapter.title} (էջ ${chapter.pageStart}–${chapter.pageEnd})

Դասագրքի ստուգված էջերի բառացի տեքստը՝
${pagesText || 'Օգտագործիր միայն գլխի ստորև տրված ամփոփումը։'}

Գլխի ամփոփում՝
${lessonsContext}

Արդեն գոյություն ունեցող հարցեր (ՄԻ ԿՐԿՆԻՐ դրանք և դրանց թեմաներն ուղղակիորեն)՝
${avoidList || 'Չկան'}`;

  type McqParsed = {
    prompt: string;
    optionA: string;
    optionB: string;
    optionG: string;
    optionD: string;
    correctOption: 'ա' | 'բ' | 'գ' | 'դ';
    pageNumber: number;
    explanation: string;
  };

  const mcqSchema = {
    type: Type.OBJECT,
    properties: {
      prompt: { type: Type.STRING, description: 'Հարցի հստակ, բարդ, տրամաբանական-գաղափարական ծուղակային ձևակերպումը հայերենով' },
      optionA: { type: Type.STRING, description: 'ա տարբերակի տեքստը (առանց «ա)» նախածանցի)' },
      optionB: { type: Type.STRING, description: 'բ տարբերակի տեքստը (առանց «բ)» նախածանցի)' },
      optionG: { type: Type.STRING, description: 'գ տարբերակի տեքստը (առանց «գ)» նախածանցի)' },
      optionD: { type: Type.STRING, description: 'դ տարբերակի տեքստը (առանց «դ)» նախածանցի)' },
      correctOption: { type: Type.STRING, enum: ['ա', 'բ', 'գ', 'դ'] },
      pageNumber: {
        type: Type.INTEGER,
        description: `Դասագրքի ստուգված էջի համարը (${validPages.join(', ')} էջերից կամ ${chapter.pageStart}–${chapter.pageEnd} տիրույթից)`,
      },
      explanation: {
        type: Type.STRING,
        description: 'Մանրամասն դասագրքային բացատրություն հայերենով՝ բացահայտելով ծուղակը և սխալ տարբերակների խնդիրը',
      },
    },
    required: [
      'prompt',
      'optionA',
      'optionB',
      'optionG',
      'optionD',
      'correctOption',
      'pageNumber',
      'explanation',
    ],
  };

  let parsed: McqParsed | null = null;
  for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
    const rawText = await generateWithFallback({
      preferredOrder: [FAST_MODEL, REASONING_MODEL],
      contents:
        tryIdx === 0
          ? userPrompt
          : `${userPrompt}\n\nՈՒՇԱԴՐՈՒԹՅՈՒՆ․ նախորդ փորձը մերժվեց, քանի որ պարունակում էր տեխնիկական/դասագրքի հեղինակների մասին հարց։ Կազմիր ԲԱՑԱՌԱՊԵՍ գաղափարական, տրամաբանական և բովանդակային հարց։`,
      systemInstruction,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: mcqSchema,
    });
    const candidate = parseJsonResponse<McqParsed>(rawText);
    if (
      !isForbiddenTechnicalQuestion([
        candidate.prompt,
        candidate.optionA,
        candidate.optionB,
        candidate.optionG,
        candidate.optionD,
      ])
    ) {
      parsed = candidate;
      break;
    }
  }

  if (!parsed) {
    throw new Error('Չհաջողվեց կազմել բովանդակային քննական հարց։ Խնդրում ենք կրկին փորձել։');
  }

  const clampedPage = validPages.includes(Number(parsed.pageNumber))
    ? Number(parsed.pageNumber)
    : Math.max(chapter.pageStart, Math.min(chapter.pageEnd, Number(parsed.pageNumber) || anchorPage));

  return {
    id: `ai-q-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    type: 'mcq',
    section: isAnalytical ? 2 : 1,
    points: isAnalytical ? 2 : 1,
    difficulty: isAnalytical ? 'analytical' : 'basic',
    textbookId: chapter.textbookId,
    chapterId: chapter.id,
    lessonId,
    topicTitle: chapter.title,
    pageNumber: clampedPage,
    sourceLabel: `Gemini AI · ${book.shortTitle}, էջ ${clampedPage}`,
    prompt: parsed.prompt,
    options: [
      { key: 'ա', text: parsed.optionA },
      { key: 'բ', text: parsed.optionB },
      { key: 'գ', text: parsed.optionG },
      { key: 'դ', text: parsed.optionD },
    ],
    correctOption: parsed.correctOption,
    explanation: parsed.explanation,
    isAiGenerated: true,
  };
}

export async function generateStudyGuidanceWithGemini(params: {
  activeMistakes: MistakeRecord[];
}): Promise<AiStudyGuidanceResult> {
  if (params.activeMistakes.length === 0) {
    throw new Error('Ակտիվ սխալներ չկան ուղղորդում կազմելու համար։');
  }

  const mistakesSummary = params.activeMistakes
    .slice(0, 12)
    .map((m, i) => {
      const book = TEXTBOOKS[m.questionSnapshot.textbookId];
      const ch = CHAPTERS.find((c) => c.id === m.questionSnapshot.chapterId);
      return `${i + 1}. [chapterId=${m.questionSnapshot.chapterId} | ${book.shortTitle}, ${ch ? `${ch.number}. ${ch.title}` : m.questionSnapshot.topicTitle}, էջ ${m.questionSnapshot.pageNumber}] (սխալվել է ${m.wrongCount} անգամ) — ${m.questionSnapshot.prompt}`;
    })
    .join('\n');

  const systemInstruction = `Դուք Հայաստանում Ֆրանսիական համալսարանի (UFAR) «Հասարակագիտություն» ընդունելության քննության անհատական մենթոր-դասախոս եք։
Վերլուծեք դիմորդի կրկնվող սխալները և տրամադրեք գործնական, հստակ, գրագետ հայերենով կազմված տեսական ուղղորդում։
ԽԻՍՏ ՊԱՀԱՆՋ․ օգտագործեք ԲԱՑԱՌԱՊԵՍ ստորև նշված սխալների դասագրքերի անվանումները, chapterId-ները և էջերի համարները․ ՄԻ ՀՈՐԻՆԵՔ էջերի համարներ։`;

  const userPrompt = `Դիմորդի ակտիվ սխալները «Սխալների բանկից»՝
${mistakesSummary}

Կազմիր անհատական տեսական ուղղորդում և գործողությունների կարճ պլան։`;

  const rawText = await generateWithFallback({
    preferredOrder: [FAST_MODEL, REASONING_MODEL],
    contents: userPrompt,
    systemInstruction,
    thinkingLevel: ThinkingLevel.LOW,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        summary: {
          type: Type.STRING,
          description: '2-3 նախադասությամբ ընդհանուր վերլուծություն դիմորդի հիմնական թույլ կողմերի մասին',
        },
        priorityTopics: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              chapterId: { type: Type.STRING },
              topicTitle: { type: Type.STRING },
              textbookTitle: { type: Type.STRING },
              pageNumber: { type: Type.INTEGER },
              advice: { type: Type.STRING },
            },
            required: ['chapterId', 'topicTitle', 'textbookTitle', 'pageNumber', 'advice'],
          },
        },
        actionPlan: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3-4 հստակ, հերթական քայլ քննությանը պատրաստվելու համար',
        },
      },
      required: ['summary', 'priorityTopics', 'actionPlan'],
    },
  });

  const parsed = parseJsonResponse<AiStudyGuidanceResult>(rawText);

  const validChapterIds = new Set(CHAPTERS.map((c) => c.id));
  const fallbackChapterId = params.activeMistakes[0].questionSnapshot.chapterId;

  return {
    summary: parsed.summary,
    priorityTopics: (parsed.priorityTopics ?? []).slice(0, 4).map((item, idx) => {
      const matchedMistake =
        params.activeMistakes.find((m) => m.questionSnapshot.chapterId === item.chapterId) ??
        params.activeMistakes[idx] ??
        params.activeMistakes[0];
      return {
        chapterId: validChapterIds.has(item.chapterId)
          ? item.chapterId
          : matchedMistake.questionSnapshot.chapterId || fallbackChapterId,
        topicTitle: item.topicTitle,
        textbookTitle: TEXTBOOKS[matchedMistake.questionSnapshot.textbookId].shortTitle,
        pageNumber: matchedMistake.questionSnapshot.pageNumber,
        advice: item.advice,
      };
    }),
    actionPlan: (parsed.actionPlan ?? []).slice(0, 5),
  };
}
