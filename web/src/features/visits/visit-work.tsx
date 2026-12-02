import { useRef, useState, type FormEvent } from "react";
import { LocateFixed, MapPinOff, Play, Save, Send, Signature, Trash2, Undo2 } from "lucide-react";
import { ActionButton } from "../../components/layout";
import type { Assignment, ChecklistAnswers, ChecklistItem, VisitPhoto } from "@fieldvisit/contracts";
import { checklistVisible, outcomes } from "@fieldvisit/contracts/checklists";
import { Badge } from "../../dashboard";
import { Field, Pick } from "../../forms";
import { api, ApiError, errorText } from "../../lib";
import { VisitPhotos } from "./visit-photos";
import { readVisitDraft, storeVisitDraft } from "./visit-draft";
import { SignaturePad } from "./signature-pad";
import { ChecklistInputs, ChecklistResults } from "./checklist-responses";

type Position = { latitude: number; longitude: number; accuracy: number; captured_at: number };
const outcomeExamples: Record<string, string> = {
  "Customer unavailable": "e.g. The contact was unavailable after two calls and a 15-minute wait.",
  "Site inaccessible": "e.g. Security could not admit visitors without the renewed permit.",
  "Required equipment unavailable": "e.g. The replacement pressure regulator was not in stock.",
  "Partially completed": "e.g. Inspected the pump. Replacement is pending a spare part.",
};

function locate(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location is unavailable on this device. You can record an exception for review."));
      return;
    }
    navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => resolve({
      latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, captured_at: timestamp,
    }), () => reject(new Error("Could not get your location. Check your browser permissions or record an exception for review.")), {
      maximumAge: 0, timeout: 15_000, enableHighAccuracy: true,
    });
  });
}

export function VisitWork({ visit, checklist, refresh, draftKey, canRemovePhotos }: {
  visit: Assignment;
  checklist: ChecklistItem[];
  refresh: () => Promise<void>;
  draftKey: string;
  canRemovePhotos: boolean;
}) {
  const { execution } = visit;
  const [completed, setCompleted] = useState(execution.completed_items ?? []);
  const [answers, setAnswers] = useState<ChecklistAnswers>(execution.answers ?? {});
  const [notes, setNotes] = useState(execution.notes ?? "");
  const [outcome, setOutcome] = useState(visit.outcome);
  const [followup, setFollowup] = useState(Boolean(execution.followup_request));
  const acknowledgement = execution.acknowledgement;
  const [signature, setSignature] = useState(() => acknowledgement && "name" in acknowledgement
    ? acknowledgement.signature_id
    : visit.photos.filter((item) => item.source === "signature").at(-1)?.id);
  const [drawing, setDrawing] = useState(false);
  const [confirmed, setConfirmed] = useState(acknowledgement && "reason" in acknowledgement ? "no" : "yes");
  const [reason, setReason] = useState("");
  const [exception, setException] = useState(false);
  const [locationFailed, setLocationFailed] = useState(false);
  const [lastPosition, setLastPosition] = useState<Position>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(() => readVisitDraft(draftKey));
  const [local, setLocal] = useState(false);
  const attempt = useRef<{ input: string; id?: string } | null>(null);
  const editable = visit.status === "In progress" || visit.review === "Correction requested";
  const locationAction = visit.status === "Scheduled" ? "check-in" : editable && !execution.check_out ? "check-out" : null;
  const photoPath = `/assignments/${visit.id}/photos`;
  const photos = visit.photos.filter((item) => item.source !== "signature");
  const suggestPin = locationAction === "check-in" && visit.site_pin_needed;
  const missingChecklist = (!outcome || outcome === "Successfully completed") ? checklist.flatMap((item, index) =>
    item.required && checklistVisible(checklist, answers, index) &&
      (item.kind === "check" ? !completed.includes(index) : !Object.hasOwn(answers, index)) ? [item.label] : []) : [];
  const outstanding = [
    ...missingChecklist.map((label) => `Complete “${label}” for a successful visit`),
    ...(visit.requires_photo && !photos.length ? ["Add a photo of the work"] : []),
    ...(!notes.trim() ? ["Add work notes"] : []),
    ...(execution.check_out && !outcome ? ["Select the visit outcome"] : []),
    ...(visit.requires_signature && confirmed === "yes" && !signature
      ? ["Capture the customer’s signature or explain why they couldn’t confirm"] : []),
  ];
  const currentStep = visit.status === "Scheduled" ? "Arrival" : execution.check_out ? "Submit" : "Work";
  const planned = [
    ...(checklist.length ? ["Visit checklist"] : []),
    ...(visit.requires_photo ? ["Photo of the work"] : []),
    ...(visit.requires_signature ? ["Customer signature when available"] : []),
  ];

  async function run(work: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    setFields({});
    try {
      await work();
      await refresh();
      setMessage(success);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFields(err.fields);
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  function remember(nextNotes: string, nextCompleted: number[], nextAnswers = answers) {
    const record = { notes: nextNotes, completed: nextCompleted, answers: nextAnswers, version: visit.version };
    if (storeVisitDraft(draftKey, record)) {
      setLocal(true);
      setDraft(undefined);
    }
  }
  function clearDraft() {
    storeVisitDraft(draftKey);
    setLocal(false);
    setDraft(undefined);
  }
  function change(action: string, fields: Record<string, unknown>) {
    return api(`/assignments/${visit.id}`, "PATCH", { action, version: visit.version, ...fields });
  }
  function capture() {
    if (!locationAction) return;
    void run(async () => {
      try {
        setLastPosition(undefined);
        const position = await locate();
        setLastPosition(position);
        await change(locationAction, { position, ...(suggestPin && { suggest_site_pin: true }) });
      } catch (err) {
        setLocationFailed(true);
        throw err;
      }
      setLocationFailed(false);
      setException(false);
      setReason("");
      setLastPosition(undefined);
    }, suggestPin ? "Arrived. Your site pin was sent for review." : locationAction === "check-in" ? "Arrival recorded." : "Departure recorded.");
  }
  function submitException(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!locationAction) return;
    void run(async () => {
      const position = lastPosition && Date.now() - lastPosition.captured_at <= 120_000 ? lastPosition : undefined;
      await change(locationAction, { reason, position });
      setLocationFailed(false);
      setException(false);
      setReason("");
      setLastPosition(undefined);
    }, "Location exception recorded for manager review.");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (visit.requires_photo && photos.length === 0) {
      setFields({ photos: "Add at least one visit photo before submitting." });
      return;
    }
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const payload = { ...fields, outcome, notes, completed_items: completed, answers, signature_id: confirmed === "yes" ? signature : undefined };
    const input = JSON.stringify(payload);
    if (attempt.current?.input !== input) attempt.current = { input, id: globalThis.crypto?.randomUUID?.() };
    const request_id = attempt.current.id;
    void run(async () => {
      await change("submit", { ...payload, request_id });
      clearDraft();
      attempt.current = null;
    }, "Visit submitted for review.");
  }
  function addPhoto(file: File | undefined, source: "camera" | "gallery") {
    if (!file || busy) return;
    if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP photo up to 5 MB.");
      return;
    }
    void run(async () => { await api(`${photoPath}?source=${source}`, "POST", file); }, "Photo added.");
  }
  function saveSignature(image: Blob) {
    void run(async () => {
      const attachment = await api<VisitPhoto>(`${photoPath}?source=signature`, "POST", image);
      setSignature(attachment.id);
      setDrawing(false);
    }, "Customer signature captured.");
  }

  const locationControls = locationAction && <section className="field-location">
    <h3>{locationAction === "check-in" ? "Record your arrival" : "Record your departure"}</h3>
    {suggestPin && <p>This site has no saved entrance pin. At the entrance, tap I’m here to send your current location to a manager for review.</p>}
    {locationAction === "check-out" && <p>Tap Finish work when you’re ready to leave. Then confirm the outcome and submit.</p>}
    <div className="detail-actions">
      <ActionButton icon={LocateFixed} className="primary" disabled={busy} onClick={capture}>
        {locationFailed ? "Try location again" : locationAction === "check-in" ? "I’m here" : "Finish work"}
      </ActionButton>
      <ActionButton icon={MapPinOff} aria-expanded={exception} disabled={busy} onClick={() => setException(!exception)}>
        {exception ? "Hide explanation" : "Explain a location problem"}
      </ActionButton>
    </div>
    {locationFailed && error && <p className="form-error" role="alert">{error}</p>}
    {exception && <form className="form-stack" onSubmit={submitException}>
      <Field label="What happened?" placeholder="e.g. GPS signal is unavailable inside the plant." required maxLength={900}
        value={reason} onChange={(event) => setReason(event.target.value)} />
      <ActionButton icon={Save} type="submit" disabled={busy}>Send explanation for review</ActionButton>
    </form>}
  </section>;

  return (
    <div className="visit-work">
      {(visit.status === "Scheduled" || editable) && <ol className="visit-steps" aria-label="Visit progress">
        {["Arrival", "Work", "Submit"].map((step) => <li key={step} aria-current={step === currentStep ? "step" : undefined}>{step}</li>)}
      </ol>}
      {visit.review && <p><Badge>{visit.review}</Badge></p>}
      {execution.review_note && <p>Manager feedback: {execution.review_note}</p>}
      {execution.check_in && <p>{execution.check_in.result === "Verified" ? "Arrival verified"
        : execution.site_pin_review?.status === "Pending" ? "Arrival recorded · Site pin pending manager review"
        : execution.site_pin_review?.status === "Approved" ? "Site pin approved for future visits"
        : execution.site_pin_review?.status === "Dismissed" ? "Site pin suggestion dismissed · Arrival flagged for review"
        : "Arrival recorded · Location flagged for review"}</p>}
      {visit.status === "In progress" && !execution.started_at && !execution.check_out && (
        <ActionButton icon={Play} disabled={busy} onClick={() => void run(async () => {
          await change("start-work", {});
        }, "Work start recorded.")}>Record work start</ActionButton>
      )}
      {execution.started_at && <p>Work started</p>}
      {execution.check_out && <p>{execution.check_out.result === "Verified" ? "Departure verified" : "Departure recorded · Location flagged for review"}</p>}
      {locationAction === "check-in" && locationControls}
      {visit.status === "Scheduled" && planned.length > 0 && <p><strong>Plan to collect</strong> · {planned.join(" · ")}</p>}
      {(editable || photos.length > 0) && (
        <section className="visit-photo-section">
          <h3>Visit photos</h3>
          {fields.photos && <p className="field-error" role="alert">{fields.photos}</p>}
          {editable && <p>{visit.requires_photo ? "Take at least one photo that shows the work or what prevented it." : "Add photos if they help show the work."} Up to eight photos, 5 MB each.</p>}
          <VisitPhotos photos={photos} path={photoPath} remove={canRemovePhotos && !busy && visit.status === "In progress" && !visit.review ? (id) => {
            void run(async () => { await api(`${photoPath}/${id}`, "DELETE"); }, "Photo removed.");
          } : undefined} />
          {editable && photos.length < 8 && (
            <div className="form-grid">
              <Field label="Take a photo" type="file" capture="environment" accept="image/jpeg,image/png,image/webp" disabled={busy}
                onChange={(event) => { addPhoto(event.currentTarget.files?.[0], "camera"); event.currentTarget.value = ""; }} />
              <Field label="Choose a photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
                onChange={(event) => { addPhoto(event.currentTarget.files?.[0], "gallery"); event.currentTarget.value = ""; }} />
            </div>
          )}
        </section>
      )}
      {editable ? (
        <form className="form-stack" onSubmit={submit}>
          {draft && <div className="detail-actions">
            <p>{draft.version === visit.version ? "A checklist and notes draft is saved in this tab." : "This visit changed since a draft was saved. Review the latest version before restoring your draft."}</p>
            <ActionButton icon={Undo2} onClick={() => {
              const items = draft.completed.filter((index) => checklist[index]?.kind === "check");
              setCompleted(items);
              setNotes(draft.notes);
              const restored = Object.fromEntries(Object.entries(draft.answers ?? {}).filter(([key]) => {
                const item = checklist[Number(key)];
                return item && item.kind !== "check";
              }));
              setAnswers(restored);
              remember(draft.notes, items, restored);
            }}>Restore draft</ActionButton>
            <ActionButton icon={Trash2} className="secondary danger" onClick={clearDraft}>Discard draft</ActionButton>
          </div>}
          <ChecklistInputs items={checklist} completed={completed} answers={answers} errors={fields}
            toggle={(index, checked) => {
              const next = checked ? [...completed, index] : completed.filter((entry) => entry !== index);
              setCompleted(next);
              remember(notes, next);
            }}
            answer={(index, value) => {
              const next = { ...answers };
              if (value === undefined) delete next[index];
              else next[index] = value;
              setAnswers(next);
              remember(notes, completed, next);
            }} />
          <Field label="Work notes" error={fields.notes}>
            <textarea placeholder="e.g. Replaced the air filter and confirmed the unit is running." required maxLength={4000} rows={3} value={notes} onChange={(event) => {
              setNotes(event.target.value);
              remember(event.target.value, completed);
            }} />
          </Field>
          {execution.check_out && (
            <>
              <Pick label="Visit outcome" options={[...outcomes]} first="Choose an outcome" required error={fields.outcome}
                value={outcome} onChange={(event) => {
                  const next = event.target.value;
                  setOutcome(next);
                  if (["Customer unavailable", "Site inaccessible"].includes(next)) setConfirmed("no");
                }} />
              {outcome && outcome !== "Successfully completed" && (
                <Field label="Reason for this outcome" error={fields.outcome_reason}>
                  <textarea name="outcome_reason" rows={2} maxLength={1200} required defaultValue={execution.outcome_reason}
                    placeholder={outcomeExamples[outcome] || "Explain what prevented completion or what needs to happen next."} />
                </Field>
              )}
              {outcome !== "Follow-up required" && <label className="check">
                <input type="checkbox" checked={followup} onChange={(event) => setFollowup(event.target.checked)} />
                Request a follow-up from the manager
              </label>}
              {(followup || outcome === "Follow-up required") && (
                <>
                  <Field label="Follow-up action" name="followup_action" maxLength={1200} required error={fields.followup_action} defaultValue={execution.followup_request?.action}
                    placeholder="e.g. Order the replacement valve and book a return visit." />
                  <Field label="Suggested follow-up due date" name="followup_due" type="date" required error={fields.followup_due} defaultValue={execution.followup_request?.due} />
                </>
              )}
              <Pick label="Customer confirmed the visit" options={[["yes", "Yes"], ["no", "Unavailable or declined"]]}
                value={confirmed} onChange={(event) => setConfirmed(event.target.value)} />
              {confirmed === "yes" ? (
                <Field key="customer" label="Customer name" name="customer_name" required maxLength={150} error={fields.customer_name}
                  placeholder="e.g. Neha Shah"
                  defaultValue={acknowledgement && "name" in acknowledgement ? acknowledgement.name : ""} />
              ) : (
                <Field key="reason" label="Reason confirmation was unavailable" name="acknowledgement_reason" required maxLength={900} error={fields.acknowledgement_reason}
                  placeholder="e.g. The site supervisor had already left."
                  defaultValue={acknowledgement && "reason" in acknowledgement ? acknowledgement.reason : ""} />
              )}
              {confirmed === "yes" && <>
                {signature && <p><a href={`/api${photoPath}/${signature}`} target="_blank" rel="noopener noreferrer">View captured signature</a></p>}
                {!drawing && <ActionButton icon={Signature} disabled={busy} onClick={() => setDrawing(true)}>
                  {signature ? "Capture again" : visit.requires_signature ? "Capture required signature" : "Capture a signature"}
                </ActionButton>}
                {drawing && <SignaturePad save={saveSignature} busy={busy} />}
                {fields.signature_id && <p className="field-error" role="alert">{fields.signature_id}</p>}
              </>}
            </>
          )}
          {outstanding.length > 0 && <section className="visit-outstanding" aria-label="Still needed to submit">
            <h3>Still needed to submit</h3>
            <ul>{outstanding.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </section>}
          <div className="detail-actions">
            <ActionButton icon={Save} disabled={busy} onClick={() => void run(async () => {
              await change("save", { notes, completed_items: completed, answers });
              clearDraft();
            }, "Work saved.")}>Save work</ActionButton>
            {execution.check_out && <ActionButton icon={Send} className="primary" type="submit" disabled={busy}>Submit for review</ActionButton>}
          </div>
          {local && <p role="status">Draft saved in this tab. Save work to sync it to FieldVisit.</p>}
        </form>
      ) : (
        <>
          {checklist.length > 0 && <><h3>Checklist</h3><ChecklistResults items={checklist} completed={completed} answers={answers} showStatus={Boolean(execution.submitted_at)} /></>}
          {visit.outcome && <p>{visit.outcome}</p>}
          {execution.outcome_reason && <p>{execution.outcome_reason}</p>}
          {execution.followup_request && <p>Follow-up requested by {execution.followup_request.due}. {execution.followup_request.action}</p>}
          {execution.notes && <p>{execution.notes}</p>}
        </>
      )}
      {locationAction === "check-out" && locationControls}
      {busy && <p role="status">Working…</p>}
      {message && <p role="status">{message}</p>}
      {error && !(locationAction && locationFailed) && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
