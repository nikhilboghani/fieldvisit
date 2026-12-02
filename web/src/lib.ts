import type { SessionUser, VisitReportRow, Workspace } from "@fieldvisit/contracts";

export function availableBranches(data: Workspace) {
  if (data.user.branch_id === null) return data.branches;
  const assigned = data.branches.find((branch) => branch.id === data.user.branch_id);
  return [assigned ?? { id: data.user.branch_id, name: "Assigned branch" }];
}

export class ApiError extends Error {
  constructor(message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: Record<string, unknown> | Blob,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api" + path, {
    method,
    signal,
    ...(method !== "GET" && {
      headers: { "Content-Type": body instanceof Blob ? body.type : "application/json" },
      body: body instanceof Blob ? body : JSON.stringify(body || {}),
    }),
  });
  const data = await response.json().catch(() => null);
  if (!data)
    throw new Error(
      "FieldVisit could not reach the API. Try again in a moment.",
    );
  if (!response.ok) {
    if (
      response.status === 401 &&
      !["/auth/google", "/auth/email"].includes(path)
    ) {
      window.dispatchEvent(new Event("fieldvisit:session-ended"));
    }
    throw new ApiError(data.error || "Unable to complete the request.", data.fields);
  }
  return data;
}
export const initials = (name: string) =>
  (name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
export const statusClass = (status: string) =>
  (status || "").toLowerCase().replaceAll(" ", "-");
export const tz = (user?: SessionUser) => user?.timezone || "Asia/Kolkata";
export function parts(value: Date | string | number, timeZone: string) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
}
export function dayKey(value: Date | string | number, user: SessionUser) {
  const { year, month, day } = parts(value, tz(user));
  return year + "-" + month + "-" + day;
}
export function shiftDay(key: string, offset: number) {
  return new Date(Date.parse(key + "T00:00:00Z") + offset * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
export function dayLabel(
  key: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  },
) {
  return new Intl.DateTimeFormat("en-IN", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(key + "T00:00:00Z"));
}
export function formatTime(
  value: Date | string | number,
  user: SessionUser,
  options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" },
) {
  return new Intl.DateTimeFormat("en-IN", {
    ...options,
    timeZone: tz(user),
  }).format(new Date(value));
}
export function localValue(value: Date | string | number, user: SessionUser) {
  const { year, month, day, hour, minute } = parts(value, tz(user));
  return year + "-" + month + "-" + day + "T" + hour + ":" + minute;
}
export function isoFromLocal(value: string, user: SessionUser) {
  const target = Date.parse(value + ":00Z");
  if (!Number.isFinite(target))
    throw new Error("Choose a valid date and time.");
  let utc = target;
  for (let index = 0; index < 5; index++) {
    const difference = target - Date.parse(localValue(utc, user) + ":00Z");
    if (!difference) return new Date(utc).toISOString();
    utc += difference;
  }
  throw new Error("That time is unavailable in your workspace time zone.");
}
export function downloadVisits(rows: VisitReportRow[], user: SessionUser) {
  const csvCell = (value: unknown) => {
    const raw = String(value ?? "");
    const safe =
      /^[\s]*[=+\-@]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const headers = [
    "Visit ID",
    "Customer",
    "Location",
    "Employee",
    "Scheduled date",
    "Scheduled time",
    "Type",
    "Status",
    "Outcome",
    "Verification",
    "Review",
    "Work order reference",
    "Checklist exception",
  ];
  const data = rows.map((v) => [
    v.id,
    v.customer,
    v.location,
    v.employee,
    dayKey(v.scheduled_at, user),
    formatTime(v.scheduled_at, user),
    v.workflow,
    v.status,
    v.outcome,
    v.verification,
    v.review,
    v.work_order_reference,
    v.checklist_exception ? "Yes" : "No",
  ]);
  const url = URL.createObjectURL(
    new Blob(
      [
        "\uFEFF" +
          [headers, ...data]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "fieldvisit-visits.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : "Unable to complete the request.";
export const currentDay = (user: SessionUser) => dayKey(Date.now(), user);
