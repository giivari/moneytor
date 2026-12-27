"use client";

import { useId, useState } from "react";
import { Info } from "@phosphor-icons/react";
import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import {
  computeCashflowMetrics,
  computeFinancialHealthRatios,
  elapsedDaysInPeriod,
} from "@/lib/analytics/cashflow-metrics";
import { jakartaDay } from "@/lib/analytics/periods";
import { insightsCurrency } from "@/lib/analytics/presentation";
import { visualTrend } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import { useMobileViewport } from "../../shared/list/use-mobile-viewport";
import { CashflowTab } from "./cashflow-tab";
import { ICON_SM } from "../../shared/ui/icon-size";
import { BillsSummary, CreditCardSummary } from "./credit-bills-panel";
import { PatternsTab } from "./patterns-tab";
import { RatiosTab } from "./ratios-tab";

type DeepTab = "cashflow" | "patterns" | "ratios";

export function InsightsFinancialSuite({
  report,
  currency,
  exponent,
  granularity = "auto",
  view,
  thisMonth = false,
}: {
  report: AnalyticsReport;
  currency: string;
  exponent: number;
  granularity?: AnalyticsGranularity;
  /** Tampilan Analitik; kosong berarti semuanya. */ view?: string;
  /** Periodenya bulan berjalan. */ thisMonth?: boolean;
}) {
  const mobile = useMobileViewport();
  const chartId = useId();
  const [activeTab, setActiveTab] = useState<DeepTab>("cashflow");
  const [explained, setExplained] = useState(false);

  const data = insightsCurrency(report, currency);
  const summary = data.summary;
  if (!summary || (view && view !== "arus-kas")) return null;

  const money = (val: string | bigint) => formatMinor(val, currency, exponent);

  const daysElapsed = elapsedDaysInPeriod(report);
  const metrics = computeCashflowMetrics({ summary, flows: data.flows, daysElapsed });
  // Rata-rata dan laju belanja mengikuti pola; rasio tabungan dan angka lainnya tetap dari total sebenarnya.
  const pace = computeCashflowMetrics({ summary: data.patternSummary!, daysElapsed });

  // Credit Facilities (strictly separated from non-credit Bills & Obligations; Automation is a recording method, not a bill)
  const cb = data.creditAndBills;
  const facilities = cb?.facilities ?? [];
  const creditSpend = BigInt(cb?.creditSpendingMinor ?? "0");
  const creditRepay = BigInt(cb?.creditRepaymentMinor ?? "0");
  const currentCycleBills = BigInt(cb?.currentCycleBillsMinor ?? "0");
  const nextCycleBills = BigInt(cb?.nextCycleBillsMinor ?? "0");
  const totalCreditUnpaid = BigInt(cb?.totalCreditUnpaidMinor ?? "0");

  const openObs = cb?.obligations ?? [];
  const settledObsCount = cb?.settledInPeriodCount ?? 0;

  const hasCreditCard =
    facilities.length > 0 ||
    creditSpend > 0n ||
    creditRepay > 0n ||
    totalCreditUnpaid > 0n;

  const hasBillsCard = openObs.length > 0 || settledObsCount > 0;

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
    dailyBurnMinor: pace.dailyBurnMinor,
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
        <section className="surface insight-panel insight-deep-dive" aria-label="Arus kas, pola hari, dan rasio">
          <div className="insight-deep-header">
            <div className="insight-title">
              <h2>Arus kas</h2>
              <button type="button" className="info-button" aria-label="Penjelasan arus kas" title="Penjelasan arus kas" aria-expanded={explained} aria-controls={`${chartId}-about`} onClick={() => setExplained(!explained)}><Info size={ICON_SM} aria-hidden="true" /></button>
            </div>
            <div className="segmented" role="tablist" aria-label="Modul analisis keuangan">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cashflow"}
                onClick={() => setActiveTab("cashflow")}
              >
                Arus kas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "patterns"}
                onClick={() => setActiveTab("patterns")}
              >
                Pola hari
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ratios"}
                onClick={() => setActiveTab("ratios")}
              >
                Rasio
              </button>
            </div>
          </div>

          <p id={`${chartId}-about`} className="insight-note" hidden={!explained}>
            Batang: uang masuk dikurangi uang keluar tiap waktu. Garis: jumlah berjalannya sejak awal periode. &ldquo;Pola hari&rdquo; membagi belanja menurut hari, dan &ldquo;Rasio&rdquo; membandingkannya dengan pemasukan dan dana.
          </p>

          {activeTab === "cashflow" && (
            <CashflowTab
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
              opIncome={pace.opIncome}
              money={money}
            />
          )}

          {activeTab === "ratios" && (
            <RatiosTab
              metrics={metrics}
              pace={pace}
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

      {(hasCreditCard || hasBillsCard) && <div className="insight-two">
        {hasCreditCard && <CreditCardSummary cb={cb} spendingMinor={metrics.displayOpSpending} incomeMinor={metrics.opIncome} ratios={ratios} thisMonth={thisMonth} money={money} />}
        {cb && hasBillsCard && <BillsSummary cb={cb} today={jakartaDay(new Date(report.generatedAt))} money={money} />}
      </div>}
    </div>
  );
}
