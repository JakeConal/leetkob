const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** Renders the API's RFC 3339 timestamps in a stable, readable UTC form. */
export function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${dateTimeFormatter.format(parsed)} UTC`;
}

const localDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "shortOffset",
});

/**
 * Renders a deadline or receipt in the reader's own timezone with the UTC
 * offset attached, so a deadline never depends on the reader converting UTC.
 */
export function formatLocalTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return localDateTimeFormatter.format(parsed);
}

/** Short relative label for schedules and deadlines, e.g. "in 3 days". */
export function formatRelativeTime(value: string, now: number): string {
  const target = Date.parse(value);
  if (Number.isNaN(target) || !Number.isFinite(now)) return "";
  const delta = target - now;
  const magnitude = Math.abs(delta);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  let amount: string;
  if (magnitude < minute) amount = "less than a minute";
  else if (magnitude < hour) amount = `${Math.round(magnitude / minute)} min`;
  else if (magnitude < day) amount = `${Math.round(magnitude / hour)} hr`;
  else
    amount = `${Math.round(magnitude / day)} ${Math.round(magnitude / day) === 1 ? "day" : "days"}`;
  return delta >= 0 ? `in ${amount}` : `${amount} ago`;
}
