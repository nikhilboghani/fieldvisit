export const outcomes = ["Successfully completed", "Partially completed", "Customer unavailable",
  "Customer refused service", "Work could not be completed", "Required equipment unavailable",
  "Site inaccessible", "Rescheduled", "Follow-up required"];

export function resolveChecklist(items, text = "") {
  if (items?.length) return items;
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .map((label) => ({ label, kind: "check", required: true }));
}

export function outsideExpectedRange(item, value) {
  return item.kind === "number" && typeof value === "number" &&
    ((item.min !== undefined && value < item.min) || (item.max !== undefined && value > item.max));
}

export function checklistVisible(items, answers, index) {
  const condition = items[index]?.when;
  return !condition || (condition.item < index && answers?.[condition.item] === condition.answer &&
    checklistVisible(items, answers, condition.item));
}
