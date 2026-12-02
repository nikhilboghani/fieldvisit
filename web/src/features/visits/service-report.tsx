import { useRef, useState } from "react";
import { Printer } from "lucide-react";
import type { SessionUser, Visit, VisitDetails } from "@fieldvisit/contracts";
import { resolveChecklist } from "@fieldvisit/contracts/checklists";
import { ActionButton } from "../../components/layout";
import { formatTime } from "../../lib";
import { ChecklistResults } from "./checklist-responses";

export function ServiceReport({ visit, detail, user }: { visit: Visit; detail: VisitDetails; user: SessionUser }) {
  const report = useRef<HTMLElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const { execution } = detail;
  const submission = execution.submissions?.at(-1);
  const acknowledgement = submission?.acknowledgement ?? execution.acknowledgement;
  const signatureId = acknowledgement && "name" in acknowledgement ? acknowledgement.signature_id : undefined;
  const imagePath = (id: number) => `/api/visits/${visit.id}/photos/${id}`;
  const evidence = detail.photos.filter((photo) => photo.source !== "signature" &&
    (submission ? submission.photo_ids?.includes(photo.id) : true));
  const signature = detail.photos.find((photo) => photo.id === signatureId && photo.source === "signature");
  const checklist = resolveChecklist(detail.checklist_items, detail.checklist);
  const date = submission?.submitted_at ?? execution.submitted_at ?? visit.scheduled_at;
  const timeOptions = { dateStyle: "medium", timeStyle: "short" } as const;
  const notes = submission?.notes ?? execution.notes;
  const reason = submission?.outcome_reason ?? execution.outcome_reason;

  async function print() {
    if (!report.current) return;
    setPreparing(true);
    setError("");
    try {
      await Promise.all(Array.from(report.current.querySelectorAll("img"), (image) => image.decode()));
      window.print();
    } catch {
      setError("Some evidence could not be loaded. Reopen the report and try again.");
    } finally {
      setPreparing(false);
    }
  }

  return <div className="service-report-panel">
    <div className="service-report-actions">
      <ActionButton icon={Printer} className="primary" disabled={preparing} onClick={() => void print()}>Print or save PDF</ActionButton>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <article className="service-report" ref={report} aria-label="Approved service report">
      <header>
        <p>{user.organization}</p>
        <h2>Service report</h2>
        <p>Visit #{visit.id}{visit.work_order_reference && ` · Work order ${visit.work_order_reference}`}</p>
      </header>
      <dl className="service-report-facts">
        <div><dt>Customer</dt><dd>{visit.customer}</dd></div>
        <div><dt>Site</dt><dd>{visit.location} · {visit.address}</dd></div>
        <div><dt>Service</dt><dd>{visit.workflow}</dd></div>
        <div><dt>Technician</dt><dd>{visit.employee}</dd></div>
        <div><dt>Work submitted</dt><dd>{formatTime(date, user, timeOptions)}</dd></div>
        <div><dt>Outcome</dt><dd>{submission?.outcome || visit.outcome || "Recorded"}</dd></div>
        {execution.check_in && <div><dt>Arrival {execution.check_in.result === "Verified" ? "verified" : "recorded"}</dt>
          <dd>{formatTime(execution.check_in.recorded_at, user, timeOptions)}</dd></div>}
        {execution.check_out && <div><dt>Departure {execution.check_out.result === "Verified" ? "verified" : "recorded"}</dt>
          <dd>{formatTime(execution.check_out.recorded_at, user, timeOptions)}</dd></div>}
      </dl>
      {notes && <section><h3>Work performed</h3><p>{notes}</p></section>}
      {reason && <section><h3>Outcome details</h3><p>{reason}</p></section>}
      {checklist.length > 0 && <section><h3>Service checklist</h3>
        <ChecklistResults items={checklist} completed={submission?.completed_items ?? execution.completed_items}
          answers={submission?.answers ?? execution.answers} />
      </section>}
      {evidence.length > 0 && <section><h3>Work photos</h3>
        <div className="service-report-photos">
          {evidence.map((photo, index) => <img key={photo.id} src={imagePath(photo.id)} alt={`Work evidence ${index + 1}`} />)}
        </div>
      </section>}
      {acknowledgement && <section><h3>Customer acknowledgement</h3>
        <p>{"name" in acknowledgement ? `Confirmed by ${acknowledgement.name}` : `Confirmation unavailable. ${acknowledgement.reason}`}</p>
        {signature && <img className="service-report-signature" src={imagePath(signature.id)} alt="Customer signature" />}
      </section>}
    </article>
  </div>;
}
