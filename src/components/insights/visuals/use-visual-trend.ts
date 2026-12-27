"use client";

import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { compactAxisMoney, inclusiveEndDay, niceAxisScale } from "@/lib/analytics/presentation";
import { initialVisualInterval, visualTrend } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import type { InsightsMonthSelection } from "../use-insights-month";
import { useMobileViewport } from "../../shared/list/use-mobile-viewport";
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
  const viewport = useMobileViewport();
  // False on the server and during hydration: the dashboard chart stays hidden (its box is reserved) until the real viewport width is known.
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const mobile = dashboard ? false : viewport;
  const duration = Date.parse(report.period.endDayExclusive) - Date.parse(report.period.startDay);
  const maxBins = mobile ? (duration <= 190 * 86400000 ? 6 : 4) : granularity === "day" ? 14 : 12;
  const data = visualTrend(report, currency, maxBins, granularity);
  const rows = data.intervals;
  const [manual, setManual] = useState<{ key: string; month?: string } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncWidth = () => {
      const next = Math.round(el.clientWidth);
      if (next >= 240) setMeasuredWidth((prev) => (prev === next ? prev : next));
    };
    syncWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [dashboard]);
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
  // Both Beranda and Analitik match the actual container width after hydration so 1 SVG unit = 1 CSS px with zero side gaps.
  const width = measuredWidth ?? (dashboard ? (viewport ? 340 : 600) : mobile ? 340 : Math.max(600, rows.length * 54 + 84));
  const height = dashboard ? (viewport ? 140 : 168) : mobile ? 196 : 216;
  const top = dashboard ? (viewport ? 12 : 14) : 14;
  const bottom = dashboard ? (viewport ? 114 : 140) : mobile ? 156 : 184;
  const plotHeight = bottom - top;
  const maxIntervals = (dashboard ? viewport : mobile) ? 3 : 4;
  const scale = niceAxisScale(maximum, exponent, maxIntervals);
  const tickLabels = scale.ticks.map((tick) => compactAxisMoney(tick, currency, exponent));
  const maxLabelChars = tickLabels.reduce((max, label) => Math.max(max, label.length), 0);
  const axisLeft = Math.min(72, Math.max(44, maxLabelChars * 7 + 10));
  const plotRight = width;
  const step = (plotRight - axisLeft) / Math.max(1, rows.length);
  const money = (amount: string) => formatMinor(amount, currency, exponent);
  return {
    report, currency, exponent, hydrated, mobile, viewport, data, rows, active, picked: selected !== initialVisualInterval(rows, report, selection?.month), id, select,
    maximum, scale, tickLabels, containerRef, width, height, top, bottom, plotHeight, axisLeft, plotRight, step, money,
  };
}

export type VisualTrendModel = ReturnType<typeof useInsightsVisualTrend>;
