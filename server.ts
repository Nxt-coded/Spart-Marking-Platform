import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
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

function formatReadableGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);

  // Try extracting embedded JSON error payload from SDK messages
  let code = 500;
  let parsedMsg = raw;

  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const obj = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (obj?.error?.code) code = obj.error.code;
      if (obj?.error?.message) parsedMsg = obj.error.message;
    }
  } catch {
    // Keep raw message if not JSON
  }

  if (code === 503 || raw.includes('UNAVAILABLE') || raw.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message:
        'The AI grading service is experiencing a temporary demand spike. Please click Retry to grade this page.',
    };
  }

  if (code === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Rate limit reached for grading requests. Please wait a few seconds and retry the remaining pages.',
    };
  }

  if (code === 400 && raw.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: 'Invalid Gemini API key. Please verify your key in Settings > Secrets.',
    };
  }

  return { status: code >= 400 && code < 600 ? code : 500, message: parsedMsg };
}

function isRetryableGeminiError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('503') ||
    text.includes('UNAVAILABLE') ||
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.toLowerCase().includes('high demand') ||
    text.toLowerCase().includes('temporarily') ||
    text.toLowerCase().includes('econnreset') ||
    text.toLowerCase().includes('etimedout')
  );
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err) || attempt === maxAttempts) {
        throw err;
      }
      const baseDelay = 800 * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 300);
      await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
    }
  }
  throw lastError;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-answer-key', async (req, res) => {
    try {
      const { imageBase64, mimeType, rawText } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        rawText?: string;
      };

      const ai = getAiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (imageBase64 && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        });
      }

      parts.push({
        text: `Extract the official examination answer key from the provided ${imageBase64 ? 'image' : 'text'}.
Return every question number and its corresponding correct option letter (A, B, C, D, or E) or short answer.
${rawText ? `Input text:\n${rawText}` : ''}`,
      });

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                entries: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      questionNumber: { type: Type.STRING },
                      answer: { type: Type.STRING },
                    },
                    required: ['questionNumber', 'answer'],
                  },
                },
              },
              required: ['entries'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"entries":[]}').trim()) as {
        entries: Array<{ questionNumber: string; answer: string }>;
      };

      const keyMap: Record<string, string> = {};
      for (const item of parsed.entries) {
        const qNum = item.questionNumber.replace(/[^\da-zA-Z]/g, '').trim();
        const ans = item.answer.trim().toUpperCase();
        if (qNum && ans) {
          keyMap[qNum] = ans;
        }
      }

      res.json({ answerKey: keyMap, count: Object.keys(keyMap).length });
    } catch (err) {
      const formatted = formatReadableGeminiError(err);
      console.error('Error in /api/parse-answer-key:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/grade-page', async (req, res) => {
    try {
      const {
        pageNumber,
        imageBase64,
        mimeType,
        answerKey,
        marksPerQuestion = 1,
        isFirstPage = false,
      } = req.body as {
        pageNumber: number;
        imageBase64: string;
        mimeType: string;
        answerKey?: Record<string, string>;
        marksPerQuestion?: number;
        isFirstPage?: boolean;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing page image data.' });
        return;
      }

      const ai = getAiClient();

      const keyEntries = answerKey ? Object.entries(answerKey) : [];
      const keyInstruction =
        keyEntries.length > 0
          ? `\nOFFICIAL ANSWER KEY PROVIDED BY TEACHER (you MUST use these exact answers for matching question numbers):\n${keyEntries
              .map(([q, a]) => `Q${q}: ${a}`)
              .join(', ')}\nFor any question on this page NOT in the official key, solve it yourself.`
          : `\nNo external answer key was supplied. Solve each question accurately using subject expertise.`;

      const prompt = `Grade Page ${pageNumber} of this examination sheet quickly and accurately.

1. Read EVERY visible question (left column top-to-bottom, then right column).
2. For each question return:
   - \`questionNumber\`: digits as string (e.g. "1", "21").
   - \`questionText\`: short 5-8 word summary of the question.
   - \`studentAnswer\`: single letter ("A", "B", "C", "D", or "E") underlined, circled, ticked, or written by the student, or "UNANSWERED" if blank. Ignore crossed-out marks if another option is clearly chosen.
   - \`correctAnswer\`: correct option letter ("A", "B", "C", "D", or "E").${keyInstruction}
   - \`isCorrect\`: true ONLY if \`studentAnswer === correctAnswer\`.
   - \`explanation\`: empty string "" when correct, or <=10 words explaining why \`correctAnswer\` is right when missed.
   - Normalized [0..1000] coordinates:
     * \`studentMarkAnchor\`: { x, y } positioned ~18 units right of the end of the student's selected option line, vertically centered (or right of the question number if UNANSWERED).
     * \`correctOptionBox\`: { ymin, xmin, ymax, xmax } tight box enclosing the entire correct option line(s).
     * \`confidence\`: "high", "medium", or "low".
3. \`sectionTitle\`: section header on this page if visible, else "".
4. ${
        isFirstPage
          ? 'Extract `examTitle`, `detectedStudentName` if handwritten/printed at top (else ""), and `scoreStampBox`: { ymin, xmin, ymax, xmax } for open header whitespace where the red score oval fits without covering name or text.'
          : 'Set `examTitle` and `detectedStudentName` to "" and `scoreStampBox` to null.'
      }`;

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                examTitle: { type: Type.STRING },
                detectedStudentName: { type: Type.STRING },
                sectionTitle: { type: Type.STRING },
                scoreStampBox: {
                  type: Type.OBJECT,
                  nullable: true,
                  properties: {
                    ymin: { type: Type.NUMBER },
                    xmin: { type: Type.NUMBER },
                    ymax: { type: Type.NUMBER },
                    xmax: { type: Type.NUMBER },
                  },
                  required: ['ymin', 'xmin', 'ymax', 'xmax'],
                },
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      questionNumber: { type: Type.STRING },
                      questionText: { type: Type.STRING },
                      studentAnswer: { type: Type.STRING },
                      correctAnswer: { type: Type.STRING },
                      isCorrect: { type: Type.BOOLEAN },
                      explanation: { type: Type.STRING },
                      confidence: { type: Type.STRING },
                      studentMarkAnchor: {
                        type: Type.OBJECT,
                        properties: {
                          x: { type: Type.NUMBER },
                          y: { type: Type.NUMBER },
                        },
                        required: ['x', 'y'],
                      },
                      correctOptionBox: {
                        type: Type.OBJECT,
                        properties: {
                          ymin: { type: Type.NUMBER },
                          xmin: { type: Type.NUMBER },
                          ymax: { type: Type.NUMBER },
                          xmax: { type: Type.NUMBER },
                        },
                        required: ['ymin', 'xmin', 'ymax', 'xmax'],
                      },
                    },
                    required: [
                      'questionNumber',
                      'questionText',
                      'studentAnswer',
                      'correctAnswer',
                      'isCorrect',
                      'explanation',
                      'confidence',
                      'studentMarkAnchor',
                      'correctOptionBox',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        })
      );

      const rawJson = (response.text ?? '{"questions":[]}').trim();
      const parsed = JSON.parse(rawJson) as {
        examTitle?: string;
        detectedStudentName?: string;
        sectionTitle?: string;
        scoreStampBox?: { ymin: number; xmin: number; ymax: number; xmax: number } | null;
        questions: Array<{
          questionNumber: string;
          questionText: string;
          studentAnswer: string;
          correctAnswer: string;
          isCorrect: boolean;
          explanation: string;
          confidence: string;
          studentMarkAnchor: { x: number; y: number };
          correctOptionBox: { ymin: number; xmin: number; ymax: number; xmax: number };
        }>;
      };

      const clamp = (val: number, min = 0, max = 1000) =>
        Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));

      const normalizedQuestions = (parsed.questions ?? []).map((q, idx) => {
        const qNum = String(q.questionNumber ?? idx + 1).trim();
        const overrideAnswer = answerKey?.[qNum]?.trim().toUpperCase();
        const studentAns = (q.studentAnswer ?? 'UNANSWERED').trim().toUpperCase();
        const correctAns = (overrideAnswer || q.correctAnswer || '').trim().toUpperCase();
        const isCorrect =
          studentAns !== 'UNANSWERED' &&
          studentAns !== '' &&
          correctAns !== '' &&
          studentAns === correctAns;

        const conf =
          q.confidence === 'low' || q.confidence === 'medium' ? q.confidence : 'high';

        return {
          id: `p${pageNumber}-q${qNum}-${idx}`,
          pageNumber,
          questionNumber: qNum,
          questionText: q.questionText ?? '',
          studentAnswer: studentAns,
          correctAnswer: correctAns,
          isCorrect,
          marksPossible: marksPerQuestion,
          marksAwarded: isCorrect ? marksPerQuestion : 0,
          explanation: q.explanation ?? '',
          confidence: conf as 'high' | 'medium' | 'low',
          studentMarkAnchor: {
            x: clamp(q.studentMarkAnchor?.x ?? 450),
            y: clamp(q.studentMarkAnchor?.y ?? 100),
          },
          correctOptionBox: {
            ymin: clamp(q.correctOptionBox?.ymin ?? 100),
            xmin: clamp(q.correctOptionBox?.xmin ?? 50),
            ymax: clamp(q.correctOptionBox?.ymax ?? 130),
            xmax: clamp(q.correctOptionBox?.xmax ?? 450),
          },
        };
      });

      res.json({
        pageNumber,
        examTitle: parsed.examTitle || '',
        detectedStudentName: parsed.detectedStudentName || '',
        sectionTitle: parsed.sectionTitle || '',
        scoreStampBox: parsed.scoreStampBox
          ? {
              ymin: clamp(parsed.scoreStampBox.ymin),
              xmin: clamp(parsed.scoreStampBox.xmin),
              ymax: clamp(parsed.scoreStampBox.ymax),
              xmax: clamp(parsed.scoreStampBox.xmax),
            }
          : isFirstPage
            ? { ymin: 48, xmin: 265, ymax: 128, xmax: 415 }
            : undefined,
        questions: normalizedQuestions,
      });
    } catch (err) {
      const formatted = formatReadableGeminiError(err);
      console.error('Error in /api/grade-page:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarkSheet server listening on http://localhost:${PORT}`);
  });
}

createServer();
