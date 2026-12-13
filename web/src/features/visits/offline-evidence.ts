export interface OfflineEvidence {
  id: string;
  userId: number;
  visitId: number;
  source: "camera" | "gallery" | "signature";
  kind: "photos" | "attachments";
  blob: Blob;
  createdAt: string;
  error?: string;
}

const databaseName = "fieldvisit-offline";
const storeName = "evidence";
export const retryEvidenceSyncEvent = "fieldvisit:retry-evidence-sync";

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline evidence storage is unavailable."));
  });
}

async function readAll() {
  const db = await database();
  return new Promise<OfflineEvidence[]>((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
    request.onsuccess = () => { db.close(); resolve(request.result as OfflineEvidence[]); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

export function evidenceUploadPath(visitId: number, kind: OfflineEvidence["kind"], source: OfflineEvidence["source"], id: string, capturedAt = new Date().toISOString()) {
  const query = new URLSearchParams(kind === "photos" ? { source } : {});
  if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) query.set("upload_id", id);
  query.set("captured_at", capturedAt);
  return `/assignments/${visitId}/${kind}?${query}`;
}

export async function enqueueEvidence(id: string, userId: number, visitId: number, source: "camera" | "gallery" | "signature", kind: "photos" | "attachments", blob: Blob) {
  const db = await database();
  return new Promise<boolean>((resolve, reject) => {
    const item: OfflineEvidence = { id, userId, visitId, source, kind, blob, createdAt: new Date().toISOString() };
    const transaction = db.transaction(storeName, "readwrite");
    transaction.oncomplete = () => { db.close(); resolve(true); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
    transaction.objectStore(storeName).add(item);
  });
}

export async function pendingEvidence(userId: number, visitId?: number) {
  try { return (await readAll()).filter((item) => item.userId === userId && (visitId === undefined || item.visitId === visitId)).length; }
  catch { return 0; }
}

export async function failedVisitEvidence(userId: number, visitId: number) {
  try {
    return (await readAll()).filter((item) => item.userId === userId && item.visitId === visitId && item.error)
      .map(({ id, source, kind, error }) => ({ id, source, kind, error }));
  } catch { return []; }
}

export async function discardFailedEvidence(userId: number, visitId: number, id: string) {
  const items = await failedVisitEvidence(userId, visitId);
  if (items.some((item) => item.id === id)) await removeEvidence(id);
}

export async function flushEvidence(userId: number, send: (item: OfflineEvidence) => Promise<void>, visitId?: number) {
  let items: OfflineEvidence[];
  try { items = await readAll(); } catch { return { sent: 0, failed: 0, pending: 0 }; }
  let sent = 0;
  let failed = 0;
  const queue = items.filter((entry) => entry.userId === userId && (visitId === undefined || entry.visitId === visitId))
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt));
  for (const item of queue) {
    try {
      await send(item);
      await removeEvidence(item.id);
      sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to synchronize evidence.";
      await updateEvidence({ ...item, error: message });
      failed++;
      if (!navigator.onLine || message.includes("could not reach the API")) break;
    }
  }
  return { sent, failed, pending: await pendingEvidence(userId, visitId) };
}

async function updateEvidence(item: OfflineEvidence) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const request = db.transaction(storeName, "readwrite").objectStore(storeName).put(item);
    request.onsuccess = () => { db.close(); resolve(); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

async function removeEvidence(id: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const request = db.transaction(storeName, "readwrite").objectStore(storeName).delete(id);
    request.onsuccess = () => { db.close(); resolve(); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}
