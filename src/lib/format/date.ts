/** Canonical Indonesian (id-ID) & Asia/Jakarta (WIB) date/time formatters shared across SSR and client UI. */

export const JAKARTA_TIME_ZONE = "Asia/Jakarta";

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: JAKARTA_TIME_ZONE,
});

const mediumDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: JAKARTA_TIME_ZONE,
});

const dateTimeWibFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: JAKARTA_TIME_ZONE,
});

const monthLabelFormatter = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: JAKARTA_TIME_ZONE,
});

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00+07:00`);
  return new Date(value);
}

/** "2026-11-28T..." or "2026-11-28" -> "28 Nov" */
export function formatShortDateId(value: string | Date): string {
  return shortDateFormatter.format(toDate(value));
}

/** "2026-11-28T..." or "2026-11-28" -> "28 Nov 2026" */
export function formatDateId(value: string | Date): string {
  return mediumDateFormatter.format(toDate(value));
}

/** "2026-11-28T05:30:00Z" -> "28 Nov 2026, 12.30 WIB" */
export function formatDateTimeWib(value: string | Date): string {
  return `${dateTimeWibFormatter.format(toDate(value))} WIB`;
}

/** "2027-02" -> "Feb 2027" */
export function formatMonthLabelId(period: string): string {
  return monthLabelFormatter.format(new Date(`${period}-01T00:00:00+07:00`));
}
