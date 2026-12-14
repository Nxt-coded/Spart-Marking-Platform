import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AnswerKeyMap, ExamPage, GradedQuestion, NormalizedBox } from '../types/exam';

export interface SavedExamSessionSummary {
  id: string;
  ownerId: string;
  title: string;
  studentName: string;
  marksPerQuestion: number;
  totalAwarded: number;
  totalPossible: number;
  totalQuestions: number;
  pageCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SavedAnswerKeyRecord {
  id: string;
  ownerId: string;
  name: string;
  marksPerQuestion: number;
  entryCount: number;
  entries: AnswerKeyMap;
  updatedAtMs: number;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = (user.displayName || user.email?.split('@')[0] || 'Educator').slice(0, 120);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveExamSessionToFirestore(params: {
  uid: string;
  sessionId: string;
  title: string;
  studentName: string;
  marksPerQuestion: number;
  totalAwarded: number;
  totalPossible: number;
  totalQuestions: number;
  pages: ExamPage[];
}): Promise<void> {
  const {
    uid,
    sessionId,
    title,
    studentName,
    marksPerQuestion,
    totalAwarded,
    totalPossible,
    totalQuestions,
    pages,
  } = params;

  const sessionPath = `examSessions/${sessionId}`;
  const sessionRef = doc(db, 'examSessions', sessionId);
  const safeTitle = (title.trim() || 'Examination Paper').slice(0, 200);
  const safeStudent = studentName.trim().slice(0, 150);

  try {
    const existingSnap = await getDoc(sessionRef);
    if (!existingSnap.exists()) {
      await setDoc(sessionRef, {
        ownerId: uid,
        title: safeTitle,
        studentName: safeStudent,
        marksPerQuestion: Math.max(1, Math.min(100, marksPerQuestion)),
        totalAwarded: Math.max(0, totalAwarded),
        totalPossible: Math.max(0, totalPossible),
        totalQuestions: Math.max(0, Math.min(1000, totalQuestions)),
        pageCount: Math.max(1, Math.min(50, pages.length)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(sessionRef, {
        title: safeTitle,
        studentName: safeStudent,
        marksPerQuestion: Math.max(1, Math.min(100, marksPerQuestion)),
        totalAwarded: Math.max(0, totalAwarded),
        totalPossible: Math.max(0, totalPossible),
        totalQuestions: Math.max(0, Math.min(1000, totalQuestions)),
        pageCount: Math.max(1, Math.min(50, pages.length)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sessionPath);
  }

  for (const page of pages) {
    const pageDocId = `page_${page.pageNumber}`;
    const pagePath = `examSessions/${sessionId}/pages/${pageDocId}`;
    const pageRef = doc(db, 'examSessions', sessionId, 'pages', pageDocId);

    // Strip any undefined fields and keep bounded <= 100 questions
    const cleanQuestions = page.questions.slice(0, 100).map((q) => ({
      id: q.id,
      pageNumber: q.pageNumber,
      questionNumber: q.questionNumber,
      questionText: (q.questionText || '').slice(0, 500),
      studentAnswer: q.studentAnswer,
      correctAnswer: q.correctAnswer,
      isCorrect: q.isCorrect,
      marksPossible: q.marksPossible,
      marksAwarded: q.marksAwarded,
      explanation: (q.explanation || '').slice(0, 500),
      studentMarkAnchor: {
        x: q.studentMarkAnchor.x,
        y: q.studentMarkAnchor.y,
      },
      correctOptionBox: {
        ymin: q.correctOptionBox.ymin,
        xmin: q.correctOptionBox.xmin,
        ymax: q.correctOptionBox.ymax,
        xmax: q.correctOptionBox.xmax,
      },
      confidence: q.confidence,
    }));

    const basePayload: {
      ownerId: string;
      sessionId: string;
      pageNumber: number;
      sectionTitle: string;
      questions: typeof cleanQuestions;
      updatedAt: ReturnType<typeof serverTimestamp>;
      scoreStampBox?: NormalizedBox;
    } = {
      ownerId: uid,
      sessionId,
      pageNumber: page.pageNumber,
      sectionTitle: (page.sectionTitle || '').slice(0, 200),
      questions: cleanQuestions,
      updatedAt: serverTimestamp(),
    };

    if (page.scoreStampBox) {
      basePayload.scoreStampBox = {
        ymin: page.scoreStampBox.ymin,
        xmin: page.scoreStampBox.xmin,
        ymax: page.scoreStampBox.ymax,
        xmax: page.scoreStampBox.xmax,
      };
    }

    try {
      const existingPage = await getDoc(pageRef);
      if (!existingPage.exists()) {
        await setDoc(pageRef, basePayload);
      } else {
        const updatePayload: {
          sectionTitle: string;
          questions: typeof cleanQuestions;
          updatedAt: ReturnType<typeof serverTimestamp>;
          scoreStampBox?: NormalizedBox;
        } = {
          sectionTitle: basePayload.sectionTitle,
          questions: basePayload.questions,
          updatedAt: serverTimestamp(),
        };
        if (basePayload.scoreStampBox) {
          updatePayload.scoreStampBox = basePayload.scoreStampBox;
        }
        await updateDoc(pageRef, updatePayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pagePath);
    }
  }
}

export async function listUserExamSessions(uid: string): Promise<SavedExamSessionSummary[]> {
  const path = 'examSessions';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const items: SavedExamSessionSummary[] = snap.docs.map((d) => {
      const data = d.data();
      const createdAt = (data.createdAt as Timestamp | undefined)?.toMillis?.() ?? Date.now();
      const updatedAt = (data.updatedAt as Timestamp | undefined)?.toMillis?.() ?? createdAt;
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? 'Examination Paper'),
        studentName: String(data.studentName ?? ''),
        marksPerQuestion: Number(data.marksPerQuestion ?? 1),
        totalAwarded: Number(data.totalAwarded ?? 0),
        totalPossible: Number(data.totalPossible ?? 0),
        totalQuestions: Number(data.totalQuestions ?? 0),
        pageCount: Number(data.pageCount ?? 1),
        createdAtMs: createdAt,
        updatedAtMs: updatedAt,
      };
    });

    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadExamSessionPages(
  uid: string,
  sessionId: string
): Promise<
  Array<{
    pageNumber: number;
    sectionTitle: string;
    scoreStampBox?: NormalizedBox;
    questions: GradedQuestion[];
  }>
> {
  const path = `examSessions/${sessionId}/pages`;
  try {
    const q = query(collection(db, 'examSessions', sessionId, 'pages'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const pages = snap.docs.map((d) => {
      const data = d.data();
      return {
        pageNumber: Number(data.pageNumber ?? 1),
        sectionTitle: String(data.sectionTitle ?? ''),
        scoreStampBox: data.scoreStampBox as NormalizedBox | undefined,
        questions: (data.questions as GradedQuestion[]) ?? [],
      };
    });
    pages.sort((a, b) => a.pageNumber - b.pageNumber);
    return pages;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteExamSessionFromFirestore(
  uid: string,
  sessionId: string
): Promise<void> {
  const pagesPath = `examSessions/${sessionId}/pages`;
  try {
    const q = query(collection(db, 'examSessions', sessionId, 'pages'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pagesPath);
  }

  const sessionPath = `examSessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'examSessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, sessionPath);
  }
}

export async function saveAnswerKeyToFirestore(params: {
  uid: string;
  keyId: string;
  name: string;
  marksPerQuestion: number;
  entries: AnswerKeyMap;
}): Promise<void> {
  const { uid, keyId, name, marksPerQuestion, entries } = params;
  const path = `answerKeys/${keyId}`;
  const ref = doc(db, 'answerKeys', keyId);

  const boundedEntries: AnswerKeyMap = {};
  const keys = Object.keys(entries).slice(0, 300);
  for (const k of keys) {
    boundedEntries[k] = entries[k];
  }

  const safeName = (name.trim() || 'Saved Answer Key').slice(0, 160);
  const entryCount = Object.keys(boundedEntries).length;

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        name: safeName,
        marksPerQuestion: Math.max(1, Math.min(100, marksPerQuestion)),
        entryCount,
        entries: boundedEntries,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: safeName,
        marksPerQuestion: Math.max(1, Math.min(100, marksPerQuestion)),
        entryCount,
        entries: boundedEntries,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listUserAnswerKeys(uid: string): Promise<SavedAnswerKeyRecord[]> {
  const path = 'answerKeys';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const list: SavedAnswerKeyRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const updatedAt = (data.updatedAt as Timestamp | undefined)?.toMillis?.() ?? Date.now();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        name: String(data.name ?? 'Saved Answer Key'),
        marksPerQuestion: Number(data.marksPerQuestion ?? 1),
        entryCount: Number(data.entryCount ?? 0),
        entries: (data.entries as AnswerKeyMap) ?? {},
        updatedAtMs: updatedAt,
      };
    });
    list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAnswerKeyFromFirestore(keyId: string): Promise<void> {
  const path = `answerKeys/${keyId}`;
  try {
    await deleteDoc(doc(db, 'answerKeys', keyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
