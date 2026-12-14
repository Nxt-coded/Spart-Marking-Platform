// Stores rendered exam page JPEG data URLs locally in IndexedDB keyed by sessionId
// so Firestore documents remain compact (never storing base64 blobs in Firestore).

const DB_NAME = 'marksheet_page_cache';
const STORE_NAME = 'session_pages';
const DB_VERSION = 1;

export interface CachedPageImage {
  pageNumber: number;
  imageDataUrl: string;
  width: number;
  height: number;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cacheSessionImages(
  sessionId: string,
  images: CachedPageImage[]
): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(images, sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('Could not cache session page images locally:', err);
  }
}

export async function loadCachedSessionImages(
  sessionId: string
): Promise<CachedPageImage[] | null> {
  try {
    const db = await openCacheDb();
    const result = await new Promise<CachedPageImage[] | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(sessionId);
      req.onsuccess = () => resolve((req.result as CachedPageImage[] | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function removeCachedSessionImages(sessionId: string): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup failure
  }
}
