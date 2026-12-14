import React, { useState } from 'react';
import { Check, X, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import type { GradedQuestion } from '../types/exam';

interface QuestionLedgerProps {
  questions: GradedQuestion[];
  selectedQuestionId: string | null;
  onSelectQuestion: (id: string) => void;
  onUpdateQuestion: (
    questionId: string,
    patch: Partial<Pick<GradedQuestion, 'studentAnswer' | 'correctAnswer' | 'isCorrect' | 'marksAwarded'>>
  ) => void;
}

type FilterMode = 'all' | 'incorrect' | 'correct' | 'review';

export const QuestionLedger: React.FC<QuestionLedgerProps> = ({
  questions,
  selectedQuestionId,
  onSelectQuestion,
  onUpdateQuestion,
}) => {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = questions.filter((q) => {
    if (filter === 'incorrect') return !q.isCorrect;
    if (filter === 'correct') return q.isCorrect;
    if (filter === 'review') return q.confidence !== 'high' || q.studentAnswer === 'UNANSWERED';
    return true;
  });

  const correctCount = questions.filter((q) => q.isCorrect).length;
  const incorrectCount = questions.length - correctCount;
  const reviewCount = questions.filter(
    (q) => q.confidence !== 'high' || q.studentAnswer === 'UNANSWERED'
  ).length;

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Page Question Ledger
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {correctCount} right · {incorrectCount} missed
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('incorrect')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'incorrect'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Missed ({incorrectCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('correct')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'correct'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Correct ({correctCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('review')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'review'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Check ({reviewCount})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No questions match this filter on the current page.
          </div>
        ) : (
          filtered.map((q) => {
            const isSelected = q.id === selectedQuestionId;
            const isExpanded = q.id === expandedId;
            const options = ['A', 'B', 'C', 'D', 'E', 'UNANSWERED'];

            return (
              <div
                key={q.id}
                onClick={() => onSelectQuestion(q.id)}
                className={`px-4 py-3 transition-colors cursor-pointer ${
                  isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        Q{q.questionNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      {q.isCorrect ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          Correct
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-red-600">
                          <X className="w-3.5 h-3.5" />
                          Incorrect
                        </span>
                      )}
                      {q.confidence !== 'high' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <AlertTriangle className="w-3 h-3" />
                            Review mark
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 line-clamp-2 leading-relaxed">
                      {q.questionText || `Question ${q.questionNumber}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextCorrect = !q.isCorrect;
                        onUpdateQuestion(q.id, {
                          isCorrect: nextCorrect,
                          marksAwarded: nextCorrect ? q.marksPossible : 0,
                        });
                      }}
                      title="Toggle marked correct or incorrect"
                      className={`px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        q.isCorrect
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      }`}
                    >
                      {q.isCorrect ? `+${q.marksAwarded}` : '0'} / {q.marksPossible}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedId(isExpanded ? null : q.id);
                      }}
                      aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-4 text-xs text-slate-600 font-mono tabular-nums">
                  <label className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="font-sans text-slate-500">Student:</span>
                    <select
                      value={options.includes(q.studentAnswer) ? q.studentAnswer : 'UNANSWERED'}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = val !== 'UNANSWERED' && val === q.correctAnswer;
                        onUpdateQuestion(q.id, {
                          studentAnswer: val,
                          isCorrect: match,
                          marksAwarded: match ? q.marksPossible : 0,
                        });
                      }}
                      className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-xs font-mono text-slate-900 cursor-pointer"
                    >
                      {options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === 'UNANSWERED' ? 'Blank' : opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="font-sans text-slate-500">Key:</span>
                    <select
                      value={['A', 'B', 'C', 'D', 'E'].includes(q.correctAnswer) ? q.correctAnswer : 'A'}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = q.studentAnswer !== 'UNANSWERED' && q.studentAnswer === val;
                        onUpdateQuestion(q.id, {
                          correctAnswer: val,
                          isCorrect: match,
                          marksAwarded: match ? q.marksPossible : 0,
                        });
                      }}
                      className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-xs font-mono text-emerald-700 font-semibold cursor-pointer"
                    >
                      {['A', 'B', 'C', 'D', 'E'].map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {isExpanded && q.explanation && (
                  <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                    {q.explanation}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
