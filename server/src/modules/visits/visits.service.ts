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
import { cancelVisitReminders, notifyVisit, queueVisitReminders } from "./notifications.js";
import { requireSection, visibleVisitDetails } from "../workspace/access.js";
import { requireFieldAccess } from "./execution.service.js";
import { operatingWindowWarning, siteOperatingWindowWarning, workspaceOperatingWindow } from "./operating-window.js";
import { assertWorkspaceOperational } from "../workspace/subscription.service.js";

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
    await assertWorkspaceOperational(db, user.org_id);
    const sourceId = body.return_from == null ? undefined : validateField("return_from", () => int(body.return_from, "Original visit"));
    const source = sourceId === undefined ? undefined : await visits.find(db, user, sourceId, true);
    if (source && source.status !== "Completed" && !(source.status === "Cancelled" && source.previous_visit_id))
      throw new HttpError(409, "Start from a completed visit or rebook a cancelled linked visit.");
    if (source && await visits.findReplacement(db, user, source.id))
      throw new HttpError(409, "A return visit is already linked to this visit. Open it from the original visit.");
    const followupId = body.followup_id == null ? undefined : int(body.followup_id, "Follow-up");
    if (followupId !== undefined) {
      requireSection(user, "followups", "edit");
      if (!source) throw new HttpError(400, "Choose the original visit for this follow-up.");
    }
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
    if (!(employee.authorized_branch_ids ?? [employee.branch_id]).includes(customer.branch_id))
      throw fieldError(
        "employee_id",
        "The employee and customer must be in the same branch.",
      );
    const additionalIds = body.additional_employee_ids === undefined ? [] : validateField("additional_employee_ids", () => {
      if (!Array.isArray(body.additional_employee_ids) || body.additional_employee_ids.length > 5)
        throw new HttpError(400, "Choose up to five additional employees.");
      const values = body.additional_employee_ids.map((value) => int(value, "Additional employee"));
      if (new Set(values).size !== values.length || values.includes(employee.id))
        throw new HttpError(400, "Each additional employee must be unique and different from the primary employee.");
      return values;
    });
    const additionalEmployees = [];
    for (const additionalId of additionalIds) {
      const additional = await directory.find(db, "employees", additionalId, user, true);
      if (additional.status !== "Active" || !(additional.authorized_branch_ids ?? [additional.branch_id]).includes(customer.branch_id))
        throw fieldError("additional_employee_ids", "Every additional employee must be active and authorized for this branch.");
      additionalEmployees.push(additional);
    }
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
    const warnings: string[] = [];
    const operatingWindow = await workspaceOperatingWindow(db, user.org_id);
    for (let index = 0; index < count; index++) {
      const at =
        index === 0
          ? first
          : await visits.recurringTime(
              db,
              first,
              operatingWindow?.timezone ?? user.timezone,
              index * interval,
            );
      const operatingWarning = operatingWindowWarning(operatingWindow, at, duration);
      if (operatingWarning) warnings.push(operatingWarning);
      const siteWarning = siteOperatingWindowWarning(location.operating_hours, at, duration, operatingWindow?.timezone ?? user.timezone);
      if (siteWarning) warnings.push(siteWarning);
      const overlap = await validateAvailability(
        db,
        user,
        employee.id,
        at,
        duration,
        0,
        body.override,
      );
      const additionalOverlaps = [];
      for (const additional of additionalEmployees)
        additionalOverlaps.push(await validateAvailability(db, user, additional.id, at, duration, 0, body.override));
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
        additionalEmployees: additionalEmployees.map((additional) => additional.id),
      });
      if (followupId !== undefined && source) {
        const linked = await db.followup.updateMany({
          where: { id: followupId, org_id: user.org_id, visit_id: source.id, return_visit_id: null, status: { in: ["Open", "In progress"] } },
          data: { return_visit_id: visit.id },
        });
        if (!linked.count) throw new HttpError(409, "This follow-up is no longer available for a return visit.");
        await visits.audit(db, user, source.id, "Follow-up assigned", `Follow-up #${followupId} assigned to ${employee.name} on visit #${visit.id}.`);
      } else if (source && (source.status === "Cancelled" || source.review === "Rejected" ||
        (source.review === "Approved" && source.outcome !== "Successfully completed"))) {
        await carryReturnFollowup(db, user, source.id, visit.id);
      }
      await queueVisitReminders(db, user.org_id, visit.id);
      await visits.audit(db, user, visit.id, "Visit scheduled", [source ? `Return visit for #${source.id}.` : "", overlap.trim(), ...additionalOverlaps.map((value) => value.trim()), additionalEmployees.length ? `${additionalEmployees.length} additional employee(s) assigned.` : "", operatingWarning ?? "", siteWarning ?? ""].filter(Boolean).join(" "));
      if (source) await visits.audit(db, user, source.id, "Return visit scheduled", `Visit #${visit.id}.`);
      await notifyVisit(db, user.org_id, visit.id, "employee", "A visit was assigned to you.", undefined, "assignment");
      ids.push(visit.id);
    }
    return { ids, warnings: [...new Set(warnings)] };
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
      if (review === "Approved" && old.outcome === "Successfully completed") {
        const linked = await db.followup.findUnique({
          where: { org_id_return_visit_id: { org_id: user.org_id, return_visit_id: id } },
          select: { id: true, visit_id: true },
        });
        if (linked) {
          const closed = await db.followup.updateMany({
            where: { org_id: user.org_id, id: linked.id, status: { in: ["Open", "In progress"] } },
            data: { status: "Completed" },
          });
          if (closed.count) await visits.audit(db, user, linked.visit_id, "Follow-up completed",
            `Follow-up #${linked.id} completed after approval of return visit #${id}.`);
        }
      }
      await notifyVisit(db, user.org_id, id, "employee", `Visit review: ${review}.`, undefined, "review");
      return { id };
    }
    if (old.status !== "Scheduled" && old.status !== "Missed")
      throw new HttpError(
        409,
        "Only scheduled or missed visits can be changed here.",
      );
    if (action === "mark-missed") {
      const policy = await db.organization.findUniqueOrThrow({
        where: { id: user.org_id },
        select: { late_grace_minutes: true },
      });
      const deadline = old.scheduled_at.getTime() + (old.duration + policy.late_grace_minutes) * 60_000;
      if (old.status !== "Scheduled" || deadline > Date.now())
        throw new HttpError(409, "Mark the visit missed after its scheduled window and late grace period end.");
      await visits.update(db, user, id, { status: "Missed" });
      await cancelVisitReminders(db, user.org_id, id);
      await visits.audit(db, user, id, "Visit marked missed", reason);
    } else if (action === "cancel") {
      if (old.status === "Missed")
        throw new HttpError(
          409,
          "Reschedule a missed visit to preserve its missed classification.",
        );
      await visits.update(db, user, id, { status: "Cancelled" });
      await cancelVisitReminders(db, user.org_id, id);
      await visits.audit(db, user, id, "Visit cancelled", reason);
      await notifyVisit(db, user.org_id, id, "employee", "Your scheduled visit was cancelled.", undefined, "assignment");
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
      const operatingWindow = await workspaceOperatingWindow(db, user.org_id);
      const operatingWarning = operatingWindowWarning(operatingWindow, at, old.duration);
      const siteWarning = siteOperatingWindowWarning(site.operating_hours, at, old.duration, operatingWindow?.timezone ?? user.timezone);
      const additionalEmployees = await visits.additionalAssigneeIds(db, user.org_id, id);
      let overlap = "";
      for (const employeeId of new Set([employee.id, ...additionalEmployees]))
        overlap = (await validateAvailability(db, user, employeeId, at, old.duration, id, body.override)) || overlap;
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
          additionalEmployees,
        });
        await queueVisitReminders(db, user.org_id, replacement.id);
        await carryReturnFollowup(db, user, id, replacement.id);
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
          "Replaces missed visit #" + id + ". " + reason + overlap + (operatingWarning ? " " + operatingWarning : ""),
        );
        await notifyVisit(db, user.org_id, replacement.id, "employee", "A replacement visit was assigned to you.", undefined, "assignment");
        return { id: replacement.id, warnings: [operatingWarning, siteWarning].filter((warning): warning is string => Boolean(warning)) };
      }
      await visits.update(db, user, id, { scheduled_at: at });
      await cancelVisitReminders(db, user.org_id, id);
      await queueVisitReminders(db, user.org_id, id);
      await visits.audit(
        db,
        user,
        id,
        "Visit rescheduled",
        previous + " to " + at + ". " + reason + overlap + (operatingWarning ? " " + operatingWarning : "") + (siteWarning ? " " + siteWarning : ""),
      );
      await notifyVisit(db, user.org_id, id, "employee", "Your visit was rescheduled.", undefined, "reschedule");
      return { id, warnings: [operatingWarning, siteWarning].filter((warning): warning is string => Boolean(warning)) };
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
      if (employee.status !== "Active" || !(employee.authorized_branch_ids ?? [employee.branch_id]).includes(old.branch_id))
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
      await notifyVisit(db, user.org_id, id, "employee", "A visit was reassigned to you.", undefined, "assignment");
      await notifyVisit(db, user.org_id, id, "employee", "One of your visits was reassigned.", old.employee_id, "assignment");
    }
    return { id };
  }, user.org_id);
}

async function carryReturnFollowup(db: Database, user: User, previous: number, replacement: number) {
  const moved = await db.followup.updateMany({
    where: { org_id: user.org_id, return_visit_id: previous, status: { in: ["Open", "In progress"] } },
    data: { return_visit_id: replacement },
  });
  if (moved.count) await visits.audit(db, user, previous, "Follow-up moved to replacement visit", `Visit #${replacement}.`);
}

export function bulkReassign(user: User, body: Record<string, unknown>) {
  requireSection(user, "visits", "edit");
  requireSection(user, "employees");
  if (!Array.isArray(body.visit_ids) || body.visit_ids.length < 1 || body.visit_ids.length > 100)
    throw fieldError("visit_ids", "Select between one and 100 visits.");
  const ids = [...new Set(body.visit_ids.map((value) => validateField("visit_ids", () => int(value, "Visit"))))];
  const employeeId = validateField("employee_id", () => int(body.employee_id, "Employee"));
  const reason = validateField("reason", () => str(body.reason, "Reason", 900, true));
  return transaction(async (db) => {
    const employee = await directory.find(db, "employees", employeeId, user, true);
    if (employee.status !== "Active") throw fieldError("employee_id", "Select an active employee.");
    const prepared: { id: number; oldEmployee: number; scheduled: string; duration: number }[] = [];
    for (const id of ids) {
      const old = await visits.find(db, user, id, true);
      if (old.status !== "Scheduled") throw new HttpError(409, `Visit #${id} is not scheduled and cannot be bulk reassigned.`);
      if (!(employee.authorized_branch_ids ?? [employee.branch_id]).includes(old.branch_id))
        throw fieldError("employee_id", `The selected employee is not authorized for visit #${id}'s branch.`);
      if (old.employee_id === employee.id) throw new HttpError(400, `Visit #${id} is already assigned to this employee.`);
      prepared.push({ id, oldEmployee: old.employee_id, scheduled: old.scheduled_at.toISOString(), duration: old.duration });
    }
    for (const item of prepared) {
      const conflict = await visits.overlap(db, user, employee.id, item.scheduled, item.duration, item.id);
      if (conflict && body.override !== true)
        throw new HttpError(409, "One or more visits overlap the selected employee's schedule. Confirm the conflict override and try again.");
    }
    for (const item of prepared) {
      await cancelVisitReminders(db, user.org_id, item.id);
      await visits.update(db, user, item.id, { employee_id: employee.id });
      await queueVisitReminders(db, user.org_id, item.id);
      await visits.audit(db, user, item.id, "Visit bulk reassigned", `Employee #${item.oldEmployee} to ${employee.name}. ${reason}${body.override === true ? " Conflict override confirmed." : ""}`);
      await notifyVisit(db, user.org_id, item.id, "employee", "A visit was reassigned to you.", undefined, "assignment");
      await notifyVisit(db, user.org_id, item.id, "employee", "One of your visits was reassigned.", item.oldEmployee, "assignment");
    }
    return { ids, count: ids.length };
  }, user.org_id);
}
