const dateTimeOptions: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
};

const dateTime = new Intl.DateTimeFormat("en-GB", dateTimeOptions);
const preciseDateTime = new Intl.DateTimeFormat("en-GB", {
  ...dateTimeOptions,
  second: "2-digit",
});

/** Formats an ISO timestamp for display; returns the raw value when it does not parse. */
export function formatDateTime(iso: string, withSeconds = false): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? iso : (withSeconds ? preciseDateTime : dateTime).format(time);
}
