import type { ChecklistAnswers, ChecklistItem, Workflow } from "@fieldvisit/contracts";
import { checklistVisible } from "@fieldvisit/contracts/checklists";
import { calendarDate, choose, fieldError, str, validateField } from "../../http.js";

const kinds = ["check", "yes_no", "text", "number", "select", "multi_select", "date"] as const;
const numeric = (value: unknown) => typeof value === "number" ? value
  : typeof value === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())
    ? Number(value) : NaN;

export function checklistTemplate(body: Record<string, unknown>, prior?: Workflow) {
  if (body.checklist_items === undefined) {
    const checklist = validateField("checklist", () => str(body.checklist ?? prior?.checklist, "Checklist", 5000, false));
    return { checklist, checklist_items: checklist === prior?.checklist ? prior.checklist_items : [] };
  }
  if (!Array.isArray(body.checklist_items) || body.checklist_items.length > 30)
    throw fieldError("checklist_items", "Add up to 30 checklist items.");
  const checklist_items: ChecklistItem[] = [];
  for (const [index, value] of body.checklist_items.entries()) {
    const name = (field: string) => `checklist_${field}_${index}`;
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw fieldError("checklist_items", `Checklist item ${index + 1} is invalid.`);
    const item = value as Record<string, unknown>;
    const label = validateField(name("label"), () => str(item.label, "Question or task", 150));
    const kind = validateField(name("kind"), () => choose(item.kind, kinds, "Answer type"));
    if (typeof item.required !== "boolean") throw fieldError(name("required"), "Choose whether an answer is required.");
    const evidence = item.evidence == null || item.evidence === "none" ? undefined
      : validateField(name("evidence"), () => choose(item.evidence, ["photo", "attachment"] as const, "Evidence requirement"));
    const when = checklistCondition(item.when, checklist_items, name("when"));
    const base = { label, kind, required: item.required, ...(evidence && { evidence }), ...(when && { when }) };
    if (kind === "select" || kind === "multi_select") {
      const options = checklistOptions(item.options, name("options"));
      checklist_items.push({ ...base, options });
      continue;
    }
    if (kind !== "number") {
      checklist_items.push(base);
      continue;
    }
    const unit = validateField(name("unit"), () => str(item.unit, "Unit", 20, false));
    const minimum = rangeLimit(item.min, name("min"));
    const maximum = rangeLimit(item.max, name("max"));
    if (minimum !== undefined && maximum !== undefined && minimum > maximum)
      throw fieldError(name("max"), "The maximum must be at or above the minimum.");
    checklist_items.push({ ...base, ...(unit && { unit }), ...(minimum !== undefined && { min: minimum }), ...(maximum !== undefined && { max: maximum }) });
  }
  return { checklist: checklist_items.map((item) => item.label).join("\n"), checklist_items };
}

function checklistOptions(value: unknown, field: string) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 20)
    throw fieldError(field, "Add between 2 and 20 answer options.");
  const options = value.map((option) => str(option, "Answer option", 100)).filter(Boolean);
  if (options.length !== value.length || new Set(options.map((option) => option.toLowerCase())).size !== options.length)
    throw fieldError(field, "Answer options must be unique and non-empty.");
  return options;
}

function checklistCondition(value: unknown, earlier: ChecklistItem[], field: string) {
  if (value == null) return undefined;
  if (typeof value === "object" && "item" in value && "answer" in value &&
      typeof value.item === "number" && Number.isInteger(value.item) &&
      (earlier[value.item]?.kind === "yes_no" || earlier[value.item]?.kind === "select" || earlier[value.item]?.kind === "multi_select") &&
      ((earlier[value.item]?.kind === "yes_no" && typeof value.answer === "boolean") ||
       ((earlier[value.item]?.kind === "select" || earlier[value.item]?.kind === "multi_select") && typeof value.answer === "string" && earlier[value.item].options?.includes(value.answer)))) {
    return { item: value.item, answer: value.answer };
  }
  throw fieldError(field, "Choose a valid answer from an earlier Yes/No or selection item for this condition.");
}

function rangeLimit(value: unknown, field: string) {
  if (value == null || value === "") return undefined;
  const number = numeric(value);
  if (!Number.isFinite(number)) throw fieldError(field, "Enter a valid number.");
  return number;
}

export function checklistResponses(body: Record<string, unknown>, items: ChecklistItem[], prior?: ChecklistAnswers) {
  const completed = body.completed_items;
  if (!Array.isArray(completed) || completed.length > items.length || completed.some(
    (index) => !Number.isInteger(index) || items[index]?.kind !== "check",
  ) || new Set(completed).size !== completed.length)
    throw fieldError("completed_items", "Checklist selections are invalid. Reload the visit and try again.");

  const raw = body.answers ?? prior ?? {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length > items.length)
    throw fieldError("completed_items", "Checklist answers are invalid. Reload the visit and try again.");
  const answers: ChecklistAnswers = {};
  for (const [key, value] of Object.entries(raw)) {
    const item = /^\d+$/.test(key) && String(Number(key)) === key ? items[Number(key)] : undefined;
    if (!item || item.kind === "check") throw fieldError("completed_items", "A checklist answer does not match this visit.");
    const field = `answer_${key}`;
    if (value === "" || value == null) continue;
    if (item.kind === "number") {
      const reading = numeric(value);
      if (!Number.isFinite(reading)) throw fieldError(field, "Enter a valid reading.");
      answers[key] = reading;
    } else if (item.kind === "yes_no") {
      if (typeof value !== "boolean") throw fieldError(field, "Choose Yes or No.");
      answers[key] = value;
    } else if (item.kind === "select") {
      if (typeof value !== "string" || !item.options?.includes(value)) throw fieldError(field, "Choose one of the listed options.");
      answers[key] = value;
    } else if (item.kind === "multi_select") {
      if (!Array.isArray(value) || value.length === 0 || value.some((option) => typeof option !== "string" || !item.options?.includes(option)))
        throw fieldError(field, "Choose valid options from the list.");
      answers[key] = [...new Set(value)];
    } else if (item.kind === "date") {
      answers[key] = calendarDate(value, "Answer date");
    } else {
      const answer = validateField(field, () => str(value, "Answer", 1000, false));
      if (answer) answers[key] = answer;
    }
  }
  // Evaluate in checklist order so a hidden prerequisite cannot activate its dependants.
  for (const index of items.keys()) {
    if (!checklistVisible(items, answers, index)) delete answers[index];
  }
  return { completed_items: (completed as number[]).filter((index) => checklistVisible(items, answers, index)), answers };
}
