import type { ChecklistAnswers } from "@fieldvisit/contracts";

const prefix = "fieldvisit.visit-draft.";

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
