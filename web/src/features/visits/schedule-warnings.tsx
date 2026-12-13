import type { Workspace } from "@fieldvisit/contracts";
import { operatingWindowWarning } from "@fieldvisit/contracts/operating-window";
import { dayLabel, isoFromLocal, shiftDay, tz } from "../../lib";

export function ScheduleWarnings({ data, time, duration, employeeIds, exclude, occurrences = 1, interval = 7 }: {
  data: Workspace;
  time: string;
  duration: number;
  employeeIds: number[];
  exclude?: number;
  occurrences?: number;
  interval?: number;
}) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) || !Number.isInteger(duration) || duration < 5 || duration > 1440 ||
    !Number.isInteger(occurrences) || occurrences < 1 || occurrences > 26 ||
    !Number.isInteger(interval) || interval < 1 || interval > 180) return null;
  const defaults = data.defaults;
  const window = defaults && {
    days: defaults.working_days, opening: defaults.working_hours.start,
    closing: defaults.working_hours.end, timezone: tz(data.user),
  };
  const bookings = data.visits.filter((visit) =>
    visit.id !== exclude && (visit.status === "Scheduled" || visit.status === "In progress") &&
    (employeeIds.includes(visit.employee_id) || visit.additional_employees?.some(({ id }) => employeeIds.includes(id))),
  );
  const hoursWarnings: string[] = [];
  let hasOverlap = false;
  for (let index = 0; index < occurrences; index++) {
    const day = shiftDay(time.slice(0, 10), index * interval);
    let scheduled: string;
    try {
      scheduled = isoFromLocal(day + time.slice(10), data.user);
    } catch {
      if (index > 0) hoursWarnings.push(`${dayLabel(day)} lands on a time change in the workspace timezone. Check the saved time.`);
      continue;
    }
    const warning = operatingWindowWarning(window, scheduled, duration);
    if (warning) hoursWarnings.push(occurrences > 1 ? `${dayLabel(day)}: ${warning}` : warning);
    const start = Date.parse(scheduled);
    hasOverlap ||= bookings.some((booking) => {
      const bookedAt = Date.parse(booking.scheduled_at);
      return bookedAt < start + duration * 60_000 && bookedAt + booking.duration * 60_000 > start;
    });
  }
  if (!hasOverlap && !hoursWarnings.length) return null;
  return <div className="schedule-setup wide" role="status">
    {hoursWarnings.map((warning, index) => <p key={index}>{warning} You can still save.</p>)}
    {hasOverlap && <p>An assigned employee has an overlapping visit. Choose a different time or allow overlapping assignments.</p>}
  </div>;
}
