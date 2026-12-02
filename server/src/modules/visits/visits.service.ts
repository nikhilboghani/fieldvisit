import { transaction, type Database } from "../../db.js";
import type { ChecklistItem, VisitDetails, VisitExecution } from "@fieldvisit/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import {
  choose,
  fieldError,
  HttpError,
  int,
  isoDate,
  str,
  validateField,
  type User,
} from "../../http.js";
import * as directory from "../directory/directory.repository.js";
import * as visits from "./visits.repository.js";
import type { VisitQuery } from "./visit-list.js";
import { notifyVisit } from "./notifications.js";
import { requireSection, visibleVisitDetails } from "../workspace/access.js";
import { requireFieldAccess } from "./execution.service.js";

export function assignments(user: User, query?: VisitQuery) {
  requireFieldAccess(user);
  return transaction((db) => visits.assignedToAccount(db, user, query), user.org_id);
}
export function list(user: User, query: VisitQuery) {
  requireSection(user, "visits");
  return transaction((db) => visits.listPage(db, user, query), user.org_id);
}
export function report(user: User) {
  requireSection(user, "reports");
  return transaction((db) => visits.report(db, user), user.org_id);
}
export function detail(user: User, id: number) {
  requireSection(user, "visits");
  return transaction(async (db) => visibleVisitDetails(user, await loadVisitDetails(db, user, id)), user.org_id);
}
export async function loadVisitDetails(db: Database, user: User, id: number): Promise<VisitDetails> {
  const visit = await visits.find(db, user, id);
  return {
    activity: (await visits.history(db, user, id)).map((event) => ({ ...event, at: event.at.toISOString() })),
    execution: visit.execution as VisitExecution,
    checklist: visit.checklist,
    checklist_items: visit.checklist_items as unknown as ChecklistItem[],
    instructions: visit.instructions,
    photos: (await db.visitPhoto.findMany({
      where: { org_id: user.org_id, visit_id: id }, select: visits.photoMetadata, orderBy: { id: "asc" },
    })).map(visits.toPhoto),
  };
}
async function validateAvailability(
  db: Database,
  user: User,
  employee: number,
  at: string,
  duration: number,
  exclude: number,
  override: unknown,
) {
  const conflict = Boolean(
    await visits.overlap(db, user, employee, at, duration, exclude),
  );
  if (conflict && override !== true)
    throw new HttpError(
      409,
      "This employee has an overlapping visit. Confirm the conflict override or choose a different time.",
    );
  return conflict ? " Schedule conflict override confirmed." : "";
}
export function schedule(user: User, body: Record<string, unknown>) {
  requireSection(user, "visits", "add");
  for (const section of ["customers", "employees", "workflows"] as const) requireSection(user, section);
  return transaction(async (db) => {
    const sourceId = body.return_from == null ? undefined : validateField("return_from", () => int(body.return_from, "Original visit"));
    const source = sourceId === undefined ? undefined : await visits.find(db, user, sourceId, true);
    if (source && source.status !== "Completed" && !(source.status === "Cancelled" && source.previous_visit_id))
      throw new HttpError(409, "Start from a completed visit or rebook a cancelled linked visit.");
    if (source && await visits.findReplacement(db, user, source.id))
      throw new HttpError(409, "A return visit is already linked to this visit. Open it from the original visit.");
    const locationId = validateField("location_id", () => int(body.location_id, "Location"));
    if (source && source.location_id !== locationId)
      throw fieldError("location_id", "Choose the original site for a linked return visit.");
    const location = await directory.find(
      db,
      "locations",
      locationId,
      user,
      true,
    );
    const customer = await directory.find(
      db,
      "customers",
      location.customer_id,
      user,
      true,
    );
    if (body.customer_id !== undefined && validateField("customer_id", () => int(body.customer_id, "Customer")) !== customer.id)
      throw fieldError("customer_id", "Select the customer that owns this location.");
    if (location.status !== "Active") throw fieldError("location_id", "Select an active customer location.");
    const employee = await directory.find(
      db,
      "employees",
      validateField("employee_id", () => int(body.employee_id, "Employee")),
      user,
      true,
    );
    const workflow = await directory.find(
      db,
      "workflows",
      validateField("workflow_id", () => int(body.workflow_id, "Visit type")),
      user,
    );
    if (employee.status !== "Active") throw fieldError("employee_id", "Select an active employee.");
    if (customer.status !== "Active") throw fieldError("customer_id", "Select an active customer.");
    if (employee.branch_id !== customer.branch_id)
      throw fieldError(
        "employee_id",
        "The employee and customer must be in the same branch.",
      );
    const first = validateField("scheduled_at", () => isoDate(body.scheduled_at));
    if (source && Date.parse(first) <= source.scheduled_at.getTime())
      throw fieldError("scheduled_at", "Choose a date and time after the original visit.");
    const duration = validateField("duration", () => int(
      body.duration ?? workflow.duration,
      "Duration",
      5,
      1440,
    ));
    const priority = validateField("priority", () => choose(
      body.priority ?? workflow.default_priority,
      ["Low", "Normal", "High", "Urgent"],
      "Priority",
    ));
    const instructions = validateField("instructions", () => str(body.instructions ?? workflow.default_instructions, "Instructions", 4000, false));
    const workOrderReference = validateField("work_order_reference", () => str(body.work_order_reference, "Work order reference", 80, false));
    const count = validateField("occurrences", () => int(body.occurrences ?? 1, "Occurrences", 1, 26));
    if (source && count !== 1) throw fieldError("occurrences", "Schedule one return visit at a time.");
    const interval =
      count > 1 ? validateField("interval_days", () => int(body.interval_days, "Repeat interval", 1, 180)) : 0;
    const ids: number[] = [];
    for (let index = 0; index < count; index++) {
      const at =
        index === 0
          ? first
          : await visits.recurringTime(
              db,
              first,
              user.timezone,
              index * interval,
            );
      const overlap = await validateAvailability(
        db,
        user,
        employee.id,
        at,
        duration,
        0,
        body.override,
      );
      const visit = await visits.insert(db, user, {
        branch: customer.branch_id,
        location: location.id,
        employee: employee.id,
        workflow: workflow.id,
        checklist: workflow.checklist,
        checklistItems: workflow.checklist_items.map((item) => ({ ...item })),
        requiresPhoto: workflow.requires_photo,
        requiresSignature: workflow.requires_signature,
        at,
        duration,
        priority,
        instructions,
        workOrderReference,
        previousVisit: source?.id,
      });
      await visits.audit(db, user, visit.id, "Visit scheduled", source ? `Return visit for #${source.id}.${overlap}` : overlap.trim());
      if (source) await visits.audit(db, user, source.id, "Return visit scheduled", `Visit #${visit.id}.`);
      await notifyVisit(db, user.org_id, visit.id, "employee", "A visit was assigned to you.");
      ids.push(visit.id);
    }
    return { ids };
  }, user.org_id);
}
export function change(user: User, id: number, body: Record<string, unknown>) {
  requireSection(user, "visits");
  const action = choose(
    body.action,
    ["reschedule", "reassign", "cancel", "mark-missed", "review", "edit-reference"],
    "Action",
  );
  requireSection(user, "visits", action === "cancel" || action === "review" ? action : "edit");
  return transaction(async (db) => {
    const old = await visits.find(db, user, id, true);
    if (old.version !== int(body.version, "Version"))
      throw new HttpError(409, "This visit changed. Reload and try again.");
    if (action === "reassign") requireSection(user, "employees");
    if (action === "edit-reference") {
      if (old.status !== "Scheduled") throw new HttpError(409, "Only scheduled visits can change their work order reference.");
      const next = validateField("work_order_reference", () => str(body.work_order_reference, "Work order reference", 80, false));
      if (next !== old.work_order_reference) {
        await visits.update(db, user, id, { work_order_reference: next });
        await visits.audit(db, user, id, "Work order reference updated", `${old.work_order_reference || "None"} → ${next || "None"}`);
      }
      return { id };
    }
    const reason = validateField("reason", () => str(
      body.reason,
      "Reason",
      900,
      action !== "review" || body.review !== "Approved",
    ));
    if (action === "review") {
      if (
        old.status !== "Completed" ||
        !["Pending review", "Investigating"].includes(old.review)
      )
        throw new HttpError(
          409,
          "This visit is not awaiting a review decision.",
        );
      const review = choose(
        body.review,
        ["Approved", "Rejected", "Correction requested", "Investigating"],
        "Review decision",
      );
      await visits.update(db, user, id, {
        review,
        execution: { ...(old.execution as VisitExecution), review_note: reason },
      });
      await visits.audit(db, user, id, review, reason);
      await notifyVisit(db, user.org_id, id, "employee", `Visit review: ${review}.`);
      return { id };
    }
    if (old.status !== "Scheduled" && old.status !== "Missed")
      throw new HttpError(
        409,
        "Only scheduled or missed visits can be changed here.",
      );
    if (action === "mark-missed") {
      if (old.status !== "Scheduled" || old.scheduled_at.getTime() + old.duration * 60_000 > Date.now())
        throw new HttpError(409, "A scheduled visit can be marked missed after its scheduled window ends.");
      await visits.update(db, user, id, { status: "Missed" });
      await visits.audit(db, user, id, "Visit marked missed", reason);
    } else if (action === "cancel") {
      if (old.status === "Missed")
        throw new HttpError(
          409,
          "Reschedule a missed visit to preserve its missed classification.",
        );
      await visits.update(db, user, id, { status: "Cancelled" });
      await visits.audit(db, user, id, "Visit cancelled", reason);
      await notifyVisit(db, user.org_id, id, "employee", "Your scheduled visit was cancelled.");
    } else if (action === "reschedule") {
      if (old.status === "Missed") requireSection(user, "visits", "add");
      const at = validateField("scheduled_at", () => isoDate(body.scheduled_at));
      const previous = new Date(old.scheduled_at).toISOString();
      if (previous === at)
        throw new HttpError(400, "Choose a different scheduled time.");
      const site = await directory.find(db, "locations", old.location_id, user, true);
      if (site.status !== "Active") throw fieldError("scheduled_at", "Reactivate the site before rescheduling this visit.");
      const employee = await directory.find(
        db,
        "employees",
        old.employee_id,
        user,
        true,
      );
      if (employee.status !== "Active")
        throw new HttpError(
          400,
          "Reassign this visit to an active employee first.",
        );
      const overlap = await validateAvailability(
        db,
        user,
        employee.id,
        at,
        old.duration,
        id,
        body.override,
      );
      if (old.status === "Missed") {
        if (await visits.findReplacement(db, user, id)) {
          throw new HttpError(
            409,
            "A replacement visit already exists. Reschedule the replacement instead.",
          );
        }
        const replacement = await visits.insert(db, user, {
          branch: old.branch_id,
          location: old.location_id,
          employee: employee.id,
          workflow: old.workflow_id,
          checklist: old.checklist,
          checklistItems: old.checklist_items as Prisma.InputJsonValue,
          requiresPhoto: old.requires_photo,
          requiresSignature: old.requires_signature,
          at,
          duration: old.duration,
          priority: old.priority,
          instructions: old.instructions,
          workOrderReference: old.work_order_reference,
          previousVisit: id,
        });
        await visits.audit(
          db,
          user,
          id,
          "Replacement visit scheduled",
          "Visit #" + replacement.id + ". " + reason,
        );
        await visits.audit(
          db,
          user,
          replacement.id,
          "Visit scheduled",
          "Replaces missed visit #" + id + ". " + reason + overlap,
        );
        await notifyVisit(db, user.org_id, replacement.id, "employee", "A replacement visit was assigned to you.");
        return { id: replacement.id };
      }
      await visits.update(db, user, id, { scheduled_at: at });
      await visits.audit(
        db,
        user,
        id,
        "Visit rescheduled",
        previous + " to " + at + ". " + reason + overlap,
      );
      await notifyVisit(db, user.org_id, id, "employee", "Your visit was rescheduled.");
    } else {
      const employee = await directory.find(
        db,
        "employees",
        int(body.employee_id, "Employee"),
        user,
        true,
      );
      if (employee.id === old.employee_id)
        throw new HttpError(400, "Choose a different employee.");
      if (employee.status !== "Active" || employee.branch_id !== old.branch_id)
        throw new HttpError(400, "Select an active employee in this branch.");
      const prior = await directory.find(
        db,
        "employees",
        old.employee_id,
        user,
      );
      const overlap = await validateAvailability(
        db,
        user,
        employee.id,
        new Date(old.scheduled_at).toISOString(),
        old.duration,
        id,
        body.override,
      );
      await visits.update(db, user, id, { employee_id: employee.id });
      await visits.audit(
        db,
        user,
        id,
        "Visit reassigned",
        prior.name + " to " + employee.name + ". " + reason + overlap,
      );
      await notifyVisit(db, user.org_id, id, "employee", "A visit was reassigned to you.");
      await notifyVisit(db, user.org_id, id, "employee", "One of your visits was reassigned.", old.employee_id);
    }
    return { id };
  }, user.org_id);
}
