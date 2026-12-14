import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';

interface ReferenceFormatViewProps {
  onBackToWorkspace: () => void;
}

const REFERENCE_PAGES = [
  {
    page: 1,
    label: 'Page 1 · Header Score Stamp (23 / 100) & Biology (1–18)',
    src: '/assets/aistudio/marked_page1_b88b6fc7.jpg',
  },
  {
    page: 2,
    label: 'Page 2 · Biology (19–20) & Mathematics (21–40)',
    src: '/assets/aistudio/marked_page2_c9402e01.jpg',
  },
  {
    page: 3,
    label: 'Page 3 · ICT (41–60)',
    src: '/assets/aistudio/marked_page3_de10f66e.jpg',
  },
  {
    page: 4,
    label: 'Page 4 · Chemistry (61–80)',
    src: '/assets/aistudio/marked_page4_e07e5b68.jpg',
  },
  {
    page: 5,
    label: 'Page 5 · Physics (81–99)',
    src: '/assets/aistudio/marked_page5_8698c8ef.jpg',
  },
];

export const ReferenceFormatView: React.FC<ReferenceFormatViewProps> = ({
  onBackToWorkspace,
}) => {
  const [activePage, setActivePage] = useState(0);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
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
            Marked Sheet Output Standard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Every graded PDF reproduces this marking convention: red oval total score on Page 1, red checkmarks next to correct selections, and red crosses paired with translucent green highlight boxes on missed questions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-2 bg-white border border-slate-200 rounded-lg p-3">
          {REFERENCE_PAGES.map((item, idx) => (
            <button
              key={item.page}
              type="button"
              onClick={() => setActivePage(idx)}
              className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                activePage === idx
                  ? 'bg-slate-900 text-white font-medium'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}

          <div className="pt-3 mt-3 border-t border-slate-100 px-2 space-y-2 text-xs text-slate-600 leading-relaxed">
            <p>
              <strong className="text-red-600 font-semibold">Red Oval Stamp:</strong> Placed in Page 1 header whitespace showing awarded score over total possible marks.
            </p>
            <p>
              <strong className="text-red-600 font-semibold">Red ✓ / ✕:</strong> Drawn right beside the student’s underlined or circled option.
            </p>
            <p>
              <strong className="text-emerald-700 font-semibold">Green Highlight Box:</strong> Drawn over the true answer option whenever the student missed or skipped a question.
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-4">
          <img
            src={REFERENCE_PAGES[activePage].src}
            alt={REFERENCE_PAGES[activePage].label}
            referrerPolicy="no-referrer"
            className="w-full h-auto rounded border border-slate-100"
          />
        </div>
      </div>
    </div>
  );
};
