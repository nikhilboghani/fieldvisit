import type { ChecklistAnswers, ChecklistItem } from "./contracts.js";
export const outcomes: readonly ["Successfully completed", "Partially completed", "Customer unavailable",
  "Customer refused service", "Work could not be completed", "Required equipment unavailable",
  "Site inaccessible", "Rescheduled", "Follow-up required"];
export function resolveChecklist(items: ChecklistItem[] | undefined, text?: string): ChecklistItem[];
export function outsideExpectedRange(item: ChecklistItem, value: unknown): boolean;
export function checklistVisible(items: ChecklistItem[], answers: ChecklistAnswers | undefined, index: number): boolean;
