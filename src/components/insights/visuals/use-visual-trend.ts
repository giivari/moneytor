"use client";

import { useId, useState, useSyncExternalStore } from "react";
import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { inclusiveEndDay } from "@/lib/analytics/presentation";
import { initialVisualInterval, visualTrend } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import type { InsightsMonthSelection } from "../../use-insights-month";
import { useInsightsViewport } from "../../use-insights-viewport";
import { clampSpendingMinor } from "./helpers";

const noSubscription = () => () => {};

export type VisualTrendProps = {
  report: AnalyticsReport;
  currency: string;
  exponent: number;
  selection?: InsightsMonthSelection;
  dashboard?: boolean;
  granularity?: AnalyticsGranularity;
};

export function useInsightsVisualTrend({
  report,
  currency,
  exponent,
  selection,
  dashboard = false,
  granularity = "auto",
}: VisualTrendProps) {
  const viewport = useInsightsViewport();
  // False on the server and during hydration: the dashboard chart stays hidden (its box is reserved) until the real viewport width is known.
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const mobile = dashboard ? false : viewport;
  const duration = Date.parse(report.period.endDayExclusive) - Date.parse(report.period.startDay);
  const maxBins = mobile ? (duration <= 62 * 86400000 ? 6 : 4) : granularity === "day" ? 14 : 12;
  const data = visualTrend(report, currency, maxBins, granularity);
  const rows = data.intervals;
  const [manual, setManual] = useState<{ key: string; month?: string } | null>(null);
  const selected =
    manual && manual.month === selection?.month && rows.some((row) => row.key === manual.key)
      ? manual.key
      : initialVisualInterval(rows, report, selection?.month);
  const active = rows.find((row) => row.key === selected);
  const id = useId();
  const select = (key: string) => {
    const row = rows.find((item) => item.key === key);
    if (!row) return;
    const month = inclusiveEndDay(row.endDayExclusive).slice(0, 7);
    selection?.select(month);
    setManual({ key, month: selection ? month : undefined });
  };
  const maximum = rows.reduce(
    (max, row) =>
      [BigInt(row.incomeMinor), BigInt(clampSpendingMinor(row.spendingMinor))].reduce((a, b) => (a > b ? a : b), max),
    0n,
  );
  // Beranda (dashboard) keeps all bins but narrows the viewBox on phones so axis text is not scaled below 12px.
  const width = dashboard ? (viewport ? 340 : 600) : mobile ? 340 : Math.max(600, rows.length * 54 + 84);
  const bottom = dashboard ? 98 : 180;
  const axisLeft = 68;
  const step = (width - axisLeft - 12) / Math.max(1, rows.length);
  const money = (amount: string) => formatMinor(amount, currency, exponent);
  return { report, currency, exponent, hydrated, mobile, data, rows, active, id, select, maximum, width, bottom, axisLeft, step, money };
}

export type VisualTrendModel = ReturnType<typeof useInsightsVisualTrend>;
