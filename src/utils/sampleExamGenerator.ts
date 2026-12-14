import type { ExamPage } from '../types/exam';

interface SampleQuestion {
  num: number;
  stem: string[];
  options: [string, string, string, string];
  studentMarkedIdx: number; // 0..3
}

function drawSampleSheetPage(
  pageNumber: number,
  sectionHeader: string,
  questions: SampleQuestion[],
  includePaperTitle: boolean
): ExamPage {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create sample sheet canvas.');
  }

  // Subtle warm off-white paper texture simulating a photographed printed sheet
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#F1F2F4');
  grad.addColorStop(0.5, '#ECEDEF');
  grad.addColorStop(1, '#E3E5E8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper vignette / grain
  ctx.fillStyle = 'rgba(0, 0, 0, 0.015)';
  for (let i = 0; i < 400; i++) {
    const gx = (i * 97) % width;
    const gy = (i * 173) % height;
    ctx.fillRect(gx, gy, 2, 2);
  }

  ctx.fillStyle = '#18181B';
  ctx.textBaseline = 'top';

  if (includePaperTitle) {
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('THE SPARK STEM ASSESSMENT CHALLENGE', 64, 52);
    ctx.font = '18px Georgia, serif';
    ctx.fillStyle = '#27272A';
    ctx.fillText(
      'Instructions: Choose the single best answer from options A–D. Each question carries 1 mark.',
      64,
      86
    );
  }

  // Section Title
  let leftY = includePaperTitle ? 195 : 70;
  let rightY = includePaperTitle ? 195 : 70;

  ctx.fillStyle = '#18181B';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(sectionHeader, 64, leftY);
  leftY += 48;

  const drawQuestionBlock = (q: SampleQuestion, x: number, startY: number): number => {
    let y = startY;
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 19px Georgia, serif';
    q.stem.forEach((line, idx) => {
      const prefix = idx === 0 ? `${q.num}. ` : '';
      ctx.fillText(`${prefix}${line}`, x, y);
      y += 26;
    });
    y += 4;

    const letters = ['A', 'B', 'C', 'D'];
    ctx.font = '18px Georgia, serif';
    q.options.forEach((opt, optIdx) => {
      const text = `${letters[optIdx]}. ${opt}`;
      ctx.fillStyle = '#1F2937';
      ctx.fillText(text, x + 18, y);

      // Draw realistic student pen underline beneath chosen option
      if (optIdx === q.studentMarkedIdx) {
        const textWidth = ctx.measureText(text).width;
        ctx.save();
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const uy = y + 21;
        ctx.moveTo(x + 14, uy + 1);
        ctx.quadraticCurveTo(x + 18 + textWidth * 0.5, uy - 2, x + 22 + textWidth, uy + 1.5);
        ctx.stroke();
        ctx.restore();
      }
      y += 28;
    });

    return y + 20;
  };

  const splitIdx = Math.ceil(questions.length / 2);
  const leftCols = questions.slice(0, splitIdx);
  const rightCols = questions.slice(splitIdx);

  for (const q of leftCols) {
    leftY = drawQuestionBlock(q, 64, leftY);
  }
  for (const q of rightCols) {
    rightY = drawQuestionBlock(q, 645, rightY);
  }

  return {
    pageNumber,
    imageDataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width,
    height,
    questions: [],
    status: 'pending',
  };
}

export function buildSampleExamPages(): ExamPage[] {
  const page1Questions: SampleQuestion[] = [
    {
      num: 1,
      stem: ['A cell is placed in a solution with a lower water', 'potential than its cytoplasm. What happens?'],
      options: [
        'Water enters the cell and it becomes turgid',
        'Water leaves the cell by osmosis (plasmolysis)',
        'Solutes leave the cell by active transport',
        'The cell wall expands until it bursts',
      ],
      studentMarkedIdx: 0, // Wrong (correct is B)
    },
    {
      num: 2,
      stem: ['Which organelle produces the greatest amount of', 'ATP per molecule of glucose in aerobic respiration?'],
      options: [
        'Golgi apparatus',
        'Ribosome',
        'Smooth endoplasmic reticulum',
        'Mitochondrion (oxidative phosphorylation)',
      ],
      studentMarkedIdx: 3, // Correct (D)
    },
    {
      num: 3,
      stem: ['What is the main role of RuBisCO in the Calvin', 'cycle?'],
      options: [
        'Hydrolyse ATP directly',
        'Catalyse carbon fixation combining CO2 with RuBP',
        'Split water molecules during photolysis',
        'Reduce NADP in the thylakoid',
      ],
      studentMarkedIdx: 2, // Wrong (correct is B)
    },
    {
      num: 4,
      stem: ['Which part of the nephron is primarily responsible', 'for ultrafiltration?'],
      options: [
        'Loop of Henle',
        'Collecting duct',
        'Glomerulus and Bowman’s capsule',
        'Distal convoluted tubule',
      ],
      studentMarkedIdx: 2, // Correct (C)
    },
    {
      num: 5,
      stem: ['Simplify the algebraic expression: 4(2x − 3) + 3x.'],
      options: ['11x − 12', '8x − 12', '11x + 12', '5x − 12'],
      studentMarkedIdx: 1, // Wrong (correct is A)
    },
    {
      num: 6,
      stem: ['Solve for x in the linear equation: 3x + 5 = 20.'],
      options: ['3', '4', '5', '6'],
      studentMarkedIdx: 2, // Correct (C)
    },
    {
      num: 7,
      stem: ['Evaluate the trigonometric sum: sin 30° + cos 60°.'],
      options: ['0', '1/2', '1', '2'],
      studentMarkedIdx: 3, // Wrong (correct is C)
    },
    {
      num: 8,
      stem: ['Find the gradient of the line passing through (1, 2)', 'and (3, 8).'],
      options: ['2', '3', '4', '5'],
      studentMarkedIdx: 1, // Correct (B)
    },
  ];

  const page2Questions: SampleQuestion[] = [
    {
      num: 9,
      stem: ['Which type of computer memory loses its contents', 'when power is switched off?'],
      options: ['ROM', 'SSD', 'RAM', 'Blu-ray disc'],
      studentMarkedIdx: 0, // Wrong (correct is C)
    },
    {
      num: 10,
      stem: ['What is the denary equivalent of the binary', 'number 101101?'],
      options: ['41', '43', '45', '47'],
      studentMarkedIdx: 2, // Correct (C)
    },
    {
      num: 11,
      stem: ['What is the pH of a 0.001 mol/dm³ hydrochloric', 'acid solution?'],
      options: ['1', '2', '3', '11'],
      studentMarkedIdx: 1, // Wrong (correct is C)
    },
    {
      num: 12,
      stem: ['Convert a speed of 72 km/h into m/s.'],
      options: ['10 m/s', '15 m/s', '20 m/s', '25 m/s'],
      studentMarkedIdx: 2, // Correct (C)
    },
  ];

  return [
    drawSampleSheetPage(1, 'BIOLOGY & MATHEMATICS (1–8)', page1Questions, true),
    drawSampleSheetPage(2, 'ICT, CHEMISTRY & PHYSICS (9–12)', page2Questions, false),
  ];
}
