export function operatingWindowWarning(window, at, duration) {
  if (!window) return undefined;
  const { days, opening, closing, timezone } = window;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23",
  });
  function localTime(timestamp) {
    const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    return {
      day: parts.weekday,
      date: [parts.year, parts.month, parts.day].join("-"),
      time: `${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond}`,
    };
  }
  const timestamp = Date.parse(at);
  const start = localTime(timestamp);
  const end = localTime(timestamp + duration * 60_000);
  if (!days.includes(start.day)) return `Outside configured working days (${start.day}).`;
  if (start.date !== end.date || start.time < opening + ":00.000" || start.time >= closing + ":00.000"
    || end.time < opening + ":00.000" || end.time > closing + ":00.000")
    return `Outside configured working hours (${opening}–${closing}, ${timezone}).`;
  return undefined;
}

// Site hours are intentionally a warning rather than a hard booking block. Many
// Indian field operations make exceptions for security desks, shutdowns, or
// customer-approved after-hours work. We only interpret the common, structured
// form shown in the location UI (for example, "Mon-Fri 09:00-17:00").
export function siteOperatingWindowWarning(value, at, duration, timezone) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = value.trim().replace(/[–—]/g, "-");
  const match = text.match(/^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:\s*-\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun))?\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-3]):([0-5]\d)$/i);
  if (!match) return undefined;
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const startDay = match[1] ? dayNames.findIndex((day) => day.toLowerCase() === match[1].toLowerCase()) : -1;
  const endDay = match[2] ? dayNames.findIndex((day) => day.toLowerCase() === match[2].toLowerCase()) : startDay;
  const opening = `${match[3].padStart(2, "0")}:${match[4]}`;
  const closing = `${match[5].padStart(2, "0")}:${match[6]}`;
  if (opening >= closing) return undefined;
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const parts = Object.fromEntries(formatter.formatToParts(new Date(Date.parse(at))).map(({ type, value: part }) => [type, part]));
  const day = dayNames.findIndex((name) => name.toLowerCase() === String(parts.weekday).toLowerCase());
  const start = `${parts.hour}:${parts.minute}`;
  const endDate = new Date(Date.parse(at) + duration * 60_000);
  const endParts = Object.fromEntries(formatter.formatToParts(endDate).map(({ type, value: part }) => [type, part]));
  const end = `${endParts.hour}:${endParts.minute}`;
  const inDayRange = startDay < 0 || (startDay <= endDay ? day >= startDay && day <= endDay : day >= startDay || day <= endDay);
  if (!inDayRange || start < opening || end > closing || endParts.weekday !== parts.weekday)
    return `Outside customer operating hours (${value}).`;
  return undefined;
}
