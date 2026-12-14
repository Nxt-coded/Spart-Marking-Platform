export interface NormalizedBox {
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

export interface NormalizedPoint {
  x: number; // 0..1000
  y: number; // 0..1000
}

export interface GradedQuestion {
  id: string;
  pageNumber: number;
  questionNumber: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  marksPossible: number;
  marksAwarded: number;
  explanation: string;
  studentMarkAnchor: NormalizedPoint;
  correctOptionBox: NormalizedBox;
  confidence: 'high' | 'medium' | 'low';
}

export interface ExamPage {
  pageNumber: number;
  imageDataUrl: string;
  width: number;
  height: number;
  sectionTitle?: string;
  examTitle?: string;
  scoreStampBox?: NormalizedBox;
  questions: GradedQuestion[];
  status: 'pending' | 'grading' | 'done' | 'error';
  errorMessage?: string;
}

export interface ExamSession {
  id: string;
  title: string;
  studentName: string;
  createdAt: string;
  marksPerQuestion: number;
  pages: ExamPage[];
}

export type AnswerKeyMap = Record<string, string>;
