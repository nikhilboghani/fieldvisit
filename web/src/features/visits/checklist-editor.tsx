import type { ChecklistItem, ChecklistKind } from "@fieldvisit/contracts";
import { Plus, Trash2 } from "lucide-react";
import { ActionButton } from "../../components/layout";
import { Field, Pick } from "../../forms";

const answerTypes: [ChecklistKind, string][] = [
  ["check", "Task completed"], ["yes_no", "Yes or no"], ["text", "Text answer"], ["number", "Numeric reading"],
  ["select", "Single selection"], ["multi_select", "Multiple selection"], ["date", "Date"],
];

export function ChecklistEditor({ items, change }: { items: ChecklistItem[]; change: (items: ChecklistItem[]) => void }) {
  function update(index: number, fields: Partial<ChecklistItem>) {
    change(items.map((item, itemIndex) => itemIndex === index ? { ...item, ...fields } : item));
  }
  function remove(index: number) {
    change(items.filter((_, itemIndex) => itemIndex !== index).map((item) => item.when && item.when.item > index
      ? { ...item, when: { ...item.when, item: item.when.item - 1 } } : item));
  }
  return (
    <fieldset className="checklist-editor wide">
      <legend>Visit checklist</legend>
      <p>Choose what technicians must record. Expected ranges flag unusual readings for review.</p>
      {items.map((item, index) => {
        const referenced = items.some((later) => later.when?.item === index);
        const earlier = items.slice(0, index).flatMap((question, itemIndex): [number, string][] =>
          ["yes_no", "select", "multi_select"].includes(question.kind)
            ? [[itemIndex, `${itemIndex + 1}. ${question.label || "Untitled question"}`]] : []);
        return (
        <fieldset key={index} className="checklist-item">
          <legend>Item {index + 1}</legend>
          <Field label="Question or task" name={`checklist_label_${index}`} placeholder="e.g. Record discharge pressure"
            value={item.label} onChange={(event) => update(index, { label: event.target.value })} maxLength={150} required wide />
          <Pick label="Answer type" name={`checklist_kind_${index}`} options={referenced ? answerTypes.filter(([kind]) => kind === "yes_no") : answerTypes} value={item.kind}
            onChange={(event) => update(index, { kind: event.target.value as ChecklistKind })} />
          <label className="check">
            <input type="checkbox" checked={item.required} onChange={(event) => update(index, { required: event.target.checked })} />
            Required for successful completion
          </label>
          <Pick label="Evidence requirement" options={[["none", "No additional evidence"], ["photo", "Require a photo"], ["attachment", "Require a document"]]}
            value={item.evidence ?? "none"} onChange={(event) => update(index, { evidence: event.target.value === "photo" || event.target.value === "attachment" ? event.target.value : undefined })} />
          {item.kind === "number" && (
            <>
              <Field label="Unit (optional)" name={`checklist_unit_${index}`} placeholder="e.g. bar" maxLength={20} wide
                value={item.unit ?? ""} onChange={(event) => update(index, { unit: event.target.value })} />
              <Field label="Expected minimum (optional)" name={`checklist_min_${index}`} placeholder="e.g. 2.5"
                type="number" step="any" value={item.min ?? ""}
                onChange={(event) => update(index, { min: event.target.value === "" ? undefined : event.target.valueAsNumber })} />
              <Field label="Expected maximum (optional)" name={`checklist_max_${index}`} placeholder="e.g. 5.0"
                type="number" step="any" value={item.max ?? ""}
                onChange={(event) => update(index, { max: event.target.value === "" ? undefined : event.target.valueAsNumber })} />
            </>
          )}
          {(item.kind === "select" || item.kind === "multi_select") && <Field
            label="Answer options (comma-separated)" name={`checklist_options_${index}`} wide
            value={(item.options ?? []).join(", ")}
            placeholder="e.g. Good, Needs attention, Not applicable"
            onChange={(event) => update(index, { options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) })}
            maxLength={2000} required
          />}
          {earlier.length > 0 && (
            <>
              <Pick label="Show when" name={`checklist_when_${index}`} wide={!item.when}
                first="Always show" options={earlier} value={item.when?.item ?? ""}
                onChange={(event) => update(index, { when: event.target.value === "" ? undefined
                  : { item: Number(event.target.value), answer: item.when?.answer ?? true } })} />
              {item.when && (() => {
                const source = items[item.when.item];
                const options: [string, string][] = source?.kind === "yes_no" ? [["yes", "Yes"], ["no", "No"]] : (source?.options ?? []).map((option) => [option, option]);
                const value = source?.kind === "yes_no" ? (item.when.answer ? "yes" : "no") : String(item.when.answer);
                return <Pick label={source?.kind === "multi_select" ? "Contains answer" : "Answer is"} options={options}
                  value={value}
                  onChange={(event) => update(index, { when: { item: item.when!.item, answer: source?.kind === "yes_no" ? event.target.value === "yes" : event.target.value } })} />;
              })()}
            </>
          )}
          {referenced && <p className="muted wide">Another item depends on this answer. Change that condition before removing this question.</p>}
          <ActionButton icon={Trash2} className="link-button danger wide" disabled={referenced} onClick={() => remove(index)}>Remove item</ActionButton>
        </fieldset>
        );
      })}
      <ActionButton icon={Plus} disabled={items.length >= 30}
        onClick={() => change([...items, { label: "", kind: "check", required: true }])}>Add checklist item</ActionButton>
    </fieldset>
  );
}
