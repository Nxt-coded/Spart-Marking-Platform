import React from 'react';
import { Download, Upload } from 'lucide-react';

export type ActiveAppView = 'workspace' | 'saved' | 'answer-key' | 'reference';

interface TopBarProps {
  activeView: ActiveAppView;
  onSelectView: (view: ActiveAppView) => void;
  onTriggerUpload: () => void;
  onDownloadPdf: () => void;
  hasPages: boolean;
  hasGradedQuestions: boolean;
  isGrading: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  onTriggerUpload,
  onDownloadPdf,
  hasPages,
  hasGradedQuestions,
  isGrading,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
      <button
        type="button"
        onClick={() => onSelectView('workspace')}
        className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        MarkSheet
      </button>

      <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
        <button
          type="button"
          onClick={() => onSelectView('workspace')}
          className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
            activeView === 'workspace'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'hover:text-slate-900'
          }`}
        >
          Workspace
        </button>
        <button
          type="button"
          onClick={() => onSelectView('saved')}
          className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
            activeView === 'saved'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'hover:text-slate-900'
          }`}
        >
          Saved Papers
        </button>
        <button
          type="button"
          onClick={() => onSelectView('answer-key')}
          className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
            activeView === 'answer-key'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'hover:text-slate-900'
          }`}
        >
          Answer Key
        </button>
        <button
          type="button"
          onClick={() => onSelectView('reference')}
          className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
            activeView === 'reference'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'hover:text-slate-900'
          }`}
        >
          Marking Format
        </button>
      </nav>

      <div className="flex items-center shrink-0">
        {hasPages && hasGradedQuestions ? (
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={isGrading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-4 h-4" />
            <span>Export Marked PDF</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Upload className="w-4 h-4" />
            <span>Upload PDF</span>
          </button>
        )}
      </div>
    </header>
  );
};
