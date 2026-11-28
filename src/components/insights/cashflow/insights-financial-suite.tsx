"use client";

import { useId, useState } from "react";
import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import {
  computeCashflowMetrics,
  computeFinancialHealthRatios,
  elapsedDaysInPeriod,
} from "@/lib/analytics/cashflow-metrics";
import { insightsCurrency } from "@/lib/analytics/presentation";
import { visualTrend } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import { useInsightsViewport } from "../../use-insights-viewport";
import { CashflowTab } from "./cashflow-tab";
import { BillsObligationsCard, CreditFacilityCard } from "./credit-bills-panel";
import { PatternsTab } from "./patterns-tab";
import { RatiosTab } from "./ratios-tab";
import { TopExpensesTable } from "./top-expenses-table";

type DeepTab = "cashflow" | "patterns" | "ratios";

export function InsightsFinancialSuite({
  report,
  currency,
  exponent,
  granularity = "auto",
}: {
  report: AnalyticsReport;
  currency: string;
  exponent: number;
  granularity?: AnalyticsGranularity;
}) {
  const mobile = useInsightsViewport();
  const chartId = useId();
  const [activeTab, setActiveTab] = useState<DeepTab>("cashflow");

  const data = insightsCurrency(report, currency);
  const summary = data.summary;
  if (!summary) return null;

  const money = (val: string | bigint) => formatMinor(val, currency, exponent);

  const daysElapsed = elapsedDaysInPeriod(report);
  const metrics = computeCashflowMetrics({ summary, flows: data.flows, daysElapsed });

  // Credit Facilities (strictly separated from non-credit Bills & Obligations; Automation is a recording method, not a bill)
  const cb = data.creditAndBills;
  const facilities = cb?.facilities ?? [];
  const creditSpend = BigInt(cb?.creditSpendingMinor ?? "0");
  const creditRepay = BigInt(cb?.creditRepaymentMinor ?? "0");
  const currentCycleBills = BigInt(cb?.currentCycleBillsMinor ?? "0");
  const nextCycleBills = BigInt(cb?.nextCycleBillsMinor ?? "0");
  const totalCreditUnpaid = BigInt(cb?.totalCreditUnpaidMinor ?? "0");

  const billCatSpend = BigInt(cb?.billCategorySpendingMinor ?? "0");
  const openObs = cb?.obligations ?? [];
  const settledObsCount = cb?.settledInPeriodCount ?? 0;

  const hasCreditCard =
    facilities.length > 0 ||
    creditSpend > 0n ||
    creditRepay > 0n ||
    totalCreditUnpaid > 0n;

  const hasBillsCard =
    openObs.length > 0 ||
    settledObsCount > 0 ||
    billCatSpend > 0n;

  const hasAnyActivity =
    summary.activityCount !== "0" || facilities.length > 0 || openObs.length > 0 || metrics.invBuy + metrics.invSell > 0n;

  if (!hasAnyActivity) return null;

  const trendData = visualTrend(report, currency, granularity === "day" ? 14 : 12, granularity);
  let runningCumulative = 0n;
  const cashSeries = trendData.intervals.map((row) => {
    const net = BigInt(row.netMinor);
    runningCumulative += net;
    return { ...row, netBig: net, cumulativeBig: runningCumulative };
  });
  const maxAbsFlow = cashSeries.reduce((acc, item) => {
    const absNet = item.netBig < 0n ? -item.netBig : item.netBig;
    const absCum = item.cumulativeBig < 0n ? -item.cumulativeBig : item.cumulativeBig;
    const peak = absNet > absCum ? absNet : absCum;
    return peak > acc ? peak : acc;
  }, 0n);

  const liquidMinor = data.assets ? BigInt(data.assets.liquidMinor) : null;
  const totalAssetsMinor = data.assets ? BigInt(data.assets.totalMinor) : null;
  // Everything still owed on credit accounts (all remaining installments), as computed by the domain.
  const creditDebtMinor =
    data.assets && "liabilitiesMinor" in data.assets && typeof data.assets.liabilitiesMinor === "string"
      ? BigInt(data.assets.liabilitiesMinor)
      : totalCreditUnpaid;
  const netWorthMinor =
    data.assets && "netWorthMinor" in data.assets && typeof data.assets.netWorthMinor === "string"
      ? BigInt(data.assets.netWorthMinor)
      : null;
  const ratios = computeFinancialHealthRatios({
    opIncome: metrics.opIncome,
    dailyBurnMinor: metrics.dailyBurnMinor,
    liquidMinor,
    totalCreditUnpaid,
    currentCycleBills,
    nextCycleBills,
  });

  const granularityLabel =
    trendData.granularity === "day"
      ? "harian"
      : trendData.granularity === "week"
        ? "mingguan"
        : trendData.granularity === "year"
          ? "tahunan"
          : "bulanan";

  return (
    <div className="insight-suite">
      {!mobile && (
        <section className="surface insight-panel insight-deep-dive" aria-label="Analisis arus kas, pola, dan rasio">
          <div className="insight-deep-header">
            <div>
              <h2>Arus Kas &amp; Pola Keuangan</h2>
              <p className="insight-note">Pergerakan saldo kas kumulatif, distribusi hari belanja, dan rasio ketahanan dana.</p>
            </div>
            <div className="insight-seg-tabs" role="tablist" aria-label="Modul analisis keuangan">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cashflow"}
                className="insight-seg-tab"
                data-active={activeTab === "cashflow" ? "true" : "false"}
                onClick={() => setActiveTab("cashflow")}
              >
                Arus Kas Kumulatif
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "patterns"}
                className="insight-seg-tab"
                data-active={activeTab === "patterns" ? "true" : "false"}
                onClick={() => setActiveTab("patterns")}
              >
                Pola Hari &amp; Pemasukan
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ratios"}
                className="insight-seg-tab"
                data-active={activeTab === "ratios" ? "true" : "false"}
                onClick={() => setActiveTab("ratios")}
              >
                Rasio &amp; Burn Rate
              </button>
            </div>
          </div>

          {activeTab === "cashflow" && (
            <CashflowTab
              summary={summary}
              metrics={metrics}
              currency={currency}
              exponent={exponent}
              money={money}
              cashSeries={cashSeries}
              maxAbsFlow={maxAbsFlow}
              granularityLabel={granularityLabel}
              trendData={trendData}
              mobile={mobile}
              chartId={chartId}
            />
          )}

          {activeTab === "patterns" && (
            <PatternsTab
              weekdays={data.weekdays}
              incomeCategories={data.incomeCategories}
              opIncome={metrics.opIncome}
              money={money}
            />
          )}

          {activeTab === "ratios" && (
            <RatiosTab
              summary={summary}
              metrics={metrics}
              ratios={ratios}
              daysElapsed={daysElapsed}
              liquidMinor={liquidMinor}
              totalAssetsMinor={totalAssetsMinor}
              creditDebtMinor={creditDebtMinor}
              netWorthMinor={netWorthMinor}
              money={money}
            />
          )}
        </section>
      )}

      <div className="insight-mid-grid">
        {hasCreditCard && (
          <CreditFacilityCard
            cb={cb}
            opSpending={metrics.displayOpSpending}
            opIncome={metrics.opIncome}
            liquidMinor={liquidMinor}
            ratios={ratios}
            mobile={mobile}
            money={money}
          />
        )}

        {hasBillsCard && <BillsObligationsCard cb={cb} money={money} />}

        <TopExpensesTable expenseItems={data.expenseItems} mobile={mobile} money={money} />
      </div>

      {mobile && (
        <p className="insight-mobile-gatekeep" role="note">
          Tampilan mobile diringkas agar tetap rapi. Buka di layar desktop untuk melihat rincian pola belanja harian, rasio burn rate &amp; runway, serta perbandingan sumber pemasukan.
        </p>
      )}
    </div>
  );
}
