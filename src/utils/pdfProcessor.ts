import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { AnswerKeyMap, ExamPage } from '../types/exam';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_DIMENSION = 1400;

function downscaleCanvasIfNeeded(
  sourceCanvas: HTMLCanvasElement,
  quality = 0.82
): { dataUrl: string; width: number; height: number } {
  const { width, height } = sourceCanvas;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));

  if (scale >= 1) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/jpeg', quality),
      width,
      height,
    };
  }

  const target = document.createElement('canvas');
  target.width = Math.round(width * scale);
  target.height = Math.round(height * scale);
  const ctx = target.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context.');
  }
  ctx.drawImage(sourceCanvas, 0, 0, target.width, target.height);

  return {
    dataUrl: target.toDataURL('image/jpeg', quality),
    width: target.width,
    height: target.height,
  };
}

export async function renderPdfToExamPages(file: File, startPageNumber = 1): Promise<ExamPage[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pages: ExamPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = Math.min(2.4, Math.max(0.25, MAX_DIMENSION / Math.max(baseViewport.width, baseViewport.height)));
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D context while rendering PDF page.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const processed = downscaleCanvasIfNeeded(canvas, 0.82);

    pages.push({
      pageNumber: startPageNumber + i - 1,
      imageDataUrl: processed.dataUrl,
      width: processed.width,
      height: processed.height,
      questions: [],
      status: 'pending',
    });
  }

  return pages;
}

export async function loadImageToExamPage(file: File, pageNumber: number): Promise<ExamPage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read image ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Invalid image file: ${file.name}`));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image processing canvas.');
  }
  ctx.drawImage(img, 0, 0);

  const processed = downscaleCanvasIfNeeded(canvas, 0.9);

  return {
    pageNumber,
    imageDataUrl: processed.dataUrl,
    width: processed.width,
    height: processed.height,
    questions: [],
    status: 'pending',
  };
}

export async function processUploadedFiles(files: File[], existingPageCount = 0): Promise<ExamPage[]> {
  const sorted = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  const collected: ExamPage[] = [];
  let nextPageNum = existingPageCount + 1;

  for (const file of sorted) {
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      const pdfPages = await renderPdfToExamPages(file, nextPageNum);
      collected.push(...pdfPages);
      nextPageNum += pdfPages.length;
    } else if (file.type.startsWith('image/')) {
      const imgPage = await loadImageToExamPage(file, nextPageNum);
      collected.push(imgPage);
      nextPageNum += 1;
    }
  }

  return collected;
}

export function parseQuickAnswerKeyText(input: string): AnswerKeyMap {
  const map: AnswerKeyMap = {};
  const trimmed = input.trim();
  if (!trimmed) return map;

  // Match patterns like "1: B", "1. B", "1) B", "1 - B", "Q1 B", "1 B"
  const regex = /(?:Q\s*)?(\d+)\s*[:.)\-\s]\s*([A-Ea-e])\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(trimmed)) !== null) {
    map[match[1]] = match[2].toUpperCase();
  }

  return map;
}

export function extractBase64FromDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return { mimeType: 'image/jpeg', base64: dataUrl };
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+);/);
  return {
    mimeType: mimeMatch?.[1] || 'image/jpeg',
    base64: dataUrl.slice(commaIdx + 1),
  };
}
