import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Upload, Trash2, Check, ArrowLeft, Save } from 'lucide-react';
import type { AnswerKeyMap } from '../types/exam';
import {
  extractBase64FromDataUrl,
  parseQuickAnswerKeyText,
  processUploadedFiles,
} from '../utils/pdfProcessor';

interface AnswerKeyViewProps {
  user: User | null;
  answerKey: AnswerKeyMap;
  marksPerQuestion: number;
  onChangeMarksPerQuestion: (val: number) => void;
  onUpdateAnswerKey: (nextKey: AnswerKeyMap) => void;
  onSaveKeyToCloud: (name: string) => Promise<void>;
  onBackToWorkspace: () => void;
}

export const AnswerKeyView: React.FC<AnswerKeyViewProps> = ({
  user,
  answerKey,
  marksPerQuestion,
  onChangeMarksPerQuestion,
  onUpdateAnswerKey,
  onSaveKeyToCloud,
  onBackToWorkspace,
}) => {
  const [rawText, setRawText] = useState('');
  const [keyName, setKeyName] = useState('Official Exam Key');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sortedEntries = Object.entries(answerKey).sort(([a], [b]) => {
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });

  const handleParseText = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const localParsed = parseQuickAnswerKeyText(rawText);
    if (Object.keys(localParsed).length > 0) {
      onUpdateAnswerKey({ ...answerKey, ...localParsed });
      setStatusMsg(`Added ${Object.keys(localParsed).length} answer key entries.`);
      setRawText('');
      return;
    }

    if (!rawText.trim()) return;

    setIsParsing(true);
    try {
      const resp = await fetch('/api/parse-answer-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not parse answer key text.');
      onUpdateAnswerKey({ ...answerKey, ...(data.answerKey || {}) });
      setStatusMsg(`Extracted ${data.count ?? 0} entries from text.`);
      setRawText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse answer key.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleUploadKeyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    setIsParsing(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const pages = await processUploadedFiles(files, 0);
      let combined: AnswerKeyMap = { ...answerKey };
      let addedCount = 0;

      for (const page of pages) {
        const { mimeType, base64 } = extractBase64FromDataUrl(page.imageDataUrl);
        const resp = await fetch('/api/parse-answer-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Failed to read answer key sheet.');
        const extracted = (data.answerKey || {}) as AnswerKeyMap;
        combined = { ...combined, ...extracted };
        addedCount += Object.keys(extracted).length;
      }

      onUpdateAnswerKey(combined);
      setStatusMsg(`Extracted ${addedCount} answer key entries from uploaded file.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract answer key.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveCloud = async () => {
    if (!user || sortedEntries.length === 0) return;
    setIsSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onSaveKeyToCloud(keyName);
      setStatusMsg('Answer key saved to your account.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save answer key.');
    } finally {
      setIsSaving(false);
    }
  };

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
            Official Answer Key &amp; Scoring Rules
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Optional. When left empty, the grader automatically solves each question. Supply an official key to enforce exact answers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-sm text-slate-700 font-medium">
            Marks per question:
            <select
              value={marksPerQuestion}
              onChange={(e) => onChangeMarksPerQuestion(Number(e.target.value))}
              className="ml-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-mono tabular-nums text-slate-900 cursor-pointer"
            >
              {[1, 2, 3, 4, 5, 10].map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? 'mark' : 'marks'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Import Answer Key
          </h2>

          <div>
            <label htmlFor="key-paste-area" className="block text-xs font-medium text-slate-600 mb-1.5">
              Paste list (e.g. 1: B, 2: C, 3: B, 4: B)
            </label>
            <textarea
              id="key-paste-area"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'1: B\n2: C\n3: B\n4: B\n5: D'}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleParseText}
              disabled={isParsing || !rawText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isParsing ? 'Parsing...' : 'Apply Key Text'}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              onChange={handleUploadKeyFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsing}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Key Sheet</span>
            </button>
          </div>

          {user && sortedEntries.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <label className="block text-xs font-medium text-slate-600">
                Save Key to Account
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Key title"
                  className="flex-1 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={handleSaveCloud}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Key'}</span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-display font-semibold text-slate-900">Active Key Entries</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {sortedEntries.length} configured
              </span>
            </div>
            {sortedEntries.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateAnswerKey({})}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>

          {sortedEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No custom answer key set. Questions will be solved automatically when grading.
            </div>
          ) : (
            <div className="p-5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-[420px] overflow-y-auto">
              {sortedEntries.map(([qNum, ans]) => (
                <div
                  key={qNum}
                  className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <span className="font-mono text-xs text-slate-500 tabular-nums">Q{qNum}</span>
                  <select
                    value={['A', 'B', 'C', 'D', 'E'].includes(ans) ? ans : 'A'}
                    onChange={(e) => {
                      onUpdateAnswerKey({ ...answerKey, [qNum]: e.target.value });
                    }}
                    className="font-mono text-sm font-semibold text-emerald-700 bg-transparent cursor-pointer focus:outline-none"
                  >
                    {['A', 'B', 'C', 'D', 'E'].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
