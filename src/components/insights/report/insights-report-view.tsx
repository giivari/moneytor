import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { insightsCurrency, percentageLabel, periodLabel, signedMoney } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import type { InsightsMonthSelection } from "../../use-insights-month";
import type { InsightsSlideSelection } from "../../insights-carousel";
import { clampSpendingMinor } from "../../insights-visuals";
import { InsightsPrimary } from "../../insights-primary";
import { elapsedDaysInPeriod, InsightsFinancialSuite } from "../../insights-cashflow";
import { useInsightsViewport } from "../../use-insights-viewport";
import { ReportMoney } from "./account-mutation-table";
import { InsightsReconciliationBridge } from "./reconciliation-bridge";
import { OverviewDetails } from "./overview-details";
import { ReportSecondarySections } from "./secondary-sections";

export function InsightsReportView({
  report,
  currency,
  periodKind = "current_month",
  granularity = "auto",
  monthSelection,
  slideSelection = { index: 0, select: () => {} },
}: {
  report: AnalyticsReport;
  currency: string;
  periodKind?: string;
  granularity?: AnalyticsGranularity;
  monthSelection?: InsightsMonthSelection;
  slideSelection?: InsightsSlideSelection;
}) {
  const mobile = useInsightsViewport();
  const data = insightsCurrency(report, currency);
  const summary = data.summary;
  if (!summary) {
    return (
      <div className="surface insight-state" role="status">
        Belum ada akun atau portofolio dengan mata uang yang dapat dilaporkan.
      </div>
    );
  }
  const money = (value: string, className = "", level: "summary" | "supporting" = "supporting") => (
    <ReportMoney value={value} currency={currency} exponent={summary.exponent} level={level} className={className} />
  );

  const opIncome = BigInt(summary.incomeMinor);
  const opSpending = BigInt(summary.spendingMinor);
  const clampedSummarySpending = clampSpendingMinor(summary.spendingMinor);
  const clampedOpSpending = BigInt(clampedSummarySpending);
  const refundCount = BigInt(summary.refundCount ?? "0");
  const categoryParents = (report.byCategoryParent ?? []).filter((row) => row.currency === currency);
  const natures = (report.byNature ?? []).filter((row) => row.currency === currency);
  const hasNetWorth = Boolean(
    data.assets && "netWorthMinor" in data.assets && typeof data.assets.netWorthMinor === "string",
  );
  const savingsRateBps = opIncome > 0n ? (((opIncome - opSpending) * 10000n) / opIncome).toString() : null;
  const daysElapsed = elapsedDaysInPeriod(report);
  const dailyBurnMinor = (clampedOpSpending / daysElapsed).toString();
  const hasTrades = Boolean(data.flows && BigInt(data.flows.tradeCount) > 0n);

  return (
    <div className="insight-report">
      <div className="insight-period-heading">
        <div>
          <strong>{periodLabel(report.period)}</strong>
          <span>{currency} · Kalender Asia/Jakarta</span>
        </div>
        <small>
          Dibaca{" "}
          {new Intl.DateTimeFormat("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Jakarta",
          }).format(new Date(report.generatedAt))}{" "}
          WIB
        </small>
      </div>
      {!!(data.assets?.unpricedCount || data.investment?.unpricedCount) && (
        <p className="insight-warning" role="note">
          Ada posisi investasi tanpa harga. Total aset diketahui dan nilai pasar belum mencakup semuanya; rincian ada di Posisi aset &amp; investasi.
        </p>
      )}
      {report.context && !report.context.planningReady && (
        <p className="insight-warning" role="note">
          Rencana belum tersedia; konteks kewajiban belum lengkap.
        </p>
      )}

      <section className="surface insight-panel insight-overview" aria-label="Ringkasan keuangan">
        <div className="insight-main-metrics">
          {(
            [
              ["Pemasukan", "incomeMinor", "income", "positive"],
              ["Total belanja", "spendingMinor", "spending", "negative"],
              ["Net operasional", "netMinor", "net", BigInt(summary.netMinor) < 0n ? "negative" : "positive"],
            ] as const
          ).map(([label, valueKey, compareKey, tone]) => {
            const comparison = data.comparison?.[compareKey];
            const displayVal = valueKey === "spendingMinor" ? clampedSummarySpending : summary[valueKey];
            return (
              <div className="insight-main-metric" key={valueKey}>
                <span>{label}</span>
                <strong>{money(displayVal, `insight-${tone}`, "summary")}</strong>
                <small>
                  {comparison ? (
                    <>
                      {signedMoney(comparison.differenceMinor, currency, summary.exponent)}{" "}
                      <span>({percentageLabel(comparison.percentageChangeBps, true)})</span>
                    </>
                  ) : (
                    "—"
                  )}
                  <span className="insight-comparison-label"> · vs periode lalu</span>
                  {valueKey === "spendingMinor" && (opSpending < 0n || refundCount > 0n) && (
                    <span>
                      {" · "}
                      {refundCount > 0n ? `Refund ${summary.refundCount}x` : "Refund"}
                      {opSpending < 0n ? ` (bersih ${formatMinor(summary.spendingMinor, currency, summary.exponent)})` : ""}
                    </span>
                  )}
                </small>
              </div>
            );
          })}
          <div className="insight-main-metric">
            <span>{savingsRateBps !== null ? "Rasio tabungan" : "Rata-rata harian"}</span>
            <strong
              className={
                savingsRateBps === null
                  ? ""
                  : BigInt(savingsRateBps) < 0n
                    ? "insight-negative"
                    : "insight-positive"
              }
            >
              {savingsRateBps !== null ? percentageLabel(savingsRateBps, true) : money(dailyBurnMinor, "", "summary")}
            </strong>
            <small>
              {savingsRateBps !== null ? (
                <>Belanja rata-rata {formatMinor(dailyBurnMinor, currency, summary.exponent)}/hari</>
              ) : (
                <>
                  {summary.expenseCount}x pengeluaran dalam {daysElapsed.toString()} hari
                </>
              )}
            </small>
          </div>
        </div>
        {data.assets && (
          <dl className="insight-asset-snapshot-grid" aria-label="Ringkasan kekayaan bersih dan dana siap pakai">
            {hasNetWorth && (
              <div>
                <dt>Kekayaan bersih</dt>
                <dd>{money(data.assets.netWorthMinor)}</dd>
              </div>
            )}
            <div>
              <dt>Dana siap pakai</dt>
              <dd>{money(data.assets.availableMinor)}</dd>
            </div>
          </dl>
        )}

        <div className="insight-overview-foot">
          {(report.period.partial || report.comparison.partialComparison) && (
            <span className="insight-live-pill" role="note">
              <i className="insight-status-dot" aria-hidden="true" />
              {report.period.partial ? "Periode berjalan" : "Pembanding parsial"}
            </span>
          )}
          <details className="insight-inline-detail insight-summary-detail">
            <summary>Rincian komponen &amp; perbandingan</summary>
            <OverviewDetails
              report={report}
              data={data}
              summary={summary}
              currency={currency}
              periodKind={periodKind}
              mobile={mobile}
              categoryParents={categoryParents}
              natures={natures}
            />
          </details>
        </div>
        {summary.activityCount === "0" && (
          <p className="insight-empty">
            Belum ada transaksi tercatat pada periode ini. Konteks aset dan investasi tetap ditampilkan jika tersedia.
          </p>
        )}
      </section>

      <InsightsReconciliationBridge
        summary={summary}
        flows={data.flows}
        currency={currency}
        exponent={summary.exponent}
      />

      <InsightsPrimary
        report={report}
        currency={currency}
        exponent={summary.exponent}
        selection={monthSelection}
        slides={slideSelection}
        categories={data.categories.rows}
        charges={data.charges}
        granularity={granularity}
      />

      <InsightsFinancialSuite report={report} currency={currency} exponent={summary.exponent} granularity={granularity} />

      <ReportSecondarySections
        report={report}
        data={data}
        summary={summary}
        currency={currency}
        hasNetWorth={hasNetWorth}
        hasTrades={hasTrades}
      />
    </div>
  );
}
