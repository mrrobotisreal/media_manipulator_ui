/**
 * The smallest IndexedDB helper the recorder's two stores need (MM203). Best-effort like
 * Aperture's hand-off (`lib/photo/handoff.ts`): every failure resolves to `null`, and the
 * caller carries on without the store.
 */

export interface StoreSpec {
  db: string;
  store: string;
  keyPath: string;
}

function open(spec: StoreSpec): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(spec.db, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(spec.store)) req.result.createObjectStore(spec.store, { keyPath: spec.keyPath });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
  });
}

/** One request in one transaction; resolves with its result when the transaction commits. */
export async function idbRun<T>(spec: StoreSpec, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = await open(spec);
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(spec.store, mode);
        const req = fn(tx.objectStore(spec.store));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/** Blob -> ArrayBuffer (an ArrayBuffer survives every browser's structured clone; a Blob does not in some). */
export function readBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(blob);
  });
}

export function isArrayBuffer(v: unknown): v is ArrayBuffer {
  return Object.prototype.toString.call(v) === '[object ArrayBuffer]';
}
