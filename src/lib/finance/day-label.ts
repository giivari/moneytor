const TIME_ZONE = "Asia/Jakarta";
const keyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormat = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });

/** Tanggal kalender WIB, misalnya "2026-12-27". */
export const dayKey = (at: string | Date) => keyFormat.format(new Date(at));
/** Jam WIB, misalnya "19.20". */
export const timeText = (at: string) => timeFormat.format(new Date(at));
/** "24 Des"; tahun disebut bila bukan tahun ini, atau selalu dengan `withYear`. */
export function dayText(key: string, today: string, withYear = key.slice(0, 4) !== today.slice(0, 4)): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(withYear && { year: "numeric" }), timeZone: "UTC" });
}
/** "Hari ini", "Kemarin", atau kosong. */
export function nearDay(key: string, today: string): string {
  if (key === today) return "Hari ini";
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return key === yesterday.toISOString().slice(0, 10) ? "Kemarin" : "";
}
