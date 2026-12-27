import type { AnalyticsReport, DimensionRow, NonRoutineItem } from "./types";
import { analyticsFilters } from "./filters.ts";
import { jakartaDay, previousPeriod, reportingPeriod, type AnalyticsGranularity } from "./periods.ts";
import { formatMinor } from "../finance/format.ts";

export type InsightsDraft = {
  kind: string;
  currency: string;
  months: string;
  start: string;
  end: string;
  granularity?: AnalyticsGranularity;
  /** "Sertakan tidak rutin". */ includeNonRoutine?: boolean;
};
export function inclusiveEndDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
export function insightsDraft(query: string, currency = "", now = new Date()): InsightsDraft {
  const params = new URLSearchParams(query), current = reportingPeriod({ kind: "current_month" }, now);
  const rawGran = params.get("granularity");
  const granularity: AnalyticsGranularity =
    rawGran === "day" || rawGran === "week" || rawGran === "month" || rawGran === "year" ? rawGran : "auto";
  return { kind: params.get("period") ?? "current_month", currency: params.get("currency") ?? currency,
    months: params.get("months") ?? "6", start: params.get("start") ?? current.startDay,
    end: params.get("end") ?? inclusiveEndDay(current.endDayExclusive), granularity,
    includeNonRoutine: params.get("nonRoutine") === "include" };
}
export function insightsQuery(draft: InsightsDraft): string {
  const params = new URLSearchParams({ period: draft.kind });
  if (draft.currency) params.set("currency", draft.currency);
  if (draft.kind === "monthly_trend") params.set("months", draft.months);
  if (draft.kind === "custom") { params.set("start", draft.start); params.set("end", draft.end); }
  if (draft.granularity && draft.granularity !== "auto") params.set("granularity", draft.granularity);
  if (draft.includeNonRoutine) params.set("nonRoutine", "include");
  const filters = analyticsFilters(params), now = new Date(), period = reportingPeriod(filters.period, now);
  previousPeriod(filters.period, period, now);
  return params.toString();
}
export function dayLabel(day: string) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
export function periodLabel(period: AnalyticsReport["period"]) {
  return `${dayLabel(period.startDay)} – ${dayLabel(inclusiveEndDay(period.endDayExclusive))}`;
}
/** Rentang dalam satu bulan ditulis singkat: "1–31 Des 2026". */
export function periodText(period: AnalyticsReport["period"]) {
  const last = inclusiveEndDay(period.endDayExclusive);
  return period.startDay.slice(0, 7) === last.slice(0, 7) && period.startDay !== last ? `${Number(period.startDay.slice(8))}–${dayLabel(last)}` : periodLabel(period);
}
export function monthLabel(key: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
}
/** Nama periode pembanding: "November", "2025", atau rentang harinya. */
export function comparisonName(report: Pick<AnalyticsReport, "period" | "comparison">): string {
  const { startDay, endDayExclusive } = report.comparison.period, last = inclusiveEndDay(endDayExclusive);
  const whole = startDay.endsWith("-01") && endDayExclusive.endsWith("-01"), sameYear = startDay.slice(0, 4) === report.period.startDay.slice(0, 4);
  if (whole && startDay.slice(0, 7) === last.slice(0, 7)) return new Intl.DateTimeFormat("id-ID", { month: "long", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${startDay}T00:00:00Z`));
  if (startDay.endsWith("-01-01") && last === `${startDay.slice(0, 4)}-12-31`) return startDay.slice(0, 4);
  return whole ? `${monthLabel(startDay.slice(0, 7))} – ${monthLabel(last.slice(0, 7))}` : `${dayLabel(startDay)} – ${dayLabel(last)}`;
}
/** Teks pendek di samping angka utama, misalnya "+52% dari November"; kosong bila pembandingnya nol. */
export function changeText(change: { percentageChangeBps: string | null } | undefined, report: Pick<AnalyticsReport, "period" | "comparison">): string | undefined {
  if (!change || change.percentageChangeBps === null) return undefined;
  const percent = Math.round(Number(change.percentageChangeBps) / 100);
  return `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent).toLocaleString("id-ID")}% dari ${comparisonName(report)}`;
}
/** Keterangan pada setiap pola selama transaksi bertanda "Tidak rutin" tidak ikut dihitung. */
export const ROUTINE_ONLY = "hanya transaksi rutin";
export type RoutineScope = {
  /** Ada transaksi bertanda di periode ini, pembandingnya, atau grafik enam bulannya. */ any: boolean;
  /** Polanya memang tanpa transaksi bertanda. */ routineOnly: boolean;
  spending: { items: NonRoutineItem[]; totalMinor: string }; income: { items: NonRoutineItem[]; totalMinor: string };
};
/** Tanpa transaksi bertanda, `any` false dan tidak ada keterangan maupun pilihan yang ditampilkan. */
export function routineScope(report: Pick<AnalyticsReport, "routineOnly" | "nonRoutineItems" | "comparison">, currency: string, trend?: Pick<AnalyticsReport, "nonRoutineItems"> | null): RoutineScope {
  const own = report.nonRoutineItems.filter((item) => item.currency === currency);
  const share = (items: NonRoutineItem[]) => ({ items, totalMinor: items.reduce((sum, item) => sum + BigInt(item.amountMinor), 0n).toString() });
  const any = own.length > 0 || report.comparison.nonRoutineCurrencies.includes(currency) || Boolean(trend?.nonRoutineItems.some((item) => item.currency === currency));
  return { any, routineOnly: any && report.routineOnly, spending: share(own.filter((item) => item.kind !== "income")), income: share(own.filter((item) => item.kind === "income")) };
}
export const comparedWith = (report: Pick<AnalyticsReport, "period" | "comparison">) =>
  `Dibandingkan dengan ${comparisonName(report)} secara penuh${report.period.partial ? "; periode ini masih berjalan" : ""}.`;
export function percentageLabel(bps: string | null, signed = false): string {
  if (bps === null) return "—";
  const value = BigInt(bps), absolute = value < 0n ? -value : value;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${value < 0n ? "−" : signed && value > 0n ? "+" : ""}${absolute / 100n},${fraction}%`;
}
/** Persen tanpa desimal untuk daftar; bagian yang lebih kecil dari satu persen tidak ditulis nol. */
export function wholePercent(part: bigint, total: bigint): string {
  if (total <= 0n || part <= 0n) return "0%";
  const whole = (part * 200n + total) / (total * 2n);
  return whole === 0n ? "<1%" : `${whole}%`;
}
/** These bounded Number conversions are chart geometry, never monetary calculations. */
export function plotPercent(value: string | bigint, maximum: bigint): number {
  if (maximum <= 0n) return 0;
  const amount = BigInt(value), clamped = amount < 0n ? 0n : amount > maximum ? maximum : amount;
  return Number(clamped * 10000n / maximum) / 100;
}
export function categoryShares(rows: DimensionRow[]) {
  if (new Set(rows.map((row) => row.currency)).size > 1) throw Error("Kategori harus dipilih per mata uang");
  const total = rows.reduce((sum, row) => sum + BigInt(row.spendingMinor), 0n);
  return { totalMinor: total.toString(), rows: rows.map((row) => ({ ...row,
    shareBps: total > 0n ? (BigInt(row.spendingMinor) * 10000n / total).toString() : null,
    plotPercent: plotPercent(row.spendingMinor, total) })) };
}
export function signedMoney(value: string, currency: string, exponent: number) {
  return `${BigInt(value) > 0n ? "+" : ""}${formatMinor(value, currency, exponent)}`;
}
export function compactAxisMoney(value: bigint, currency: string, exponent: number) {
  const scale = 10n ** BigInt(exponent);
  for (const [size, label] of [[1000000000000n, "T"], [1000000000n, "M"], [1000000n, "jt"], [1000n, "rb"]] as const) {
    if (value >= size * scale) {
      const tenths = value * 10n / (size * scale);
      const whole = tenths / 10n;
      const frac = tenths % 10n;
      const prefix = currency === "IDR" ? "Rp" : `${currency} `;
      return `${prefix}${whole}${frac === 0n ? "" : `,${frac}`} ${label}`;
    }
  }
  return formatMinor(value, currency, exponent);
}
/** Pure-bigint nice Y-axis scale with ~15% headroom and 1/2/5×10^k steps. */
export function niceAxisScale(
  maximum: bigint,
  exponent: number,
  maxIntervals = 4,
): { ceiling: bigint; ticks: bigint[] } {
  if (maximum <= 0n) return { ceiling: 0n, ticks: [0n] };
  const target = (maximum * 115n + 99n) / 100n;
  const scale = 10n ** BigInt(Math.max(0, exponent));
  const unit = target >= scale ? scale : 1n;
  const targetUnits = (target + unit - 1n) / unit;
  const maxInt = BigInt(Math.max(2, maxIntervals));
  const rawStep = (targetUnits + maxInt - 1n) / maxInt;
  let mag = 1n;
  while (mag * 10n <= rawStep) mag *= 10n;
  let cand = 10n * mag;
  for (const mult of [1n, 2n, 5n, 10n] as const) {
    if (mult * mag >= rawStep) {
      cand = mult * mag;
      break;
    }
  }
  const step = cand * unit;
  const count = Number((target + step - 1n) / step);
  const ceiling = step * BigInt(count);
  const ticks = Array.from({ length: count + 1 }, (_, i) => step * BigInt(i));
  return { ceiling, ticks };
}
export function originLabel(key: string) {
  return ({ manual: "Manual", automation: "Automation", allocation_adjustment: "Penyesuaian alokasi" } as Record<string, string>)[key] ?? key;
}
/** Transfer costs may include tax/other catalogs; only fee-bucket costs partition feesMinor. */
export function feePartition(charges: AnalyticsReport["charges"]) {
  let service = 0n, transfer = 0n;
  for (const charge of charges) if (charge.bucket === "fee") {
    if (charge.activityKind === "transfer") transfer += BigInt(charge.amountMinor);
    else service += BigInt(charge.amountMinor);
  }
  return { serviceMinor: service.toString(), transferMinor: transfer.toString() };
}
export function monthState(key: string, report: AnalyticsReport) {
  const current = jakartaDay(new Date(report.generatedAt)).slice(0, 7);
  return key === current ? "Berjalan" : key > current ? "Belum dimulai" : "Selesai";
}
/** Calendar preference, not an aggregation: a valid explicit selection takes precedence. */
export function initialInsightsMonth(rows: DimensionRow[], report: AnalyticsReport, manual: string | null = null) {
  if (!rows.length) return "";
  if (manual && rows.some((row) => row.key === manual)) return manual;
  const current = jakartaDay(new Date(report.generatedAt)).slice(0, 7);
  if (rows.some((row) => row.key === current)) return current;
  const past = rows.filter((row) => row.key < current).sort((a, b) => a.key.localeCompare(b.key));
  return past.filter((row) => BigInt(row.activityCount) > 0n).at(-1)?.key
    ?? past.at(-1)?.key ?? [...rows].sort((a, b) => a.key.localeCompare(b.key))[0]?.key ?? "";
}
export function insightsTrendLayout(count: number) {
  const compact = count <= 2;
  const width = count <= 1 ? 280 : count === 2 ? 340 : Math.max(480, count * 90 + 120);
  const height = compact ? 208 : 272, bottom = height - 54, top = 24;
  return { compact, width, height, bottom, top, step: count > 0 ? (width - 120) / count : 0 };
}
/** Reveal only inside the horizontal chart viewport; an already-visible month does not move. */
export function insightsMonthScroll(scroll: number, viewport: number, left: number, right: number, maximum: number) {
  if (viewport <= 0 || (left >= scroll + 12 && right <= scroll + viewport - 12)) return scroll;
  return Math.max(0, Math.min(maximum, (left + right - viewport) / 2));
}
/** Select aggregate dimensions only. No activity replay, FX, or new canonical total. */
export function insightsCurrency(report: AnalyticsReport, currency: string) {
  const summary = report.summary.find((row) => row.currency === currency);
  return { summary, patternSummary: report.patternSummary.find((row) => row.currency === currency) ?? summary,
    categories: categoryShares(report.byCategory.filter((row) => row.currency === currency)),
    incomeCategories: (report.byIncomeCategory ?? []).filter((row) => row.currency === currency),
    weekdays: (report.byWeekday ?? []).filter((row) => row.currency === currency),
    expenseItems: (report.expenseItems ?? []).filter((row) => row.currency === currency),
    creditAndBills: (report.creditAndBills ?? []).find((row) => row.currency === currency),
    monthly: report.monthly.filter((row) => row.currency === currency), charges: report.charges.filter((row) => row.currency === currency),
    accounts: report.byAccount.filter((row) => row.currency === currency), origins: report.byOrigin.filter((row) => row.currency === currency),
    comparison: report.comparison.currencies.find((row) => row.currency === currency),
    assets: report.context?.currencies.find((row) => row.currency === currency),
    investment: report.context?.investments.find((row) => row.currency === currency),
    flows: report.investmentFlows.find((row) => row.currency === currency) };
}
