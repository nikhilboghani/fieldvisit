import type { ChecklistAnswers, ChecklistItem } from "@fieldvisit/contracts";
import { checklistVisible, outsideExpectedRange } from "@fieldvisit/contracts/checklists";
import { Field, Pick } from "../../forms";

function expected(item: ChecklistItem) {
  if (item.min === undefined && item.max === undefined) return undefined;
  const range = item.min === undefined ? `up to ${item.max}`
    : item.max === undefined ? `at least ${item.min}` : `${item.min}–${item.max}`;
  return `Expected ${range}${item.unit ? ` ${item.unit}` : ""}`;
}

export function ChecklistInputs({ items, completed, answers, errors, toggle, answer }: {
  items: ChecklistItem[];
  completed: number[];
  answers: ChecklistAnswers;
  errors: Record<string, string>;
  toggle: (index: number, checked: boolean) => void;
  answer: (index: number, value: ChecklistAnswers[string] | undefined) => void;
}) {
  if (!items.length) return null;
  return (
    <fieldset className="checklist-inputs">
      <legend>Checklist</legend>
      {items.map((item, index) => {
        if (!checklistVisible(items, answers, index)) return null;
        const label = `${item.label}${item.kind === "number" && item.unit ? ` (${item.unit})` : ""} · ${item.required ? "Required for success" : "Optional"}`;
        const value = answers[index];
        const error = errors[`answer_${index}`];
        const reading = item.kind === "number" && (typeof value === "number" || (typeof value === "string" && value.trim())) ? Number(value) : undefined;
        return <div key={index}>
          {item.evidence === "photo" && <p className="field-hint">A visit photo is required for this checklist item.</p>}
          {item.kind === "check" ? (
            <label className="check"><input type="checkbox" checked={completed.includes(index)}
              onChange={(event) => toggle(index, event.target.checked)} />{label}</label>
          ) : item.kind === "yes_no" ? (
            <Pick label={label} first="Choose Yes or No" options={[["yes", "Yes"], ["no", "No"]]} error={error}
              value={value === true ? "yes" : value === false ? "no" : ""}
              onChange={(event) => answer(index, event.target.value ? event.target.value === "yes" : undefined)} />
          ) : item.kind === "select" ? (
            <Pick label={label} first="Choose an option" options={item.options ?? []} error={error}
              value={typeof value === "string" ? value : ""}
              onChange={(event) => answer(index, event.target.value || undefined)} />
          ) : item.kind === "multi_select" ? (
            <fieldset className="checklist-choice-group"><legend>{label}</legend>
              {(item.options ?? []).map((option) => <label className="check" key={option}>
                <input type="checkbox" checked={Array.isArray(value) && value.includes(option)}
                  onChange={(event) => {
                    const selected = Array.isArray(value) ? value : [];
                    answer(index, event.target.checked ? [...selected, option] : selected.filter((item) => item !== option));
                  }} />{option}
              </label>)}
              {error && <p className="field-error">{error}</p>}
            </fieldset>
          ) : item.kind === "date" ? (
            <Field label={label} type="date" error={error} value={typeof value === "string" ? value : ""}
              onChange={(event) => answer(index, event.target.value || undefined)} />
          ) : item.kind === "number" ? (
            <Field label={label} type="number" step="any" inputMode="decimal" placeholder="Enter the measured value"
              hint={expected(item)} error={error} value={typeof value === "boolean" ? "" : value ?? ""}
              onChange={(event) => answer(index, event.target.value || undefined)} />
          ) : (
            <Field label={label} error={error}><textarea rows={2} maxLength={1000} placeholder="Enter what you observed"
              value={typeof value === "string" ? value : ""}
              onChange={(event) => answer(index, event.target.value || undefined)} /></Field>
          )}
          {outsideExpectedRange(item, reading) && <p className="field-error">Outside expected range. Record the value you measured.</p>}
        </div>;
      })}
      {errors.completed_items && <p className="field-error" role="alert">{errors.completed_items}</p>}
    </fieldset>
  );
}

export function ChecklistResults({ items, completed, answers, showStatus = true }: {
  items: ChecklistItem[];
  completed?: number[];
  answers?: ChecklistAnswers;
  showStatus?: boolean;
}) {
  if (!items.length) return null;
  return <ul className="checklist-results">{items.map((item, index) => {
    if (showStatus && !checklistVisible(items, answers, index)) return null;
    const value = answers?.[index];
    const rendered = typeof value === "boolean" ? (value ? "Yes" : "No")
      : Array.isArray(value) ? value.join(", ")
      : value !== undefined ? `${value}${item.unit ? ` ${item.unit}` : ""}` : "Unanswered";
    return <li key={index}>
      {item.label}{showStatus && ` — ${item.kind === "check" ? completed?.includes(index) ? "Done" : "Open" : rendered}`}
      {!showStatus && item.when && <span> · Shown when item {item.when.item + 1} is {item.when.answer ? "Yes" : "No"}</span>}
      {showStatus && outsideExpectedRange(item, value) && <span className="field-error"> Outside expected range. {expected(item)}.</span>}
    </li>;
  })}</ul>;
}
