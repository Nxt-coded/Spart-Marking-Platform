import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Upload,
  FileText,
  Sparkles,
  Download,
  Eye,
  EyeOff,
  RotateCcw,
  FilePlus,
  AlertCircle,
  Loader2,
  Award,
  LogIn,
  Cloud,
  RefreshCw,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  deleteAnswerKeyFromFirestore,
  deleteExamSessionFromFirestore,
  ensureUserProfile,
  listUserAnswerKeys,
  listUserExamSessions,
  loadExamSessionPages,
  saveAnswerKeyToFirestore,
  saveExamSessionToFirestore,
  type SavedAnswerKeyRecord,
  type SavedExamSessionSummary,
} from './services/firestoreService';
import {
  cacheSessionImages,
  loadCachedSessionImages,
  removeCachedSessionImages,
} from './utils/localImageCache';
import type {
  AnswerKeyMap,
  ExamPage,
  GradedQuestion,
  NormalizedBox,
  NormalizedPoint,
} from './types/exam';
import {
  extractBase64FromDataUrl,
  processUploadedFiles,
} from './utils/pdfProcessor';
import { downloadMarkedPdf } from './utils/markedPdfGenerator';
import { buildSampleExamPages } from './utils/sampleExamGenerator';
import { TopBar, type ActiveAppView } from './components/TopBar';
import { MarkedSheetCanvas } from './components/MarkedSheetCanvas';
import { QuestionLedger } from './components/QuestionLedger';
import { AnswerKeyView } from './components/AnswerKeyView';
import { ReferenceFormatView } from './components/ReferenceFormatView';
import { SavedPapersView } from './components/SavedPapersView';

function createSessionId(): string {
  return `exam_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeMissingImagePlaceholder(pageNumber: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1414;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Page ${pageNumber} — Graded Ledger Loaded`, 500, 660);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText('Original camera scan was uploaded on another browser/device.', 500, 710);
  }
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveAppView>('workspace');
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => createSessionId());
  const [pages, setPages] = useState<ExamPage[]>([]);
  const [activePageNumber, setActivePageNumber] = useState<number>(1);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);

  const [examTitle, setExamTitle] = useState<string>('Examination Paper');
  const [studentName, setStudentName] = useState<string>('');
  const [marksPerQuestion, setMarksPerQuestion] = useState<number>(1);
  const [answerKey, setAnswerKey] = useState<AnswerKeyMap>({});

  const [showMarks, setShowMarks] = useState<boolean>(true);
  const [showScoreStamp, setShowScoreStamp] = useState<boolean>(true);
  const [isPreparingFiles, setIsPreparingFiles] = useState<boolean>(false);
  const [isGrading, setIsGrading] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Firebase Auth & Firestore state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [savedSessions, setSavedSessions] = useState<SavedExamSessionSummary[]>([]);
  const [savedKeys, setSavedKeys] = useState<SavedAnswerKeyRecord[]>([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionEpochRef = useRef<number>(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        setIsLoadingSaved(true);
        try {
          await ensureUserProfile(nextUser);
          const [sessions, keys] = await Promise.all([
            listUserExamSessions(nextUser.uid),
            listUserAnswerKeys(nextUser.uid),
          ]);
          setSavedSessions(sessions);
          setSavedKeys(keys);
        } catch (err) {
          console.error('Failed loading Firebase account data:', err);
        } finally {
          setIsLoadingSaved(false);
        }
      } else {
        setSavedSessions([]);
        setSavedKeys([]);
      }
    });

    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
    setGlobalError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  const activePage = useMemo(
    () => pages.find((p) => p.pageNumber === activePageNumber) ?? pages[0] ?? null,
    [pages, activePageNumber]
  );

  const {
    totalAwarded,
    totalPossible,
    totalQuestions,
    gradedPagesCount,
    unfinishedPages,
  } = useMemo(() => {
    let awarded = 0;
    let possible = 0;
    let qCount = 0;
    let donePages = 0;
    const unfinished: ExamPage[] = [];

    for (const page of pages) {
      if (page.status === 'done') {
        donePages += 1;
      } else if (page.status === 'error' || page.status === 'pending') {
        unfinished.push(page);
      }
      for (const q of page.questions) {
        awarded += q.marksAwarded;
        possible += q.marksPossible;
        qCount += 1;
      }
    }

    return {
      totalAwarded: awarded,
      totalPossible: possible,
      totalQuestions: qCount,
      gradedPagesCount: donePages,
      unfinishedPages: unfinished,
    };
  }, [pages]);

  // Debounced auto-save to Firestore whenever signed in and pages have graded questions
  useEffect(() => {
    if (!authReady || !user || pages.length === 0 || isGrading || totalQuestions === 0) {
      return;
    }

    const timer = setTimeout(async () => {
      setSyncStatus('saving');
      try {
        await saveExamSessionToFirestore({
          uid: user.uid,
          sessionId: currentSessionId,
          title: examTitle,
          studentName,
          marksPerQuestion,
          totalAwarded,
          totalPossible,
          totalQuestions,
          pages,
        });
        await cacheSessionImages(
          currentSessionId,
          pages.map((p) => ({
            pageNumber: p.pageNumber,
            imageDataUrl: p.imageDataUrl,
            width: p.width,
            height: p.height,
          }))
        );
        setSyncStatus('saved');
        const refreshed = await listUserExamSessions(user.uid);
        setSavedSessions(refreshed);
      } catch (err) {
        console.error('Failed saving session to Firestore:', err);
        setSyncStatus('error');
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [
    authReady,
    user,
    currentSessionId,
    examTitle,
    studentName,
    marksPerQuestion,
    totalAwarded,
    totalPossible,
    totalQuestions,
    pages,
    isGrading,
  ]);

  const gradeSpecificPages = async (targetPages: ExamPage[]) => {
    if (targetPages.length === 0) return;
    const epoch = sessionEpochRef.current;
    setIsGrading(true);
    setGlobalError(null);

    const queue = [...targetPages];
    const concurrency = Math.min(3, queue.length);

    const gradeSinglePage = async (target: ExamPage) => {
      if (sessionEpochRef.current !== epoch) return;

      setPages((prev) =>
        prev.map((p) =>
          p.pageNumber === target.pageNumber
            ? { ...p, status: 'grading', errorMessage: undefined }
            : p
        )
      );

      const { mimeType, base64 } = extractBase64FromDataUrl(target.imageDataUrl);
      const response = await fetch('/api/grade-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageNumber: target.pageNumber,
          imageBase64: base64,
          mimeType,
          answerKey,
          marksPerQuestion,
          isFirstPage: target.pageNumber === 1,
        }),
      });

      if (sessionEpochRef.current !== epoch) return;

      const data = await response.json();

      if (!response.ok) {
        const message = data.error || `Failed to grade Page ${target.pageNumber}.`;
        setPages((prev) =>
          prev.map((p) =>
            p.pageNumber === target.pageNumber
              ? { ...p, status: 'error', errorMessage: message }
              : p
          )
        );
        setGlobalError(message);
        return;
      }

      if (target.pageNumber === 1) {
        if (data.examTitle) setExamTitle(data.examTitle);
        if (data.detectedStudentName) {
          setStudentName((prev) => (prev.trim() ? prev : data.detectedStudentName));
        }
      }

      setPages((prev) =>
        prev.map((p) =>
          p.pageNumber === target.pageNumber
            ? {
                ...p,
                status: 'done',
                examTitle: data.examTitle || p.examTitle,
                sectionTitle: data.sectionTitle || p.sectionTitle,
                scoreStampBox: data.scoreStampBox ?? p.scoreStampBox,
                questions: data.questions ?? [],
              }
            : p
        )
      );
    };

    try {
      const workers = Array.from({ length: concurrency }, async () => {
        while (queue.length > 0 && sessionEpochRef.current === epoch) {
          const next = queue.shift();
          if (!next) break;
          await gradeSinglePage(next);
        }
      });
      await Promise.all(workers);
    } catch (err) {
      if (sessionEpochRef.current === epoch) {
        setGlobalError(err instanceof Error ? err.message : 'Unexpected grading error.');
      }
    } finally {
      if (sessionEpochRef.current === epoch) {
        setIsGrading(false);
      }
    }
  };

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;
    setActiveView('workspace');
    setIsPreparingFiles(true);
    setGlobalError(null);

    try {
      const startingNewPaper = pages.length === 0;
      const processed = await processUploadedFiles(files, pages.length);
      if (processed.length === 0) {
        setGlobalError('Please select a PDF examination file (.pdf).');
        return;
      }

      if (startingNewPaper) {
        setCurrentSessionId(createSessionId());
        setSyncStatus('idle');
      }

      const nextPages = [...pages, ...processed];
      setPages(nextPages);
      if (startingNewPaper) {
        setActivePageNumber(processed[0].pageNumber);
      }

      await gradeSpecificPages(processed);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Could not read the uploaded examination file.'
      );
    } finally {
      setIsPreparingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadSamplePaper = async () => {
    setActiveView('workspace');
    setGlobalError(null);
    const newId = createSessionId();
    setCurrentSessionId(newId);
    setSyncStatus('idle');
    const samplePages = buildSampleExamPages();
    setPages(samplePages);
    setActivePageNumber(1);
    setExamTitle('THE SPARK STEM ASSESSMENT CHALLENGE');
    setStudentName('Sample Student');
    setSelectedQuestionId(null);
    await gradeSpecificPages(samplePages);
  };

  const handleUpdateQuestion = (
    questionId: string,
    patch: Partial<
      Pick<GradedQuestion, 'studentAnswer' | 'correctAnswer' | 'isCorrect' | 'marksAwarded'>
    >
  ) => {
    setPages((prev) =>
      prev.map((page) => ({
        ...page,
        questions: page.questions.map((q) =>
          q.id === questionId ? { ...q, ...patch } : q
        ),
      }))
    );
  };

  const handleUpdateQuestionCoords = (
    pageNumber: number,
    questionId: string,
    patch: { studentMarkAnchor?: NormalizedPoint; correctOptionBox?: NormalizedBox }
  ) => {
    setPages((prev) =>
      prev.map((page) =>
        page.pageNumber !== pageNumber
          ? page
          : {
              ...page,
              questions: page.questions.map((q) =>
                q.id === questionId ? { ...q, ...patch } : q
              ),
            }
      )
    );
  };

  const handleUpdateScoreStampBox = (pageNumber: number, box: NormalizedBox) => {
    setPages((prev) =>
      prev.map((page) =>
        page.pageNumber === pageNumber ? { ...page, scoreStampBox: box } : page
      )
    );
  };

  const handleUpdateAnswerKeyAndReapply = (nextKey: AnswerKeyMap) => {
    setAnswerKey(nextKey);
    if (Object.keys(nextKey).length > 0) {
      setPages((prev) =>
        prev.map((page) => ({
          ...page,
          questions: page.questions.map((q) => {
            const keyAns = nextKey[q.questionNumber];
            if (!keyAns) return q;
            const isCorrect =
              q.studentAnswer !== 'UNANSWERED' &&
              q.studentAnswer.toUpperCase() === keyAns.toUpperCase();
            return {
              ...q,
              correctAnswer: keyAns.toUpperCase(),
              isCorrect,
              marksAwarded: isCorrect ? q.marksPossible : 0,
            };
          }),
        }))
      );
    }
  };

  const handleChangeMarksPerQuestion = (val: number) => {
    setMarksPerQuestion(val);
    setPages((prev) =>
      prev.map((page) => ({
        ...page,
        questions: page.questions.map((q) => ({
          ...q,
          marksPossible: val,
          marksAwarded: q.isCorrect ? val : 0,
        })),
      }))
    );
  };

  const handleSaveKeyToCloud = async (name: string) => {
    if (!user) return;
    const keyId = `key_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await saveAnswerKeyToFirestore({
      uid: user.uid,
      keyId,
      name,
      marksPerQuestion,
      entries: answerKey,
    });
    const refreshed = await listUserAnswerKeys(user.uid);
    setSavedKeys(refreshed);
  };

  const handleOpenSavedSession = async (summary: SavedExamSessionSummary) => {
    if (!user) return;
    setGlobalError(null);
    setActiveView('workspace');

    try {
      const [pageRecords, cachedImages] = await Promise.all([
        loadExamSessionPages(user.uid, summary.id),
        loadCachedSessionImages(summary.id),
      ]);

      const rebuiltPages: ExamPage[] = pageRecords.map((rec) => {
        const cached = cachedImages?.find((c) => c.pageNumber === rec.pageNumber);
        return {
          pageNumber: rec.pageNumber,
          imageDataUrl: cached?.imageDataUrl ?? makeMissingImagePlaceholder(rec.pageNumber),
          width: cached?.width ?? 1000,
          height: cached?.height ?? 1414,
          sectionTitle: rec.sectionTitle,
          scoreStampBox: rec.scoreStampBox,
          questions: rec.questions,
          status: 'done',
        };
      });

      setCurrentSessionId(summary.id);
      setExamTitle(summary.title);
      setStudentName(summary.studentName);
      setMarksPerQuestion(summary.marksPerQuestion);
      setPages(rebuiltPages);
      setActivePageNumber(rebuiltPages[0]?.pageNumber ?? 1);
      setSelectedQuestionId(null);
      setSyncStatus('saved');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not open saved paper.');
    }
  };

  const handleDeleteSavedSession = async (sessionId: string) => {
    if (!user) return;
    try {
      await deleteExamSessionFromFirestore(user.uid, sessionId);
      await removeCachedSessionImages(sessionId);
      setSavedSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed deleting saved paper.');
    }
  };

  const handleApplySavedKey = (record: SavedAnswerKeyRecord) => {
    handleChangeMarksPerQuestion(record.marksPerQuestion);
    handleUpdateAnswerKeyAndReapply(record.entries);
    setActiveView('workspace');
  };

  const handleDeleteSavedKey = async (keyId: string) => {
    try {
      await deleteAnswerKeyFromFirestore(keyId);
      setSavedKeys((prev) => prev.filter((k) => k.id !== keyId));
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed deleting saved key.');
    }
  };

  const handleDownloadPdf = () => {
    try {
      downloadMarkedPdf({
        title: examTitle,
        studentName,
        pages,
        totalAwarded,
        totalPossible,
        showScoreStamp,
      });
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to generate marked PDF.');
    }
  };

  const handleResetSession = () => {
    sessionEpochRef.current += 1;
    setIsGrading(false);
    setCurrentSessionId(createSessionId());
    setPages([]);
    setActivePageNumber(1);
    setSelectedQuestionId(null);
    setExamTitle('Examination Paper');
    setStudentName('');
    setGlobalError(null);
    setSyncStatus('idle');
    setActiveView('workspace');
  };

  const percentage =
    totalPossible > 0 ? ((totalAwarded / totalPossible) * 100).toFixed(1) : '0.0';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          handleFilesSelected(files);
        }}
        className="hidden"
      />

      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onDownloadPdf={handleDownloadPdf}
        hasPages={pages.length > 0}
        hasGradedQuestions={totalQuestions > 0}
        isGrading={isGrading}
      />

      {activeView === 'saved' ? (
        <main className="flex-1">
          <SavedPapersView
            user={user}
            authReady={authReady}
            savedSessions={savedSessions}
            savedKeys={savedKeys}
            isLoading={isLoadingSaved}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onOpenSession={handleOpenSavedSession}
            onDeleteSession={handleDeleteSavedSession}
            onApplySavedKey={handleApplySavedKey}
            onDeleteSavedKey={handleDeleteSavedKey}
            onNewWork={handleResetSession}
            onBackToWorkspace={() => setActiveView('workspace')}
          />
        </main>
      ) : activeView === 'answer-key' ? (
        <main className="flex-1">
          <AnswerKeyView
            user={user}
            answerKey={answerKey}
            marksPerQuestion={marksPerQuestion}
            onChangeMarksPerQuestion={handleChangeMarksPerQuestion}
            onUpdateAnswerKey={handleUpdateAnswerKeyAndReapply}
            onSaveKeyToCloud={handleSaveKeyToCloud}
            onBackToWorkspace={() => setActiveView('workspace')}
          />
        </main>
      ) : activeView === 'reference' ? (
        <main className="flex-1">
          <ReferenceFormatView onBackToWorkspace={() => setActiveView('workspace')} />
        </main>
      ) : pages.length === 0 ? (
        <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
                Upload examination PDFs and generate marked PDFs automatically
              </h1>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Upload a multi-page examination PDF. MarkSheet detects student underlines and circles, grades every question, stamps the total score in red, highlights missed answers in green, and exports the marked PDF.
              </p>
            </div>

            {authReady && (
              <div className="shrink-0">
                {user ? (
                  <button
                    type="button"
                    onClick={() => setActiveView('saved')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {savedSessions.length} Saved Papers · {user.displayName?.split(' ')[0] || 'Account'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSignIn}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign in to Save History</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const files = Array.from(e.dataTransfer.files);
              handleFilesSelected(files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer bg-white ${
              isDragOver
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 hover:border-slate-400'
            }`}
          >
            {isPreparingFiles ? (
              <div className="flex flex-col items-center gap-3 py-4">
                <Loader2 className="w-8 h-8 text-slate-900 animate-spin" />
                <p className="text-sm font-medium text-slate-800">
                  Rendering exam pages for inspection...
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-slate-900">
                    Drop examination PDF here
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Supports single or multi-page examination PDFs (.pdf)
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <span className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg">
                    Select PDF
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleLoadSamplePaper();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-blue-600" />
                    <span>Try Sample 2-Page Paper</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveView('answer-key');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>
                      {Object.keys(answerKey).length > 0
                        ? `Answer Key (${Object.keys(answerKey).length})`
                        : 'Optional Answer Key'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {globalError && (
            <div className="mt-4 flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{globalError}</span>
            </div>
          )}

          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-1.5">
                01. Marks on Original Sheets
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Preserves every photographed or scanned page cleanly while stamping red checkmarks, red crosses, and a Page 1 oval total score.
              </p>
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-1.5">
                02. Highlights Missed Options
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Draws translucent green highlight boxes directly over the right answer line whenever a student selects an incorrect option or leaves it blank.
              </p>
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-1.5">
                03. Sync &amp; Export PDF
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Drag any mark to fine-tune placement, save graded records and answer keys to Firestore, and export a print-ready marked PDF.
              </p>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex-1 flex flex-col min-h-0">
          {/* Workspace Secondary Control Bar */}
          <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <input
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Student name (for PDF filename)"
                className="px-2.5 py-1 text-sm bg-slate-50 border border-slate-200 rounded-md w-56 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              <div className="flex items-center gap-2.5 text-sm text-slate-600 tabular-nums">
                <span className="font-mono font-semibold text-red-600">
                  {Number.isInteger(totalAwarded) ? totalAwarded : totalAwarded.toFixed(1)} /{' '}
                  {Number.isInteger(totalPossible) ? totalPossible : totalPossible.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{percentage}%</span>
                <span aria-hidden="true">·</span>
                <span>
                  {gradedPagesCount} of {pages.length} pages graded
                </span>
                {user && syncStatus !== 'idle' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500">
                      {syncStatus === 'saving'
                        ? 'Saving to cloud...'
                        : syncStatus === 'saved'
                          ? 'Saved to account'
                          : 'Cloud sync failed'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unfinishedPages.length > 0 && !isGrading && (
                <button
                  type="button"
                  onClick={() => gradeSpecificPages(unfinishedPages)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry {unfinishedPages.length} Pending</span>
                </button>
              )}

              {authReady && !user && (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in to Save</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowMarks((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {showMarks ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{showMarks ? 'Hide Marks' : 'Show Marks'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowScoreStamp((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  showScoreStamp
                    ? 'text-red-700 bg-red-50 border-red-200'
                    : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>{showScoreStamp ? 'Score Oval On' : 'Score Oval Off'}</span>
              </button>

              {activePage && (
                <button
                  type="button"
                  disabled={isGrading}
                  onClick={() => gradeSpecificPages([activePage])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Re-grade Page {activePage.pageNumber}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>New Work</span>
              </button>
            </div>
          </div>

          {globalError && (
            <div className="mx-6 mt-4 flex items-center justify-between gap-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{globalError}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {unfinishedPages.length > 0 && !isGrading && (
                  <button
                    type="button"
                    onClick={() => gradeSpecificPages(unfinishedPages)}
                    className="text-xs font-semibold underline cursor-pointer"
                  >
                    Retry Pending Pages
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGlobalError(null)}
                  className="text-xs font-medium underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Main 3-Column Grader Stage */}
          <div className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Page Rail */}
            <aside className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-3 space-y-2 max-h-[calc(100vh-170px)] overflow-y-auto">
              <div className="flex items-center justify-between px-1 pb-1">
                <span className="text-xs font-semibold text-slate-700">Pages</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  + Add
                </button>
              </div>

              {pages.map((p) => {
                const isActive = activePage?.pageNumber === p.pageNumber;
                const pageCorrect = p.questions.filter((q) => q.isCorrect).length;
                return (
                  <button
                    key={p.pageNumber}
                    type="button"
                    onClick={() => {
                      setActivePageNumber(p.pageNumber);
                      setSelectedQuestionId(null);
                    }}
                    className={`w-full text-left rounded-lg border p-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden rounded border border-slate-100 bg-slate-100 mb-2 relative">
                      <img
                        src={p.imageDataUrl}
                        alt={`Thumbnail page ${p.pageNumber}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {p.status === 'grading' && (
                        <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                          <Loader2 className="w-5 h-5 text-slate-900 animate-spin" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        Page {p.pageNumber}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {p.status === 'grading'
                          ? 'Grading'
                          : p.status === 'error'
                            ? 'Error'
                            : p.status === 'pending'
                              ? 'Queued'
                              : `${pageCorrect}/${p.questions.length}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Center Marked Sheet Canvas */}
            <section className="lg:col-span-6 space-y-3">
              {activePage && (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                    <span>
                      Page {activePage.pageNumber}
                      {activePage.sectionTitle ? ` · ${activePage.sectionTitle}` : ''}
                    </span>
                    <span>
                      Drag any red mark, green box, or score stamp to fine-tune position
                    </span>
                  </div>

                  {activePage.status === 'grading' && (
                    <div className="flex items-center gap-2.5 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>
                        Analyzing Page {activePage.pageNumber} handwriting, answers, and coordinates...
                      </span>
                    </div>
                  )}

                  {activePage.status === 'error' && (
                    <div className="flex items-center justify-between px-4 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      <span>{activePage.errorMessage || 'Grading failed for this page.'}</span>
                      <button
                        type="button"
                        onClick={() => gradeSpecificPages([activePage])}
                        className="font-semibold underline cursor-pointer"
                      >
                        Retry Page
                      </button>
                    </div>
                  )}

                  <MarkedSheetCanvas
                    page={activePage}
                    isFirstPage={activePage.pageNumber === 1}
                    totalAwarded={totalAwarded}
                    totalPossible={totalPossible}
                    showMarks={showMarks}
                    showScoreStamp={showScoreStamp}
                    selectedQuestionId={selectedQuestionId}
                    onSelectQuestion={setSelectedQuestionId}
                    onUpdateQuestionCoords={handleUpdateQuestionCoords}
                    onUpdateScoreStampBox={handleUpdateScoreStampBox}
                  />
                </>
              )}
            </section>

            {/* Right Question Ledger */}
            <aside className="lg:col-span-4 lg:sticky lg:top-[76px] lg:h-[calc(100vh-150px)] flex flex-col gap-3">
              {activePage && (
                <QuestionLedger
                  questions={activePage.questions}
                  selectedQuestionId={selectedQuestionId}
                  onSelectQuestion={setSelectedQuestionId}
                  onUpdateQuestion={handleUpdateQuestion}
                />
              )}

              {totalQuestions > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isGrading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    Download Marked PDF ({Number.isInteger(totalAwarded) ? totalAwarded : totalAwarded.toFixed(1)}/{Number.isInteger(totalPossible) ? totalPossible : totalPossible.toFixed(1)})
                  </span>
                </button>
              )}
            </aside>
          </div>
        </main>
      )}
    </div>
  );
}
