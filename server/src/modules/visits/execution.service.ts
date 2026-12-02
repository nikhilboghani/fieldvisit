import type { ChecklistItem, CustomerAcknowledgement, LocationReading, VisitExecution } from "@fieldvisit/contracts";
import { checklistVisible, outcomes, outsideExpectedRange, resolveChecklist } from "@fieldvisit/contracts/checklists";
import { transaction, type Database } from "../../db.js";
import { calendarDate, choose, fieldError, HttpError, int, str, validateField, type User } from "../../http.js";
import * as visits from "./visits.repository.js";
import { notifyVisit } from "./notifications.js";
import { checklistResponses } from "./visit-checklist.js";
import { requireSection } from "../workspace/access.js";
import { hasField, type SectionAction } from "@fieldvisit/contracts/permissions";

export function requireFieldAccess(user: User, action: SectionAction = "view") {
  if (user.role !== "technician" && !(user.role === "owner" && user.employee_id !== null))
    throw new HttpError(403, "Field employee access is required.");
  requireSection(user, "assignments", action);
}
export async function lockAssignedVisit(db: Database, user: User, id: number) {
    const [locked] = await db.$queryRaw<{ id: number }[]>`
      select v.id from fieldvisit.visits v
      join fieldvisit.employees e on e.org_id=v.org_id and e.id=v.employee_id
      join fieldvisit.users u on u.org_id=e.org_id and u.employee_id=e.id
      where v.org_id=${user.org_id} and v.id=${id} and u.id=${user.id}
        and u.role=${user.role} and u.disabled_at is null and e.status='Active'
      for update of v for share of e, u
    `;
    if (!locked) throw new HttpError(404, "Assigned visit not found.");
    return db.visit.findUniqueOrThrow({
      where: { id, org_id: user.org_id },
      include: { location: { select: { latitude: true, longitude: true, radius: true } } },
    });
}
export function executeVisit(user: User, id: number, body: Record<string, unknown>) {
  requireFieldAccess(user, "edit");
  const action = choose(body.action, ["check-in", "start-work", "save", "check-out", "submit"], "Action");
  const version = int(body.version, "Version");
  const requestId = action === "submit" && body.request_id != null ? str(body.request_id, "Request ID", 36) : undefined;
  if (requestId && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))
    throw new HttpError(400, "The submission request ID is invalid.");
  return transaction(async (db) => {
    const visit = await lockAssignedVisit(db, user, id);
    const execution = visit.execution as VisitExecution;
    if (requestId && execution.submissions?.some((submission) => submission.request_id === requestId)) return { id };
    if (visit.version !== version)
      throw new HttpError(409, "This visit changed. Refresh your assignments and try again.");
    if (action === "check-in") {
      if (visit.status !== "Scheduled") throw new HttpError(409, "This visit is no longer scheduled.");
      const suggestPin = body.suggest_site_pin === true && (visit.location.latitude === null || visit.location.longitude === null);
      const check_in = recordLocation(visit.location, suggestPin ? { ...body, reason: "Arrival pin suggested for manager review." } : body);
      if (suggestPin && (check_in.accuracy === undefined || check_in.accuracy > Math.min(visit.location.radius, 100)))
        throw new HttpError(422, "Your location is too imprecise to suggest a site pin. Try again near the entrance or explain what happened.");
      await visits.update(db, user, id, {
        status: "In progress",
        verification: suggestPin ? "Location pending review" : check_in.result === "Verified" ? "Verified" : "Location exception",
        execution: { ...execution, check_in, ...(suggestPin && { site_pin_review: { status: "Pending" } }) },
      });
      await visits.audit(db, user, id, "Checked in", locationSummary(check_in));
      if (check_in.reason) await notifyVisit(db, user.org_id, id, "managers", suggestPin
        ? "A technician suggested an arrival pin for this site." : "A technician recorded a check-in exception.");
      return { id };
    }

    const correction = visit.status === "Completed" && visit.review === "Correction requested";
    if ((visit.status !== "In progress" && !correction) || !execution.check_in)
      throw new HttpError(409, "Check in before recording work. Submitted visits are locked until a correction is requested.");
    if (action === "start-work") {
      if (execution.started_at || execution.check_out) throw new HttpError(409, "Work can start once between check-in and checkout.");
      await visits.update(db, user, id, { execution: { ...execution, started_at: new Date().toISOString() } });
      await visits.audit(db, user, id, "Work started");
      return { id };
    }
    if (action === "check-out") {
      if (execution.check_out) throw new HttpError(409, "Checkout has already been recorded.");
      const pendingPin = execution.site_pin_review?.status === "Pending";
      const awaitingPin = pendingPin && body.position != null && !body.reason &&
        (visit.location.latitude === null || visit.location.longitude === null);
      const check_out = recordLocation(visit.location, awaitingPin ? { ...body, reason: "The site pin is awaiting manager review." } : body);
      await visits.update(db, user, id, {
        ...(check_out.result !== "Verified" && !pendingPin && { verification: "Location exception" }),
        execution: { ...execution, check_out },
      });
      await visits.audit(db, user, id, "Checked out", locationSummary(check_out));
      if (check_out.reason && !awaitingPin) await notifyVisit(db, user.org_id, id, "managers", "A technician recorded a checkout exception.");
      return { id };
    }

    const items = resolveChecklist(visit.checklist_items as unknown as ChecklistItem[], visit.checklist);
    const { completed_items, answers } = checklistResponses(body, items, execution.answers);
    const notes = validateField("notes", () => str(body.notes, "Work notes", 4000, action === "submit"));
    const work = { ...execution, completed_items, answers, notes };
    if (action === "save") return visits.update(db, user, id, { execution: work });

    if (!execution.check_out) throw new HttpError(400, "Check out before submitting the visit.");
    const outcome = validateField("outcome", () => choose(body.outcome, outcomes, "Visit outcome"));
    if (outcome === "Successfully completed") {
      const missing = items.findIndex((item, index) => item.required && checklistVisible(items, answers, index) && (item.kind === "check"
        ? !completed_items.includes(index)
        : !Object.hasOwn(answers, String(index))));
      if (missing !== -1) throw fieldError(items[missing].kind === "check" ? "completed_items" : `answer_${missing}`,
        `Complete the required checklist item “${items[missing].label}” or select a different visit outcome.`);
    }
    const outcome_reason = validateField("outcome_reason", () => str(body.outcome_reason, "Outcome reason", 1200, outcome !== "Successfully completed"));
    const requested = outcome === "Follow-up required" || Boolean(body.followup_action || body.followup_due);
    const followup_request = requested ? {
      action: validateField("followup_action", () => str(body.followup_action, "Follow-up action", 1200)),
      due: validateField("followup_due", () => calendarDate(body.followup_due, "Follow-up due date")),
    } : undefined;
    const customer = validateField("customer_name", () => str(body.customer_name, "Customer name", 150, false));
    const reason = validateField("acknowledgement_reason", () => str(body.acknowledgement_reason, "Acknowledgement exception reason", 900, false));
    if (Boolean(customer) === Boolean(reason))
      throw new HttpError(400, "Enter the customer’s name after they confirm the visit, or give a reason confirmation was unavailable.");
    const attachments = await db.visitPhoto.findMany({
      where: { org_id: user.org_id, visit_id: id }, select: { id: true, source: true }, orderBy: { id: "asc" },
    });
    const signature = body.signature_id == null ? undefined : validateField("signature_id", () => int(body.signature_id, "Signature"));
    if (customer && visit.requires_signature && !signature)
      throw fieldError("signature_id", "Capture the customer’s signature or explain why acknowledgement was unavailable.");
    if (signature) {
      const reusesAnotherName = execution.submissions?.some(({ acknowledgement }) =>
        "name" in acknowledgement && acknowledgement.signature_id === signature && acknowledgement.name !== customer,
      );
      if (!customer || reusesAnotherName || !attachments.some((entry) => entry.id === signature && entry.source === "signature"))
        throw fieldError("signature_id", "Capture a signature for the named customer on this visit.");
    }
    const acknowledgement: CustomerAcknowledgement = customer ? { name: customer, ...(signature && { signature_id: signature }) } : { reason };
    const photos = attachments.filter((entry) => entry.source !== "signature");
    if (visit.requires_photo && photos.length === 0)
      throw fieldError("photos", "Add at least one visit photo before submitting.");
    const submitted_at = new Date().toISOString();
    await visits.update(db, user, id, {
      status: "Completed",
      outcome,
      checklist_exception: items.some((item, index) => outsideExpectedRange(item, answers[index])),
      review: "Pending review",
      execution: {
        ...work,
        outcome_reason,
        followup_request: followup_request ?? null,
        acknowledgement,
        submitted_at,
        submissions: [...(execution.submissions ?? []), {
          completed_items, answers, notes, outcome, acknowledgement, submitted_at,
          ...(outcome_reason && { outcome_reason }),
          ...(followup_request && { followup_request }),
          photo_ids: photos.map((photo) => photo.id),
          ...(requestId && { request_id: requestId }),
        }],
      },
    });
    await visits.audit(db, user, id, correction ? "Correction submitted" : "Visit submitted", outcome);
    await notifyVisit(db, user.org_id, id, "managers", correction ? "A corrected visit is ready for review." : "A visit is ready for review.");
    return { id };
  }, user.org_id);
}

export function reviewSitePin(user: User, id: number, body: Record<string, unknown>) {
  requireSection(user, "visits", "review");
  if (!hasField(user, "visitGps") || !hasField(user, "siteGeofence", "edit"))
    throw new HttpError(403, "Reviewing a site pin requires access to visit GPS and permission to edit site geofences.");
  const action = choose(body.action, ["approve", "dismiss"], "Pin decision");
  const version = int(body.version, "Version");
  return transaction(async (db) => {
    const visit = await visits.find(db, user, id, true);
    const execution = visit.execution as VisitExecution;
    if (visit.version !== version || execution.site_pin_review?.status !== "Pending")
      throw new HttpError(409, "This visit or suggestion changed. Refresh the visit and try again.");
    const point = execution.check_in;
    if (action === "approve") {
      if (point?.latitude === undefined || point.longitude === undefined)
        throw new HttpError(409, "This visit has no arrival pin to approve.");
      const updated = await db.location.updateMany({
        where: {
          id: visit.location_id, org_id: user.org_id, status: "Active",
          ...(user.branch_id !== null && { customer: { branch_id: user.branch_id } }),
          OR: [{ latitude: null }, { longitude: null }],
        },
        data: { latitude: point.latitude, longitude: point.longitude },
      });
      if (!updated.count)
        throw new HttpError(409, "The site already has a saved pin or is inactive. You can dismiss this suggestion.");
    }
    const approved = action === "approve";
    await visits.update(db, user, id, {
      verification: "Location exception",
      execution: { ...execution, site_pin_review: { status: approved ? "Approved" : "Dismissed", reviewed_at: new Date().toISOString() } },
    });
    await visits.audit(db, user, id, approved ? "Site pin approved" : "Site pin suggestion dismissed");
    await notifyVisit(db, user.org_id, id, "employee", approved ? "Your suggested site pin was saved." : "Your site pin suggestion was dismissed.");
    return { id };
  }, user.org_id);
}

function recordLocation(
  site: { latitude: number | null; longitude: number | null; radius: number },
  body: Record<string, unknown>,
): LocationReading {
  const now = Date.now();
  const recorded_at = new Date(now).toISOString();
  const reading: LocationReading = { recorded_at, radius: site.radius, result: "Location unavailable" };
  if (body.position != null) {
    const point = body.position as Record<string, unknown>;
    const latitude = coordinate(point.latitude, -90, 90);
    const longitude = coordinate(point.longitude, -180, 180);
    const accuracy = coordinate(point.accuracy, 0, Number.MAX_SAFE_INTEGER);
    const captured = coordinate(point.captured_at, now - 120_000, now + 30_000);
    Object.assign(reading, { latitude, longitude, accuracy, captured_at: new Date(captured).toISOString() });
    if (site.latitude === null || site.longitude === null) {
      reading.result = "Site coordinates missing";
    } else {
      const distance = metresBetween(latitude, longitude, site.latitude, site.longitude);
      reading.distance = Math.round(distance);
      reading.result = accuracy > Math.min(site.radius, 100) ? "Inaccurate GPS"
        : distance > site.radius ? "Outside geofence" : "Verified";
    }
  }
  if (reading.result !== "Verified") {
    const reason = str(body.reason, "Exception reason", 900, false);
    if (!reason) throw new HttpError(422, `${reading.result}. Try location again or record an exception for review.`);
    reading.reason = reason;
  }
  return reading;
}

function coordinate(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
    throw new HttpError(400, "The GPS reading is invalid or expired. Capture your current location again.");
  return value;
}

function metresBetween(lat: number, lon: number, siteLat: number, siteLon: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const a = Math.sin(radians(siteLat - lat) / 2) ** 2 +
    Math.cos(radians(lat)) * Math.cos(radians(siteLat)) * Math.sin(radians(siteLon - lon) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, a)));
}

function locationSummary(point: LocationReading) {
  return point.reason ? `${point.result}. ${point.reason}` : point.result;
}
