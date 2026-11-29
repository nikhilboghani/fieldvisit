import { transaction, type Database } from "../../db.js";
import {
  choose,
  HttpError,
  int,
  isoDate,
  requireWrite,
  str,
  type User,
} from "../../http.js";
import * as directory from "../directory/directory.repository.js";
import * as visits from "./visits.repository.js";

export function detail(user: User, id: number) {
  return transaction(async (db) => {
    await visits.find(db, user, id);
    return { activity: await visits.history(db, user, id) };
  }, user.org_id);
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
  requireWrite(user);
  return transaction(async (db) => {
    const location = await directory.find(
      db,
      "locations",
      int(body.location_id, "Location"),
      user,
    );
    const customer = await directory.find(
      db,
      "customers",
      location.customer_id,
      user,
      true,
    );
    const employee = await directory.find(
      db,
      "employees",
      int(body.employee_id, "Employee"),
      user,
      true,
    );
    const workflow = await directory.find(
      db,
      "workflows",
      int(body.workflow_id, "Visit type"),
      user,
    );
    if (employee.status !== "Active" || customer.status !== "Active")
      throw new HttpError(400, "Select an active employee and customer.");
    if (employee.branch_id !== customer.branch_id)
      throw new HttpError(
        400,
        "The employee and customer must be in the same branch.",
      );
    const first = isoDate(body.scheduled_at);
    const duration = int(
      body.duration ?? workflow.duration,
      "Duration",
      5,
      1440,
    );
    const priority = choose(
      body.priority ?? "Normal",
      ["Low", "Normal", "High", "Urgent"],
      "Priority",
    );
    const instructions = str(body.instructions, "Instructions", 4000, false);
    const count = int(body.occurrences ?? 1, "Occurrences", 1, 26);
    const interval =
      count > 1 ? int(body.interval_days, "Repeat interval", 1, 180) : 0;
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
        at,
        duration,
        priority,
        instructions,
      });
      await visits.audit(db, user, visit.id, "Visit scheduled", overlap.trim());
      ids.push(visit.id);
    }
    return { ids };
  }, user.org_id);
}
export function change(user: User, id: number, body: Record<string, unknown>) {
  requireWrite(user);
  return transaction(async (db) => {
    const old = await visits.find(db, user, id, true);
    if (old.version !== int(body.version, "Version"))
      throw new HttpError(409, "This visit changed. Reload and try again.");
    const action = choose(
      body.action,
      ["reschedule", "reassign", "cancel", "review"],
      "Action",
    );
    const reason = str(
      body.reason,
      "Reason",
      900,
      action !== "review" || body.review !== "Approved",
    );
    if (action === "review") {
      if (
        old.status !== "Completed" ||
        !old.review ||
        old.review === "Approved"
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
      await visits.update(db, user, id, { review });
      await visits.audit(db, user, id, review, reason);
      return { id };
    }
    if (old.status !== "Scheduled" && old.status !== "Missed")
      throw new HttpError(
        409,
        "Only scheduled or missed visits can be changed here.",
      );
    if (action === "cancel") {
      if (old.status === "Missed")
        throw new HttpError(
          409,
          "Reschedule a missed visit to preserve its missed classification.",
        );
      await visits.update(db, user, id, { status: "Cancelled" });
      await visits.audit(db, user, id, "Visit cancelled", reason);
    } else if (action === "reschedule") {
      const at = isoDate(body.scheduled_at);
      const previous = new Date(old.scheduled_at).toISOString();
      if (previous === at)
        throw new HttpError(400, "Choose a different scheduled time.");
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
          at,
          duration: old.duration,
          priority: old.priority,
          instructions: old.instructions,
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
    }
    return { id };
  }, user.org_id);
}
