import { jsPDF, GState } from 'jspdf';
import type { ExamPage, GradedQuestion } from '../types/exam';

export interface PdfGenerationOptions {
  title: string;
  studentName: string;
  pages: ExamPage[];
  totalAwarded: number;
  totalPossible: number;
  showScoreStamp: boolean;
}

function drawRedCheckmarkPdf(doc: jsPDF, cx: number, cy: number, unit: number) {
  doc.setDrawColor(220, 38, 38); // #DC2626
  doc.setLineWidth(Math.max(1.4, unit * 0.16));
  doc.setLineCap('round');
  doc.setLineJoin('round');

  // Crisp teacher checkmark: short downward stroke then long upward stroke
  const x1 = cx - unit * 0.48;
  const y1 = cy + unit * 0.05;
  const x2 = cx - unit * 0.12;
  const y2 = cy + unit * 0.42;
  const x3 = cx + unit * 0.65;
  const y3 = cy - unit * 0.48;

  doc.line(x1, y1, x2, y2);
  doc.line(x2, y2, x3, y3);
}

function drawRedCrossPdf(doc: jsPDF, cx: number, cy: number, unit: number) {
  doc.setDrawColor(220, 38, 38); // #DC2626
  doc.setLineWidth(Math.max(1.4, unit * 0.15));
  doc.setLineCap('round');

  const r = unit * 0.42;
  doc.line(cx - r, cy - r, cx + r, cy + r);
  doc.line(cx + r, cy - r, cx - r, cy + r);
}

function drawGreenHighlightBoxPdf(
  doc: jsPDF,
  q: GradedQuestion,
  pageWidthPt: number,
  pageHeightPt: number
) {
  const { ymin, xmin, ymax, xmax } = q.correctOptionBox;
  const x = (xmin / 1000) * pageWidthPt;
  const y = (ymin / 1000) * pageHeightPt;
  const w = Math.max(10, ((xmax - xmin) / 1000) * pageWidthPt);
  const h = Math.max(8, ((ymax - ymin) / 1000) * pageHeightPt);

  // Translucent emerald green fill
  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: 0.25 }));
  doc.setFillColor(34, 197, 94); // #22C55E
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'F');
  doc.restoreGraphicsState();

  // Crisp green border
  doc.setDrawColor(22, 163, 74); // #16A34A
  doc.setLineWidth(1.1);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'S');
}

function drawScoreOvalStampPdf(
  doc: jsPDF,
  page: ExamPage,
  pageWidthPt: number,
  pageHeightPt: number,
  totalAwarded: number,
  totalPossible: number
) {
  const box = page.scoreStampBox ?? { ymin: 48, xmin: 265, ymax: 128, xmax: 415 };
  const cx = ((box.xmin + box.xmax) / 2000) * pageWidthPt;
  const cy = ((box.ymin + box.ymax) / 2000) * pageHeightPt;
  const rx = Math.max(36, ((box.xmax - box.xmin) / 2000) * pageWidthPt);
  const ry = Math.max(22, ((box.ymax - box.ymin) / 2000) * pageHeightPt);

  // Subtle translucent backing so score stays crisp over paper grain
  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: 0.65 }));
  doc.setFillColor(255, 255, 255);
  doc.ellipse(cx, cy, rx, ry, 'F');
  doc.restoreGraphicsState();

  // Double red oval ring matching physical exam stamp
  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(2.1);
  doc.ellipse(cx, cy, rx, ry, 'S');
  doc.setLineWidth(0.9);
  doc.ellipse(cx, cy, Math.max(4, rx - 3), Math.max(4, ry - 3), 'S');

  // Fraction line
  const barHalf = rx * 0.56;
  doc.setLineWidth(1.5);
  doc.line(cx - barHalf, cy, cx + barHalf, cy);

  // Score text (numerator & denominator)
  const fontSize = Math.max(12, Math.min(24, ry * 0.64));
  doc.setTextColor(220, 38, 38);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);

  const scoreStr = Number.isInteger(totalAwarded) ? String(totalAwarded) : totalAwarded.toFixed(1);
  const totalStr = Number.isInteger(totalPossible) ? String(totalPossible) : totalPossible.toFixed(1);

  doc.text(scoreStr, cx, cy - fontSize * 0.24, { align: 'center' });
  doc.text(totalStr, cx, cy + fontSize * 0.92, { align: 'center' });
}

export function generateMarkedPdfBlob(options: PdfGenerationOptions): Blob {
  const { pages, totalAwarded, totalPossible, showScoreStamp } = options;
  if (pages.length === 0) {
    throw new Error('No pages available to export.');
  }

  // Standardize page width around A4 width (595.28 pt) while matching each page's exact aspect ratio
  const first = pages[0];
  const baseWidthPt = 595.28;
  const firstHeightPt = (first.height / first.width) * baseWidthPt;

  const doc = new jsPDF({
    orientation: firstWidthIsLandscape(first) ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [baseWidthPt, firstHeightPt],
    compress: true,
  });

  pages.forEach((page, index) => {
    const pageWidthPt = baseWidthPt;
    const pageHeightPt = (page.height / page.width) * baseWidthPt;

    if (index > 0) {
      doc.addPage([pageWidthPt, pageHeightPt], page.width > page.height ? 'landscape' : 'portrait');
    }

    doc.addImage(page.imageDataUrl, 'JPEG', 0, 0, pageWidthPt, pageHeightPt, undefined, 'FAST');

    // Draw green correct-option highlight boxes first (for incorrect / unanswered questions)
    for (const q of page.questions) {
      if (!q.isCorrect) {
        drawGreenHighlightBoxPdf(doc, q, pageWidthPt, pageHeightPt);
      }
    }

    // Draw red checkmarks and crosses next to student answers
    const markUnit = Math.max(10, pageWidthPt * 0.02);
    for (const q of page.questions) {
      const mx = (q.studentMarkAnchor.x / 1000) * pageWidthPt;
      const my = (q.studentMarkAnchor.y / 1000) * pageHeightPt;
      if (q.isCorrect) {
        drawRedCheckmarkPdf(doc, mx, my, markUnit);
      } else {
        drawRedCrossPdf(doc, mx, my, markUnit);
      }
    }

    // Draw red oval total score stamp on Page 1
    if (index === 0 && showScoreStamp) {
      drawScoreOvalStampPdf(doc, page, pageWidthPt, pageHeightPt, totalAwarded, totalPossible);
    }
  });

  return doc.output('blob');
}

function firstWidthIsLandscape(page: ExamPage): boolean {
  return page.width > page.height;
}

export function downloadMarkedPdf(options: PdfGenerationOptions): void {
  const blob = generateMarkedPdfBlob(options);
  const url = URL.createObjectURL(blob);
  const safeName = (options.studentName || options.title || 'marked_exam_paper')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName || 'marked_exam_paper'}_marked.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
