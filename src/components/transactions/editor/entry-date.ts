import { localDate } from "./payload-builders";

/** `value` memakai bentuk datetime-local: "2026-12-26T14:30". */
export function dayBefore(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00`);
  date.setDate(date.getDate() - 1);
  return localDate(date.toISOString()).slice(0, 10);
}

export function onDay(day: string, value: string): string {
  return `${day}T${value.slice(11, 16) || localDate().slice(11, 16)}`;
}

export function describeEntryDate(value: string, now: string): { title: string; day: string; time: string } | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const day = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(date);
  const today = now.slice(0, 10), own = value.slice(0, 10);
  return {
    title: own === today ? "Hari ini" : own === dayBefore(now) ? "Kemarin" : new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(date),
    day,
    time: value.slice(11, 16).replace(":", "."),
  };
}
