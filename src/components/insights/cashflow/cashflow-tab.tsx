"use client";

import type { CashflowMetrics } from "@/lib/analytics/cashflow-metrics";
import type { FinancialMeasures } from "@/lib/analytics/types";
import { compactAxisMoney, plotPercent, signedMoney } from "@/lib/analytics/presentation";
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

  const svgWidth = mobile ? 360 : Math.max(920, cashSeries.length * 76 + 96);
  const yZero = 100;
  const halfSpan = 64;
  const stepX = (svgWidth - 80) / Math.max(1, cashSeries.length);
  const polylinePoints = cashSeries
    .map((item, idx) => {
      const cx = 68 + stepX * (idx + 0.5);
      const ratio = maxAbsFlow > 0n ? Number((item.cumulativeBig * 1000n) / maxAbsFlow) / 1000 : 0;
      const cy = Math.round((yZero - ratio * halfSpan) * 10) / 10;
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
          <svg
            className="insight-fit-chart insight-cashflow-svg"
            viewBox={`0 0 ${svgWidth} 204`}
            role="img"
            aria-labelledby={`${chartId}-cf-title`}
          >
            <title id={`${chartId}-cf-title`}>
              {`Grafik arus kas bersih dan saldo kas kumulatif ${granularityLabel}.`}
            </title>
            <line x1="64" x2={svgWidth - 10} y1={yZero - halfSpan} y2={yZero - halfSpan} className="insight-gridline" />
            <line x1="64" x2={svgWidth - 10} y1={yZero} y2={yZero} className="insight-zero-line" />
            <line x1="64" x2={svgWidth - 10} y1={yZero + halfSpan} y2={yZero + halfSpan} className="insight-gridline" />
            <text x="58" y={yZero - halfSpan + 4} textAnchor="end" className="insight-axis">
              {maxAbsFlow > 0n ? `+${compactAxisMoney(maxAbsFlow, currency, exponent)}` : money(0n)}
            </text>
            <text x="58" y={yZero + 4} textAnchor="end" className="insight-axis">
              {money(0n)}
            </text>
            <text x="58" y={yZero + halfSpan + 4} textAnchor="end" className="insight-axis">
              {maxAbsFlow > 0n ? `−${compactAxisMoney(maxAbsFlow, currency, exponent)}` : money(0n)}
            </text>
            {cashSeries.map((item, idx) => {
              const cx = 68 + stepX * (idx + 0.5);
              const barWidth = Math.min(22, Math.max(8, stepX * 0.42));
              const absNet = item.netBig < 0n ? -item.netBig : item.netBig;
              const barHeight = maxAbsFlow > 0n ? (plotPercent(absNet, maxAbsFlow) / 100) * halfSpan : 0;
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
                  <text x={cx} y={yZero + halfSpan + 22} textAnchor="middle" className="insight-axis">
                    {axisLabel}
                  </text>
                </g>
              );
            })}
            {maxAbsFlow > 0n && cashSeries.length > 1 && (
              <polyline points={polylinePoints} fill="none" className="insight-cumulative-line" />
            )}
            {maxAbsFlow > 0n &&
              cashSeries.map((item, idx) => {
                const cx = 68 + stepX * (idx + 0.5);
                const ratio = Number((item.cumulativeBig * 1000n) / maxAbsFlow) / 1000;
                const cy = Math.round((yZero - ratio * halfSpan) * 10) / 10;
                return <circle key={`${item.key}-pt`} cx={cx} cy={cy} r="3.5" className="insight-cumulative-point" />;
              })}
          </svg>
        </div>
      )}
    </div>
  );
}
