"use client";

import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import { inclusiveEndDay, ROUTINE_ONLY } from "@/lib/analytics/presentation";
import type { AnalyticsReport, ChargeReport, DimensionRow } from "@/lib/analytics/types";
import type { InsightsMonthSelection } from "./use-insights-month";
import { InsightsDetailPair } from "./insights-detail-pair";
import {
  InsightsCategoryDetails,
  InsightsComposition,
  InsightsIntervalDetails,
  InsightsTrendSummary,
  useInsightsVisualTrend,
} from "./insights-visuals";

const UNITS = { day: "per hari", week: "per minggu", month: "per bulan", year: "per tahun" } as const;

/** Satu bulan sendirian bukan tren: bila pengelompokannya per bulan, grafiknya memakai enam bulan terakhir yang memuat bulan itu. */
function aroundMonth(report: AnalyticsReport, trend: AnalyticsReport | null | undefined, currency: string, granularity: AnalyticsGranularity) {
  const month = report.period.startDay.slice(0, 7);
  if (!trend || (granularity !== "auto" && granularity !== "month") || inclusiveEndDay(report.period.endDayExclusive).slice(0, 7) !== month) return null;
  return trend.monthly.some((row) => row.currency === currency && row.key === month) ? month : null;
}

export function InsightsPrimary({
  report,
  trend,
  currency,
  exponent,
  totalMinor,
  selection,
  categories,
  charges = [],
  granularity = "auto",
  routineOnly = false,
}: {
  report: AnalyticsReport;
  /** Laporan enam bulan terakhir, semua mata uang. */ trend?: AnalyticsReport | null;
  currency: string;
  exponent: number;
  /** Total belanja yang dibagi per kategori. */ totalMinor: string;
  selection?: InsightsMonthSelection;
  categories: DimensionRow[];
  charges?: ChargeReport[];
  granularity?: AnalyticsGranularity;
  /** Grafik dan kategorinya tanpa transaksi tidak rutin. */ routineOnly?: boolean;
}) {
  const month = aroundMonth(report, trend, currency, granularity);
  const model = useInsightsVisualTrend({
    report: month ? trend! : report, currency, exponent,
    selection: month ? { month, select: () => {} } : selection, granularity: month ? "month" : granularity,
  });
  const categoryParents = (report.byCategoryParent ?? []).filter((row) => row.currency === currency);
  const only = routineOnly ? `, ${ROUTINE_ONLY}` : "";
  const natures = (report.byNature ?? []).filter((row) => row.currency === currency);

  return (
    <InsightsDetailPair
      label="Grafik pemasukan dan kategori"
      items={[
        {
          key: "intervals",
          title: `Pemasukan dan belanja${month ? `, ${model.data.fullIntervals.length} bulan` : ` ${UNITS[model.data.granularity]}`}${only}`,
          action: "Tabel semua interval",
          content: <InsightsTrendSummary model={model} />,
          details: <InsightsIntervalDetails model={model} />,
          full: true,
        },
        {
          key: "categories",
          title: `Belanja per kategori${only}`,
          action: `Semua kategori & biaya (${categories.length + charges.length})`,
          content: <InsightsComposition rows={categoryParents.length ? categoryParents : categories} totalMinor={totalMinor} currency={currency} exponent={exponent} />,
          details: <InsightsCategoryDetails rows={categories} charges={charges} categoryParents={categoryParents} natures={natures} />,
        },
      ]}
    />
  );
}
