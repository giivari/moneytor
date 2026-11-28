import type { AnalyticsReport, DimensionRow } from "@/lib/analytics/types";

export const CHART_COLORS = [
  "var(--chart-series-1)",
  "var(--chart-series-2)",
  "var(--chart-series-3)",
  "var(--chart-series-4)",
  "var(--chart-series-5)",
  "var(--chart-series-6)",
];

export function clampSpendingMinor(value: string): string {
  return BigInt(value) < 0n ? "0" : value;
}

export function clampCategoryRows(rows: DimensionRow[]): DimensionRow[] {
  return rows.map((row) => ({
    ...row,
    spendingMinor: clampSpendingMinor(row.spendingMinor),
    ...(row.expensePrincipalMinor !== undefined
      ? { expensePrincipalMinor: clampSpendingMinor(row.expensePrincipalMinor) }
      : {}),
  }));
}

export function intervalRefundCount(
  row: { key: string; startDay: string; endDayExclusive: string },
  report: AnalyticsReport,
  currency: string,
  granularity: string,
): bigint {
  if (granularity === "month") {
    const found = report.monthly.find((r) => r.currency === currency && r.key === row.key);
    return BigInt(found?.refundCount ?? "0");
  }
  if (granularity === "year") {
    return report.monthly
      .filter((r) => r.currency === currency && r.key.slice(0, 4) === row.key)
      .reduce((s, r) => s + BigInt(r.refundCount ?? "0"), 0n);
  }
  return (report.daily ?? [])
    .filter((r) => r.currency === currency && r.key >= row.startDay && r.key < row.endDayExclusive)
    .reduce((s, r) => s + BigInt(r.refundCount ?? "0"), 0n);
}
