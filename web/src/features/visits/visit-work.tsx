import { useEffect, useRef, useState } from "react";
import { CalendarClock, KeyRound, LocateFixed, MapPinOff, Play, Save, Send, Signature, Trash2, Undo2 } from "lucide-react";
import { ActionButton } from "../../components/layout";
import type { Assignment, ChecklistAnswers, ChecklistItem, VisitPhoto } from "@fieldvisit/contracts";
import { checklistVisible, outcomes } from "@fieldvisit/contracts/checklists";
import { Badge } from "../../dashboard";
import { Field, Form, Pick } from "../../forms";
import { api, ApiError, errorText } from "../../lib";
import { VisitPhotos } from "./visit-photos";
import { enqueueVisitAction, pendingVisitActions, readVisitDraft, storeVisitDraft, visitSyncEvent } from "./visit-draft";
import { discardFailedEvidence, enqueueEvidence, evidenceUploadPath, failedVisitEvidence, pendingEvidence, retryEvidenceSyncEvent } from "./offline-evidence";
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

export function VisitWork({ visit, checklist, refresh, draftKey, userId, canRemovePhotos }: {
  visit: Assignment;
  checklist: ChecklistItem[];
  refresh: () => Promise<void>;
  draftKey: string;
  userId: number;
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
  const [pendingSignature, setPendingSignature] = useState(false);
  const [confirmed, setConfirmed] = useState(acknowledgement && "reason" in acknowledgement ? "no" : "yes");
  const [ackMethod, setAckMethod] = useState<"manual" | "otp">(acknowledgement && "name" in acknowledgement && acknowledgement.method === "otp" ? "otp" : "manual");
  const [otpCode, setOtpCode] = useState("");
  const [otpDelivery, setOtpDelivery] = useState<"manual" | "sms">("manual");
  const [otpInput, setOtpInput] = useState("");
  const [otpExpires, setOtpExpires] = useState("");
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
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
  const [pendingSync, setPendingSync] = useState(() => pendingVisitActions(userId, visit.id) > 0);
  const [pendingEvidenceSync, setPendingEvidenceSync] = useState(false);
  const [failedEvidence, setFailedEvidence] = useState<Awaited<ReturnType<typeof failedVisitEvidence>>>([]);
  const queued = useRef(false);
  const attempt = useRef<{ input: string; id?: string } | null>(null);
  const editable = visit.status === "In progress" || visit.review === "Correction requested";
  const locationAction = visit.status === "Scheduled" ? "check-in" : editable && !execution.check_out ? "check-out" : null;
  const photoPath = `/assignments/${visit.id}/photos`;
  const evidence = visit.photos.filter((item) => item.source !== "signature");
  const photos = evidence.filter((item) => item.source !== "attachment");
  const documents = evidence.filter((item) => item.source === "attachment");
  const suggestPin = locationAction === "check-in" && visit.site_pin_needed;
  const missingChecklist = (!outcome || outcome === "Successfully completed") ? checklist.flatMap((item, index) =>
    item.required && checklistVisible(checklist, answers, index) &&
      (item.kind === "check" ? !completed.includes(index) : !Object.hasOwn(answers, index)) ? [item.label] : []) : [];
  const requiredChecklistPhotos = (!outcome || outcome === "Successfully completed") ? checklist.filter((item, index) =>
    item.evidence === "photo" && checklistVisible(checklist, answers, index)).length : 0;
  const requiredChecklistAttachments = (!outcome || outcome === "Successfully completed") ? checklist.filter((item, index) =>
    item.evidence === "attachment" && checklistVisible(checklist, answers, index)).length : 0;
  const outstanding = [
    ...missingChecklist.map((label) => `Complete “${label}” for a successful visit`),
    ...(visit.requires_photo && !photos.length ? ["Add a photo of the work"] : []),
    ...(requiredChecklistPhotos > photos.length ? [`Add ${requiredChecklistPhotos} checklist evidence photo${requiredChecklistPhotos === 1 ? "" : "s"}`] : []),
    ...(requiredChecklistAttachments > documents.length ? [`Add ${requiredChecklistAttachments} checklist document${requiredChecklistAttachments === 1 ? "" : "s"}`] : []),
    ...(!notes.trim() ? ["Add work notes"] : []),
    ...(execution.check_out && !outcome ? ["Select the visit outcome"] : []),
    ...(visit.requires_signature && confirmed === "yes" && !signature
      ? ["Capture the customer’s signature or explain why they couldn’t confirm"] : []),
  ];
  const currentStep = visit.status === "Scheduled" ? "Arrival" : execution.check_out ? "Submit" : "Work";
  const planned = [
    ...(checklist.length ? ["Visit checklist"] : []),
    ...(visit.requires_photo ? ["Photo of the work"] : []),
    ...(requiredChecklistPhotos ? ["Checklist evidence photo"] : []),
    ...(requiredChecklistAttachments ? ["Checklist evidence document"] : []),
    ...(visit.requires_signature ? ["Customer signature when available"] : []),
  ];

  useEffect(() => {
    let active = true;
    function refreshPending() {
      setPendingSync(pendingVisitActions(userId, visit.id) > 0);
      void pendingEvidence(userId, visit.id).then((count) => {
        if (active) setPendingEvidenceSync(count > 0);
      });
      void failedVisitEvidence(userId, visit.id).then((items) => {
        if (active) setFailedEvidence(items);
      });
    }
    refreshPending();
    window.addEventListener(visitSyncEvent, refreshPending);
    return () => {
      active = false;
      window.removeEventListener(visitSyncEvent, refreshPending);
    };
  }, [userId, visit.id]);
  useEffect(() => {
    if (!pendingSignature) return;
    const uploaded = visit.photos.filter((item) => item.source === "signature").at(-1);
    if (uploaded) { setSignature(uploaded.id); setPendingSignature(false); }
  }, [pendingSignature, visit.photos]);

  async function run(work: () => Promise<void>, success: string) {
    setBusy(true);
    queued.current = false;
    setError("");
    setMessage("");
    setFields({});
    try {
      await work();
      if (queued.current) setMessage(success + " It will synchronize when you are back online.");
      else { await refresh(); setMessage(success); }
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
  async function change(action: string, fields: Record<string, unknown>) {
    const body = { action, version: visit.version, ...fields };
    try {
      return await api(`/assignments/${visit.id}`, "PATCH", body);
    } catch (error) {
      const message = errorText(error);
      if (["request-otp", "verify-otp"].includes(action)) throw error;
      if (navigator.onLine && !(error instanceof TypeError) && !message.includes("could not reach the API")) throw error;
      const queuedBody = ["check-in", "check-out"].includes(action) ? { ...body, offline_captured: true } : body;
      if (!enqueueVisitAction(userId, visit.id, action, queuedBody)) throw error;
      queued.current = true;
      setPendingSync(true);
      return { queued: true };
    }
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
  function submitException(values: Record<string, string>) {
    if (!locationAction) return;
    void run(async () => {
      const position = lastPosition && Date.now() - lastPosition.captured_at <= 120_000 ? lastPosition : undefined;
      await change(locationAction, { reason: values.reason, position });
      setLocationFailed(false);
      setException(false);
      setReason("");
      setLastPosition(undefined);
    }, "Location exception recorded for manager review.");
  }
  async function submit(values: Record<string, string>) {
    if (pendingEvidenceSync && navigator.onLine) {
      setError("Retry evidence sync before submitting this visit.");
      return;
    }
    if (visit.requires_photo && photos.length === 0) {
      setFields({ photos: "Add at least one visit photo before submitting." });
      return;
    }
    const payload = { ...values, outcome, notes, completed_items: completed, answers, signature_id: confirmed === "yes" ? signature : undefined,
      acknowledgement_method: confirmed === "yes" ? ackMethod : undefined };
    const input = JSON.stringify(payload);
    if (attempt.current?.input !== input) attempt.current = { input, id: globalThis.crypto?.randomUUID?.() };
    const request_id = attempt.current.id;
    void run(async () => {
      await change("submit", { ...payload, request_id });
      clearDraft();
      attempt.current = null;
    }, "Visit submission saved.");
  }
  function addPhoto(file: File | undefined, source: "camera" | "gallery") {
    if (!file || busy) return;
    if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP photo up to 5 MB.");
      return;
    }
    void run(async () => { await uploadEvidence(file, source, "photos"); }, "Photo added.");
  }
  function addAttachment(file: File | undefined) {
    if (!file || busy) return;
    if (file.size > 5 * 1024 * 1024 || !["application/pdf", "text/plain", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(file.type)) {
      setError("Choose a PDF, text, or Word document up to 5 MB.");
      return;
    }
    void run(async () => { await uploadEvidence(file, "gallery", "attachments"); }, "Document added.");
  }
  async function uploadEvidence(file: Blob, source: "camera" | "gallery" | "signature", kind: "photos" | "attachments") {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    try {
      return await api<VisitPhoto>(evidenceUploadPath(visit.id, kind, source, id, new Date().toISOString()), "POST", file);
    } catch (error) {
      const message = errorText(error);
      if (navigator.onLine && !(error instanceof TypeError) && !message.includes("could not reach the API")) throw error;
      try {
        await enqueueEvidence(id, userId, visit.id, source, kind, file);
        queued.current = true;
        setPendingEvidenceSync(true);
        return undefined;
      } catch {
        throw error;
      }
    }
  }
  function saveSignature(image: Blob) {
    void run(async () => {
      const attachment = await uploadEvidence(image, "signature", "photos");
      if (attachment) setSignature(attachment.id);
      else setPendingSignature(true);
      setDrawing(false);
    }, "Customer signature captured.");
  }
  function requestOtp() {
    void run(async () => {
      const result = await change("request-otp", {}) as { otp_code?: string; expires_at: string; delivery?: "manual" | "sms" };
      setOtpCode(result.otp_code ?? "");
      setOtpDelivery(result.delivery ?? "manual");
      setOtpInput("");
      setOtpExpires(result.expires_at);
      setAckMethod("otp");
    }, "Customer verification code generated. Share it with the customer.");
  }
  function verifyOtp() {
    void run(async () => {
      await change("verify-otp", { otp_code: otpInput });
      setAckMethod("otp");
    }, "Customer verification confirmed.");
  }
  function respondToSuggestion(action: "accept" | "reject") {
    if (!visit.reschedule_request) return;
    const reason = action === "reject" ? window.prompt("Why are you rejecting this suggested time?", "The customer needs another time.") : "Accepted by employee.";
    if (!reason?.trim()) return;
    void run(async () => {
      await api(`/assignments/${visit.id}/reschedule-requests/${visit.reschedule_request!.id}`, "PATCH", { action, reason });
    }, action === "accept" ? "Suggested time accepted." : "Suggested time rejected.");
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
    {exception && <Form grid={false} button="Send explanation for review" buttonIcon={Save} submitDisabled={busy}
      onSave={async (values) => submitException(values)}>
      <Field name="reason" label="What happened?" placeholder="e.g. GPS signal is unavailable inside the plant." required maxLength={900}
        value={reason} onChange={(event) => setReason(event.target.value)} />
    </Form>}
  </section>;

  return (
    <div className="visit-work">
      {(visit.status === "Scheduled" || editable) && <ol className="visit-steps" aria-label="Visit progress">
        {["Arrival", "Work", "Submit"].map((step) => <li key={step} aria-current={step === currentStep ? "step" : undefined}>{step}</li>)}
      </ol>}
      {visit.review && <p><Badge>{visit.review}</Badge></p>}
      {execution.review_note && <p>Manager feedback: {execution.review_note}</p>}
      {(pendingSync || pendingEvidenceSync) && <p className="notice" role="status">This visit has {pendingEvidenceSync ? "evidence" : "an action"} waiting to synchronize. Keep this tab open or reconnect to the internet.</p>}
      {(pendingEvidenceSync || pendingSync) && <button type="button" className="secondary" onClick={() => {
        setError("");
        window.dispatchEvent(new Event(retryEvidenceSyncEvent));
      }}>{pendingEvidenceSync ? "Retry evidence sync" : "Retry visit sync"}</button>}
      {failedEvidence.length > 0 && <ul className="form-stack">
        {failedEvidence.map((item) => <li key={item.id}>
          <p>{item.kind === "attachments" ? "Document" : item.source === "signature" ? "Signature" : "Photo"}: {item.error}</p>
          <button type="button" className="secondary" onClick={() => {
            if (!window.confirm("Discard this queued file from this device?")) return;
            void discardFailedEvidence(userId, visit.id, item.id).then(() => {
              if (item.source === "signature") setPendingSignature(false);
              window.dispatchEvent(new Event(visitSyncEvent));
            }).catch((error) => setError(errorText(error)));
          }}>Discard queued file</button>
        </li>)}
      </ul>}
      {execution.check_in && <p>{execution.check_in.result === "Verified" ? "Arrival verified"
        : execution.check_in.result === "Captured offline" ? "Arrival captured offline · server validation pending"
        : execution.site_pin_review?.status === "Pending" ? "Arrival recorded · Site pin pending manager review"
        : execution.site_pin_review?.status === "Approved" ? "Site pin approved for future visits"
        : execution.site_pin_review?.status === "Dismissed" ? "Site pin suggestion dismissed · Arrival flagged for review"
        : "Arrival recorded · Location flagged for review"}</p>}
      {execution.check_in?.arrival_timing && <p className="notice" role="status">
        {execution.check_in.arrival_timing} recorded. You can continue the visit.
      </p>}
      {visit.status === "In progress" && !execution.started_at && !execution.check_out && (
        <ActionButton icon={Play} disabled={busy} onClick={() => void run(async () => {
          await change("start-work", {});
        }, "Work start recorded.")}>Record work start</ActionButton>
      )}
      {execution.started_at && <p>Work started</p>}
      {execution.check_out && <p>{execution.check_out.result === "Verified" ? "Departure verified" : execution.check_out.result === "Captured offline" ? "Departure captured offline · server validation pending" : "Departure recorded · Location flagged for review"}</p>}
      {locationAction === "check-in" && locationControls}
      {visit.status === "Scheduled" && planned.length > 0 && <p><strong>Plan to collect</strong> · {planned.join(" · ")}</p>}
      {visit.reschedule_request?.status === "Suggested" && <section className="visit-reschedule-request">
        <h3>Your manager suggested a new time</h3>
        <p>{new Date(visit.reschedule_request.proposed_scheduled_at).toLocaleString()} · {visit.reschedule_request.reason}</p>
        <div className="detail-actions"><ActionButton icon={CalendarClock} className="primary" disabled={busy} onClick={() => respondToSuggestion("accept")}>Accept suggested time</ActionButton><ActionButton icon={Undo2} className="secondary" disabled={busy} onClick={() => respondToSuggestion("reject")}>Reject suggestion</ActionButton></div>
      </section>}
      {visit.reschedule_request?.status === "Pending" && <p className="notice">Your reschedule request is waiting for manager review.</p>}
      {visit.status === "Scheduled" && !visit.reschedule_request && <section className="visit-reschedule-request">
        <h3>Need a different time?</h3>
        <p>Request a new appointment time. Your current assignment stays unchanged until a manager approves it.</p>
        <Form button="Request reschedule" buttonIcon={CalendarClock} submitDisabled={busy}
          onSave={async (values) => {
            await run(async () => {
              await api(`/assignments/${visit.id}/reschedule-requests`, "POST", {
                scheduled_at: new Date(values.scheduled_at).toISOString(), reason: values.reason,
              });
              setRescheduleAt("");
              setRescheduleReason("");
            }, "Reschedule request sent to your manager.");
          }}>
          <Field name="scheduled_at" label="Suggested date and time" type="datetime-local" value={rescheduleAt} required disabled={busy} onChange={(event) => setRescheduleAt(event.target.value)} />
          <Field name="reason" label="Reason" value={rescheduleReason} required maxLength={1200} disabled={busy} placeholder="e.g. Customer asked for a later visit." onChange={(event) => setRescheduleReason(event.target.value)} />
        </Form>
      </section>}
      {(editable || evidence.length > 0) && (
        <section className="visit-photo-section">
          <h3>Visit photos</h3>
          {fields.photos && <p className="field-error" role="alert">{fields.photos}</p>}
          {fields.attachments && <p className="field-error" role="alert">{fields.attachments}</p>}
          {editable && <p>{visit.requires_photo ? "Take at least one photo that shows the work or what prevented it." : "Add photos if they help show the work."} Up to eight photos, 5 MB each.</p>}
          <VisitPhotos photos={evidence} path={photoPath} remove={canRemovePhotos && !busy && visit.status === "In progress" && !visit.review ? (id) => {
            void run(async () => { await api(`${photoPath}/${id}`, "DELETE"); }, "Photo removed.");
          } : undefined} />
          {editable && (photos.length < 8 || documents.length < 8) && (
            <div className="form-grid">
              <Field label="Take a photo" type="file" capture="environment" accept="image/jpeg,image/png,image/webp" disabled={busy}
                onChange={(event) => { addPhoto(event.currentTarget.files?.[0], "camera"); event.currentTarget.value = ""; }} />
              <Field label="Choose a photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
                onChange={(event) => { addPhoto(event.currentTarget.files?.[0], "gallery"); event.currentTarget.value = ""; }} />
              <Field label="Add a document" type="file" accept="application/pdf,text/plain,.doc,.docx" disabled={busy}
                onChange={(event) => { addAttachment(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
            </div>
          )}
        </section>
      )}
      {editable ? (
        <Form grid={false} button="Submit visit" buttonIcon={Send} submitDisabled={busy || !execution.check_out}
          onSave={submit}>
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
          <Field label="Work notes" name="notes" error={fields.notes}>
            <textarea name="notes" placeholder="e.g. Replaced the air filter and confirmed the unit is running." required maxLength={4000} rows={3} value={notes} onChange={(event) => {
              setNotes(event.target.value);
              remember(event.target.value, completed);
            }} />
          </Field>
          {execution.check_out && (
            <>
              <Pick name="outcome" label="Visit outcome" options={[...outcomes]} first="Choose an outcome" required error={fields.outcome}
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
                <Pick label="Acknowledgement method" options={[["manual", "Name recorded"], ["otp", "Verified customer code"]]}
                  value={ackMethod} error={fields.acknowledgement_method} onChange={(event) => setAckMethod(event.target.value as "manual" | "otp")} />
                {ackMethod === "otp" && <section className="otp-acknowledgement">
                  <p>Generate a six-digit code, show or tell it to the customer, and ask them to confirm it back to you. The code expires after 10 minutes and locks after five failed attempts.</p>
                  {otpDelivery === "sms" ? <p role="status">Verification code sent to the customer’s phone{otpExpires && ` · expires ${new Date(otpExpires).toLocaleTimeString()}`}.</p>
                    : otpCode && <p role="status"><strong>Code to share: {otpCode}</strong>{otpExpires && ` · expires ${new Date(otpExpires).toLocaleTimeString()}`}</p>}
                  <div className="detail-actions">
                    <ActionButton icon={KeyRound} type="button" disabled={busy} onClick={requestOtp}>Generate customer code</ActionButton>
                  </div>
                  {visit.execution.otp?.status !== "Verified" && <div className="form-grid">
                    <Field label="Code confirmed by customer" value={otpInput} inputMode="numeric" maxLength={6} onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, ""))} error={fields.otp_code} />
                    <ActionButton icon={KeyRound} type="button" disabled={busy || otpInput.length !== 6} onClick={verifyOtp}>Verify code</ActionButton>
                  </div>}
                  {visit.execution.otp?.status === "Verified" && <p role="status">Customer code verified.</p>}
                </section>}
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
          </div>
          {local && <p role="status">Draft saved in this tab. Save work to sync it to FieldVisit.</p>}
        </Form>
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
