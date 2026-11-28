"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CashflowMetrics } from "@/lib/analytics/cashflow-metrics";
import type { FinancialMeasures } from "@/lib/analytics/types";
import { compactAxisMoney, niceAxisScale, plotPercent, signedMoney } from "@/lib/analytics/presentation";
import { visualIntervalAxis, type visualTrend } from "@/lib/analytics/visuals";
import { FinancialAmount } from "../../shared/ui/financial-amount";

type TrendData = ReturnType<typeof visualTrend>;
type TrendInterval = TrendData["intervals"][number];

export type CashSeriesItem = TrendInterval & {
  netBig: bigint;
  cumulativeBig: bigint;
};

type CashflowTabProps = {
  summary: FinancialMeasures;
  metrics: CashflowMetrics;
  currency: string;
  exponent: number;
  money: (val: string | bigint) => string;
  cashSeries: CashSeriesItem[];
  maxAbsFlow: bigint;
  granularityLabel: string;
  trendData: Pick<TrendData, "granularity" | "weekly">;
  mobile: boolean;
  chartId: string;
};

export function CashflowTab({
  summary,
  metrics,
  currency,
  exponent,
  money,
  cashSeries,
  maxAbsFlow,
  granularityLabel,
  trendData,
  mobile,
  chartId,
}: CashflowTabProps) {
  const {
    opIncome,
    rawOpSpending,
    displayOpSpending: opSpending,
    invBuy,
    invSell,
    invFees,
    totalInflow,
    totalOutflow,
    netCashFlow,
  } = metrics;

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
  }, []);

  const svgWidth = measuredWidth ?? (mobile ? 340 : 920);
  const svgHeight = 228;
  const yZero = 106;
  const halfSpan = 90;
  const scale = niceAxisScale(maxAbsFlow, exponent, 2);
  const ceiling = scale.ceiling;
  const posTicks = scale.ticks.filter((t) => t > 0n);
  const signedTicks = ceiling === 0n ? [0n] : [...[...posTicks].reverse(), 0n, ...posTicks.map((t) => -t)];
  const tickLabels = signedTicks.map((tick) =>
    tick > 0n
      ? `+${compactAxisMoney(tick, currency, exponent)}`
      : tick < 0n
        ? `−${compactAxisMoney(-tick, currency, exponent)}`
        : money(0n),
  );
  const maxLabelChars = tickLabels.reduce((max, label) => Math.max(max, label.length), 0);
  const axisLeft = Math.min(80, Math.max(48, maxLabelChars * 7 + 10));
  const plotRight = svgWidth;
  const stepX = (plotRight - axisLeft) / Math.max(1, cashSeries.length);
  const polylinePoints = cashSeries
    .map((item, idx) => {
      const cx = axisLeft + stepX * (idx + 0.5);
      const absCum = item.cumulativeBig < 0n ? -item.cumulativeBig : item.cumulativeBig;
      const pct = ceiling > 0n ? plotPercent(absCum, ceiling) / 100 : 0;
      const signedPct = item.cumulativeBig < 0n ? -pct : pct;
      const cy = Math.round((yZero - signedPct * halfSpan) * 10) / 10;
      return `${cx},${cy}`;
    })
    .join(" ");

  return (
    <div className="insight-tab-pane">
      <div className="insight-cashflow-kpis">
        <div className="insight-cashflow-kpi">
          <span>Kas Masuk</span>
          <strong className="insight-positive">
            <FinancialAmount as="span" value={money(totalInflow)} className="insight-money" />
          </strong>
          <small>
            Pemasukan {money(opIncome)}
            {invSell > 0n ? ` + Jual instrumen ${money(invSell)}` : ""}
          </small>
        </div>
        <div className="insight-cashflow-kpi">
          <span>Kas Keluar</span>
          <strong className="insight-negative">
            <FinancialAmount as="span" value={money(totalOutflow)} className="insight-money" />
          </strong>
          <small>
            Belanja {money(opSpending)}
            {rawOpSpending < 0n ? ` (bersih ${money(rawOpSpending)})` : ""}
            {invBuy + invFees > 0n ? ` + Investasi ${money(invBuy + invFees)}` : ""}
          </small>
        </div>
        <div className="insight-cashflow-kpi">
          <span>Arus Kas Bersih</span>
          <strong className={netCashFlow < 0n ? "insight-negative" : "insight-positive"}>
            <FinancialAmount
              as="span"
              value={signedMoney(netCashFlow.toString(), currency, exponent)}
              className="insight-money"
            />
          </strong>
          <small>{netCashFlow >= 0n ? "Surplus kas bersih" : "Defisit kas bersih"}</small>
        </div>
        <div className="insight-cashflow-kpi">
          <span>Mutasi Transfer</span>
          <strong>
            <FinancialAmount as="span" value={money(summary.transferPrincipalMinor)} className="insight-money" />
          </strong>
          <small>
            {summary.transferCount}x perpindahan antar akun
            {BigInt(summary.debtBorrowedMinor ?? "0") > 0n ? ` · Pinjaman ${money(summary.debtBorrowedMinor ?? "0")}` : ""}
            {BigInt(summary.debtRepaidMinor ?? "0") > 0n ? ` · Pelunasan pokok ${money(summary.debtRepaidMinor ?? "0")}` : ""}
          </small>
        </div>
      </div>

      {cashSeries.length > 0 && (
        <div className="insight-cashflow-chart-wrap">
          <div className="insight-legend">
            <span>
              <i className="insight-income-dot" />
              Surplus
            </span>
            <span>
              <i className="insight-spending-dot" />
              Defisit
            </span>
            <span>
              <i className="insight-cumulative-dot" />
              Kas kumulatif ({granularityLabel})
            </span>
          </div>
          <div className="insight-chart-plot" ref={containerRef}>
            <svg
              className="insight-fit-chart insight-cashflow-svg"
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              role="img"
              aria-labelledby={`${chartId}-cf-title`}
            >
              <title id={`${chartId}-cf-title`}>
                {`Grafik arus kas bersih dan saldo kas kumulatif ${granularityLabel}.`}
              </title>
              {signedTicks.map((tick, idx) => {
                const absTick = tick < 0n ? -tick : tick;
                const pct = ceiling > 0n ? plotPercent(absTick, ceiling) / 100 : 0;
                const signedPct = tick < 0n ? -pct : pct;
                const y = Math.round((yZero - signedPct * halfSpan) * 10) / 10;
                const maskLabel = tick > 0n ? "+•••" : tick < 0n ? "−•••" : "•••";
                return (
                  <g key={tick.toString()}>
                    <line
                      x1={axisLeft}
                      x2={plotRight}
                      y1={y}
                      y2={y}
                      className={tick === 0n ? "insight-zero-line" : "insight-gridline"}
                    />
                    <text
                      x={axisLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="insight-axis insight-axis--value"
                      data-privacy-exempt="true"
                    >
                      {tickLabels[idx]}
                    </text>
                    <text x={axisLeft - 8} y={y + 4} textAnchor="end" className="insight-axis insight-axis--mask" aria-hidden="true">
                      {maskLabel}
                    </text>
                  </g>
                );
              })}
              {cashSeries.map((item, idx) => {
                const cx = axisLeft + stepX * (idx + 0.5);
                const barWidth = Math.min(24, Math.max(8, stepX * 0.34));
                const absNet = item.netBig < 0n ? -item.netBig : item.netBig;
                const barHeight = ceiling > 0n ? (plotPercent(absNet, ceiling) / 100) * halfSpan : 0;
                const barY = item.netBig >= 0n ? yZero - barHeight : yZero;
                const axisLabel =
                  mobile || trendData.granularity === "day" || trendData.weekly
                    ? `${Number(item.startDay.slice(8))}/${Number(item.startDay.slice(5, 7))}`
                    : visualIntervalAxis(item, trendData.weekly, trendData.granularity).label;
                return (
                  <g key={item.key}>
                    <title>{`${item.label}: net ${signedMoney(item.netBig.toString(), currency, exponent)}, kumulatif ${signedMoney(item.cumulativeBig.toString(), currency, exponent)}`}</title>
                    <rect
                      x={cx - barWidth / 2}
                      y={barY}
                      width={barWidth}
                      height={barHeight}
                      rx="3"
                      className={item.netBig >= 0n ? "insight-income-bar" : "insight-spending-bar"}
                    />
                    {item.netBig === 0n && (
                      <rect x={cx - barWidth / 2} y={yZero - 1} width={barWidth} height={2} rx="1" className="insight-zero-marker" />
                    )}
                    <text x={cx} y={yZero + halfSpan + 20} textAnchor="middle" className="insight-axis">
                      {axisLabel}
                    </text>
                  </g>
                );
              })}
              {ceiling > 0n && cashSeries.length > 1 && (
                <polyline points={polylinePoints} fill="none" className="insight-cumulative-line" />
              )}
              {ceiling > 0n &&
                cashSeries.map((item, idx) => {
                  const cx = axisLeft + stepX * (idx + 0.5);
                  const absCum = item.cumulativeBig < 0n ? -item.cumulativeBig : item.cumulativeBig;
                  const pct = plotPercent(absCum, ceiling) / 100;
                  const signedPct = item.cumulativeBig < 0n ? -pct : pct;
                  const cy = Math.round((yZero - signedPct * halfSpan) * 10) / 10;
                  return <circle key={`${item.key}-pt`} cx={cx} cy={cy} r="3.5" className="insight-cumulative-point" />;
                })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
