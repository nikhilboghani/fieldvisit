import type { ChecklistAnswers } from "@fieldvisit/contracts";

const prefix = "fieldvisit.visit-draft.";
const actionKey = "fieldvisit.offline-actions";

export interface VisitDraft {
  notes: string;
  completed: number[];
  answers?: ChecklistAnswers;
  version: number;
}
export function visitDraftKey(user: number, visit: number) {
  return `${prefix}${user}.${visit}`;
}
export function readVisitDraft(key: string): VisitDraft | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    const value = JSON.parse(raw);
    if (typeof value?.notes === "string" && Array.isArray(value.completed) &&
      value.completed.every((item: unknown) => Number.isInteger(item)) && Number.isInteger(value.version)) return value;
  } catch {
    return;
  }
}
export function storeVisitDraft(key: string, draft?: VisitDraft) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
export function clearVisitDrafts() {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage can be disabled by browser policy.
  }
}

export interface OfflineVisitAction {
  id: string;
  userId: number;
  visitId: number;
  action: string;
  body: Record<string, unknown>;
  createdAt: string;
  error?: string;
}

function readActions(): OfflineVisitAction[] {
  try {
    const raw = localStorage.getItem(actionKey);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string" && Number.isInteger(item.userId) && Number.isInteger(item.visitId) && typeof item.action === "string" && item.body && typeof item.body === "object") : [];
  } catch {
    return [];
  }
}

function writeActions(actions: OfflineVisitAction[]) {
  try {
    localStorage.setItem(actionKey, JSON.stringify(actions.slice(-100)));
    return true;
  } catch {
    return false;
  }
}

export function enqueueVisitAction(userId: number, visitId: number, action: string, body: Record<string, unknown>) {
  const actions = readActions();
  const duplicate = actions.some((item) => item.userId === userId && item.visitId === visitId && item.action === action && JSON.stringify(item.body) === JSON.stringify(body));
  if (duplicate) return true;
  return writeActions([...actions, { id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, userId, visitId, action, body, createdAt: new Date().toISOString() }]);
}

export const visitSyncEvent = "fieldvisit:visits-synchronized";

export function pendingVisitActions(userId: number, visitId: number) {
  return readActions().filter((item) => item.userId === userId && item.visitId === visitId).length;
}

export async function flushVisitActions(userId: number, send: (item: OfflineVisitAction) => Promise<{ version?: number }>) {
  const actions = readActions();
  let sent = 0;
  let failed = 0;
  const remaining: OfflineVisitAction[] = [];
  const versions = new Map<number, number>();
  for (let index = 0; index < actions.length; index++) {
    const item = actions[index];
    if (item.userId !== userId) { remaining.push(item); continue; }
    try {
      const version = versions.get(item.visitId);
      if (version !== undefined) item.body = { ...item.body, version };
      const result = await send(item);
      if (result.version !== undefined) versions.set(item.visitId, result.version);
      sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to synchronize this visit action.";
      if (!navigator.onLine || message.includes("could not reach the API")) {
        remaining.push(item);
        remaining.push(...actions.slice(index + 1));
        break;
      }
      failed++;
      remaining.push({ ...item, error: message });
    }
  }
  writeActions(remaining);
  return { sent, failed, pending: remaining.filter((item) => item.userId === userId).length };
}
