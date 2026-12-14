import React from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, FilePlus, FolderOpen, LogIn, LogOut, Trash2, KeyRound } from 'lucide-react';
import type {
  SavedAnswerKeyRecord,
  SavedExamSessionSummary,
} from '../services/firestoreService';

interface SavedPapersViewProps {
  user: User | null;
  authReady: boolean;
  savedSessions: SavedExamSessionSummary[];
  savedKeys: SavedAnswerKeyRecord[];
  isLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenSession: (session: SavedExamSessionSummary) => void;
  onDeleteSession: (sessionId: string) => void;
  onApplySavedKey: (record: SavedAnswerKeyRecord) => void;
  onDeleteSavedKey: (keyId: string) => void;
  onNewWork: () => void;
  onBackToWorkspace: () => void;
}

export const SavedPapersView: React.FC<SavedPapersViewProps> = ({
  user,
  authReady,
  savedSessions,
  savedKeys,
  isLoading,
  onSignIn,
  onSignOut,
  onOpenSession,
  onDeleteSession,
  onApplySavedKey,
  onDeleteSavedKey,
  onNewWork,
  onBackToWorkspace,
}) => {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Grading Workspace</span>
          </button>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Saved Graded Papers &amp; Keys
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Graded scores, question ledgers, and custom answer keys synced to your educator account.
          </p>
        </div>

        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            onClick={onNewWork}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>New Work</span>
          </button>

          {authReady && user && (
            <>
              <span className="text-slate-600 hidden sm:inline">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!authReady ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
          Checking account session...
        </div>
      ) : !user ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Sign in with Google to save and revisit graded papers
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Your graded examination records, student scores, and reusable answer keys are stored securely in Firestore under your account.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in with Google</span>
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Graded Examination Papers
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {savedSessions.length} saved
              </span>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Loading saved papers...
              </div>
            ) : savedSessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No graded papers saved yet. Grade an examination sheet in the workspace to save it automatically.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedSessions.map((session) => {
                  const pct =
                    session.totalPossible > 0
                      ? ((session.totalAwarded / session.totalPossible) * 100).toFixed(1)
                      : '0.0';
                  const dateLabel = new Date(session.updatedAtMs).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  });

                  return (
                    <div
                      key={session.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-semibold text-slate-900 text-sm">
                            {session.studentName || 'Unnamed Student'}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-sm text-slate-600 truncate">
                            {session.title}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                          <span className="font-semibold text-red-600">
                            {session.totalAwarded} / {session.totalPossible} ({pct}%)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">
                            {session.pageCount} {session.pageCount === 1 ? 'page' : 'pages'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{session.totalQuestions} questions</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{dateLabel}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenSession(session)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(session.id)}
                          aria-label={`Delete ${session.studentName || session.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg border border-transparent hover:border-red-200 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Saved Answer Keys
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {savedKeys.length} keys
              </span>
            </div>

            {savedKeys.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No saved answer keys yet. Configure and save a key in the Answer Key tab.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedKeys.map((record) => (
                  <div
                    key={record.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <p className="font-display font-semibold text-sm text-slate-900">
                        {record.name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {record.entryCount} answers · {record.marksPerQuestion} mark(s) per question
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onApplySavedKey(record)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Load Key</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedKey(record.id)}
                        aria-label={`Delete ${record.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg border border-transparent hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
