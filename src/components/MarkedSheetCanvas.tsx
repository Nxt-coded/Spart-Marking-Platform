import React, { useRef, useState } from 'react';
import type { ExamPage, GradedQuestion, NormalizedBox, NormalizedPoint } from '../types/exam';

interface MarkedSheetCanvasProps {
  page: ExamPage;
  isFirstPage: boolean;
  totalAwarded: number;
  totalPossible: number;
  showMarks: boolean;
  showScoreStamp: boolean;
  selectedQuestionId: string | null;
  onSelectQuestion: (id: string) => void;
  onUpdateQuestionCoords: (
    pageNumber: number,
    questionId: string,
    patch: { studentMarkAnchor?: NormalizedPoint; correctOptionBox?: NormalizedBox }
  ) => void;
  onUpdateScoreStampBox: (pageNumber: number, box: NormalizedBox) => void;
}

type DragState =
  | {
      kind: 'mark';
      questionId: string;
      startClientX: number;
      startClientY: number;
      origAnchor: NormalizedPoint;
    }
  | {
      kind: 'box-move';
      questionId: string;
      startClientX: number;
      startClientY: number;
      origBox: NormalizedBox;
    }
  | {
      kind: 'box-resize';
      questionId: string;
      startClientX: number;
      startClientY: number;
      origBox: NormalizedBox;
    }
  | {
      kind: 'stamp-move';
      startClientX: number;
      startClientY: number;
      origBox: NormalizedBox;
    };

const clamp = (val: number, min = 0, max = 1000) => Math.max(min, Math.min(max, val));

export const MarkedSheetCanvas: React.FC<MarkedSheetCanvasProps> = ({
  page,
  isFirstPage,
  totalAwarded,
  totalPossible,
  showMarks,
  showScoreStamp,
  selectedQuestionId,
  onSelectQuestion,
  onUpdateQuestionCoords,
  onUpdateScoreStampBox,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const stampBox: NormalizedBox = page.scoreStampBox ?? {
    ymin: 48,
    xmin: 265,
    ymax: 128,
    xmax: 415,
  };

  const toDeltaNormalized = (clientX: number, clientY: number, startX: number, startY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { dx: 0, dy: 0 };
    return {
      dx: ((clientX - startX) / rect.width) * 1000,
      dy: ((clientY - startY) / rect.height) * 1000,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const { dx, dy } = toDeltaNormalized(
      e.clientX,
      e.clientY,
      dragState.startClientX,
      dragState.startClientY
    );

    if (dragState.kind === 'mark') {
      onUpdateQuestionCoords(page.pageNumber, dragState.questionId, {
        studentMarkAnchor: {
          x: clamp(dragState.origAnchor.x + dx, 10, 990),
          y: clamp(dragState.origAnchor.y + dy, 10, 990),
        },
      });
    } else if (dragState.kind === 'box-move') {
      const w = dragState.origBox.xmax - dragState.origBox.xmin;
      const h = dragState.origBox.ymax - dragState.origBox.ymin;
      const newXmin = clamp(dragState.origBox.xmin + dx, 0, 1000 - w);
      const newYmin = clamp(dragState.origBox.ymin + dy, 0, 1000 - h);
      onUpdateQuestionCoords(page.pageNumber, dragState.questionId, {
        correctOptionBox: {
          xmin: newXmin,
          ymin: newYmin,
          xmax: newXmin + w,
          ymax: newYmin + h,
        },
      });
    } else if (dragState.kind === 'box-resize') {
      onUpdateQuestionCoords(page.pageNumber, dragState.questionId, {
        correctOptionBox: {
          ...dragState.origBox,
          xmax: clamp(dragState.origBox.xmax + dx, dragState.origBox.xmin + 25, 1000),
          ymax: clamp(dragState.origBox.ymax + dy, dragState.origBox.ymin + 14, 1000),
        },
      });
    } else if (dragState.kind === 'stamp-move') {
      const w = dragState.origBox.xmax - dragState.origBox.xmin;
      const h = dragState.origBox.ymax - dragState.origBox.ymin;
      const newXmin = clamp(dragState.origBox.xmin + dx, 0, 1000 - w);
      const newYmin = clamp(dragState.origBox.ymin + dy, 0, 1000 - h);
      onUpdateScoreStampBox(page.pageNumber, {
        xmin: newXmin,
        ymin: newYmin,
        xmax: newXmin + w,
        ymax: newYmin + h,
      });
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const stampCx = (stampBox.xmin + stampBox.xmax) / 2;
  const stampCy = (stampBox.ymin + stampBox.ymax) / 2;
  const stampRx = Math.max(55, (stampBox.xmax - stampBox.xmin) / 2);
  const stampRy = Math.max(32, (stampBox.ymax - stampBox.ymin) / 2);

  const scoreStr = Number.isInteger(totalAwarded) ? String(totalAwarded) : totalAwarded.toFixed(1);
  const totalStr = Number.isInteger(totalPossible) ? String(totalPossible) : totalPossible.toFixed(1);

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="relative w-full mx-auto bg-white border border-slate-200 shadow-sm select-none overflow-hidden rounded-lg"
      style={{ aspectRatio: `${page.width} / ${page.height}`, maxWidth: '820px' }}
    >
      <img
        src={page.imageDataUrl}
        alt={`Exam paper page ${page.pageNumber}`}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain block pointer-events-none"
      />

      {showMarks && (
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
        >
          {/* Green highlight boxes for incorrect/unanswered questions */}
          {page.questions.map((q: GradedQuestion) => {
            if (q.isCorrect) return null;
            const { ymin, xmin, ymax, xmax } = q.correctOptionBox;
            const w = Math.max(18, xmax - xmin);
            const h = Math.max(12, ymax - ymin);
            const isSelected = q.id === selectedQuestionId;

            return (
              <g key={`box-${q.id}`}>
                <rect
                  x={xmin}
                  y={ymin}
                  width={w}
                  height={h}
                  rx={2.5}
                  fill="rgba(34, 197, 94, 0.25)"
                  stroke={isSelected ? '#15803D' : '#16A34A'}
                  strokeWidth={isSelected ? 2.6 : 1.8}
                  className="cursor-move"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectQuestion(q.id);
                    setDragState({
                      kind: 'box-move',
                      questionId: q.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origBox: { ...q.correctOptionBox },
                    });
                  }}
                />
                {isSelected && (
                  <rect
                    x={xmin + w - 8}
                    y={ymin + h - 8}
                    width={10}
                    height={10}
                    rx={2}
                    fill="#15803D"
                    stroke="#FFFFFF"
                    strokeWidth={1.2}
                    className="cursor-nwse-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragState({
                        kind: 'box-resize',
                        questionId: q.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origBox: { ...q.correctOptionBox },
                      });
                    }}
                  />
                )}
              </g>
            );
          })}

          {/* Red checkmarks and crosses at student answer anchors */}
          {page.questions.map((q: GradedQuestion) => {
            const cx = q.studentMarkAnchor.x;
            const cy = q.studentMarkAnchor.y;
            const isSelected = q.id === selectedQuestionId;
            const unit = 16;

            return (
              <g
                key={`mark-${q.id}`}
                className="cursor-move"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectQuestion(q.id);
                  setDragState({
                    kind: 'mark',
                    questionId: q.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origAnchor: { ...q.studentMarkAnchor },
                  });
                }}
              >
                {/* Invisible generous hit target for easy dragging */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={18}
                  fill={isSelected ? 'rgba(220, 38, 38, 0.1)' : 'transparent'}
                  stroke={isSelected ? 'rgba(220, 38, 38, 0.45)' : 'none'}
                  strokeDasharray="3 2"
                  strokeWidth={1.2}
                />

                {q.isCorrect ? (
                  <path
                    d={`M ${cx - unit * 0.55} ${cy + unit * 0.05} L ${cx - unit * 0.12} ${
                      cy + unit * 0.48
                    } L ${cx + unit * 0.72} ${cy - unit * 0.52}`}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <g stroke="#DC2626" strokeWidth={3.0} strokeLinecap="round">
                    <line
                      x1={cx - unit * 0.44}
                      y1={cy - unit * 0.44}
                      x2={cx + unit * 0.44}
                      y2={cy + unit * 0.44}
                    />
                    <line
                      x1={cx + unit * 0.44}
                      y1={cy - unit * 0.44}
                      x2={cx - unit * 0.44}
                      y2={cy + unit * 0.44}
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* Red oval score stamp on Page 1 */}
          {isFirstPage && showScoreStamp && page.questions.length > 0 && (
            <g
              className="cursor-move"
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragState({
                  kind: 'stamp-move',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origBox: { ...stampBox },
                });
              }}
            >
              <ellipse
                cx={stampCx}
                cy={stampCy}
                rx={stampRx}
                ry={stampRy}
                fill="rgba(255, 255, 255, 0.68)"
                stroke="#DC2626"
                strokeWidth={3.6}
              />
              <ellipse
                cx={stampCx}
                cy={stampCy}
                rx={Math.max(10, stampRx - 5)}
                ry={Math.max(8, stampRy - 4.5)}
                fill="none"
                stroke="#DC2626"
                strokeWidth={1.4}
              />
              <line
                x1={stampCx - stampRx * 0.54}
                y1={stampCy}
                x2={stampCx + stampRx * 0.54}
                y2={stampCy}
                stroke="#DC2626"
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              <text
                x={stampCx}
                y={stampCy - stampRy * 0.22}
                textAnchor="middle"
                fill="#DC2626"
                fontSize={Math.max(18, stampRy * 0.56)}
                fontWeight="700"
                fontFamily="Georgia, serif"
              >
                {scoreStr}
              </text>
              <text
                x={stampCx}
                y={stampCy + stampRy * 0.64}
                textAnchor="middle"
                fill="#DC2626"
                fontSize={Math.max(18, stampRy * 0.56)}
                fontWeight="700"
                fontFamily="Georgia, serif"
              >
                {totalStr}
              </text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
};
