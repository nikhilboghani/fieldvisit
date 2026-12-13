import type { LocationReading, VisitDetails } from "@fieldvisit/contracts";
import { resolveChecklist } from "@fieldvisit/contracts/checklists";
import { ChecklistResults } from "./checklist-responses";
import { VisitPhotos } from "./visit-photos";

export function RecordDetails({ detail, timezone, photoPath, showActivity = true }: {
  detail: VisitDetails;
  timezone: string;
  photoPath: string;
  showActivity?: boolean;
}) {
  const { execution } = detail;
  const checklist = resolveChecklist(detail.checklist_items, detail.checklist);
  const photos = detail.photos.filter((item) => item.source !== "signature");
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
  return (
    <>
      {detail.instructions && <div><h3>Instructions</h3><p>{detail.instructions}</p></div>}
      {checklist.length > 0 && (
        <div><h3>Checklist</h3><ChecklistResults items={checklist} completed={execution.completed_items}
          answers={execution.answers} showStatus={Boolean(execution.check_in)} /></div>
      )}
      {execution.check_in && <Reading label="Check-in" point={execution.check_in} date={date} />}
      {execution.started_at && <p>Work started {date.format(new Date(execution.started_at))}</p>}
      {execution.check_out && <Reading label="Checkout" point={execution.check_out} date={date} />}
      {execution.notes && <div><h3>Work notes</h3><p>{execution.notes}</p></div>}
      {execution.outcome_reason && <div><h3>Outcome reason</h3><p>{execution.outcome_reason}</p></div>}
      {execution.followup_request && <div><h3>Technician’s follow-up request</h3>
        <p>{execution.followup_request.action}</p><p>Suggested due date {execution.followup_request.due}</p></div>}
      {photos.length > 0 && <div><h3>Visit photos</h3><VisitPhotos photos={photos} path={photoPath} /></div>}
      {execution.acknowledgement && (
        <div><h3>Customer acknowledgement</h3><p>{"name" in execution.acknowledgement
          ? `Confirmed by ${execution.acknowledgement.name}`
          : `Confirmation unavailable. ${execution.acknowledgement.reason}`}</p>
          {"name" in execution.acknowledgement && execution.acknowledgement.signature_id && (
            <a href={`/api${photoPath}/${execution.acknowledgement.signature_id}`} target="_blank" rel="noopener noreferrer">View customer signature</a>
          )}
        </div>
      )}
      {execution.submitted_at && <p>Submitted {date.format(new Date(execution.submitted_at))}</p>}
      {(execution.submissions?.length ?? 0) > 1 && (
        <details>
          <summary>Earlier submissions</summary>
          {execution.submissions?.slice(0, -1).reverse().map((submission, index) => (
            <div key={index} className="history-row">
              <strong>{submission.outcome}</strong>
              <span>{date.format(new Date(submission.submitted_at))}</span>
              <ChecklistResults items={checklist} completed={submission.completed_items} answers={submission.answers} />
              <p>{submission.notes}</p>
              {submission.outcome_reason && <p>{submission.outcome_reason}</p>}
              {submission.followup_request && <p>Follow-up by {submission.followup_request.due}. {submission.followup_request.action}</p>}
              <p>{"name" in submission.acknowledgement
                ? `Confirmed by ${submission.acknowledgement.name}`
                : `Confirmation unavailable. ${submission.acknowledgement.reason}`}</p>
              {"name" in submission.acknowledgement && submission.acknowledgement.signature_id && (
                <a href={`/api${photoPath}/${submission.acknowledgement.signature_id}`} target="_blank" rel="noopener noreferrer">View earlier signature</a>
              )}
            </div>
          ))}
        </details>
      )}
      {showActivity && <div>
        <h3>Activity history</h3>
        {detail.activity.length === 0 && <p>No activity recorded.</p>}
        {detail.activity.map((event) => (
          <div key={event.id} className="history-row">
            <strong>{event.action}</strong>
            <span>{event.actor} · {date.format(new Date(event.at))}</span>
            {event.details && <p>{event.details}</p>}
          </div>
        ))}
      </div>}
    </>
  );
}

function Reading({ label, point, date }: { label: string; point: LocationReading; date: Intl.DateTimeFormat }) {
  return (
    <div>
      <h3>{label}</h3>
      <p>{point.result} · {date.format(new Date(point.recorded_at))}</p>
      {point.distance !== undefined && <p>{point.distance} m from the site · {point.radius} m geofence</p>}
      {point.latitude !== undefined && <p>GPS {point.latitude.toFixed(5)}, {point.longitude?.toFixed(5)} · accuracy {point.accuracy} m</p>}
      {point.reason && <p>{point.reason}</p>}
      {point.arrival_timing && <p>{point.arrival_timing}</p>}
    </div>
  );
}
