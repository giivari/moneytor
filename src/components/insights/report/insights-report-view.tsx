import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { changeText, comparedWith, insightsCurrency, percentageLabel, routineScope, signedMoney } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import { Kpis, type Kpi } from "../../shared/ui/kpis";
import type { InsightsMonthSelection } from "../use-insights-month";
import { clampSpendingMinor } from "../insights-visuals";
import { InsightsPrimary } from "../insights-primary";
import { elapsedDaysInPeriod, InsightsFinancialSuite } from "../insights-cashflow";
import { useMobileViewport } from "../../shared/list/use-mobile-viewport";
import { InsightsReconciliationBridge } from "./reconciliation-bridge";
import { OverviewDetails } from "./overview-details";
import { RoutineRow } from "./routine-scope";
import { SpendingDetails, type InsightsLooks } from "./spending-details";

export function InsightsReportView({
  report,
  trend,
  currency,
  periodKind = "current_month",
  granularity = "auto",
  monthSelection,
  view,
  looks,
  onIncludeNonRoutine,
}: {
  report: AnalyticsReport;
  /** Enam bulan terakhir, untuk grafik saat periodenya hanya satu bulan. */ trend?: AnalyticsReport | null;
  currency: string;
  periodKind?: string;
  granularity?: AnalyticsGranularity;
  monthSelection?: InsightsMonthSelection;
  /** "ringkasan", "arus-kas", atau "rincian"; kosong berarti semuanya. */ view?: string;
  looks?: InsightsLooks;
  /** Pilihan "Sertakan tidak rutin". */ onIncludeNonRoutine?: (include: boolean) => void;
}) {
  const mobile = useMobileViewport();
  const data = insightsCurrency(report, currency);
  const summary = data.summary, scope = routineScope(report, currency, trend);
  if (!summary) {
    return (
      <div className="surface insight-state" role="status">
        Belum ada akun atau portofolio dengan mata uang yang dapat dilaporkan.
      </div>
    );
  }
  const shows = (name: string) => !view || view === name;
  const money = (value: string | bigint) => formatMinor(value, currency, summary.exponent);
  const income = BigInt(summary.incomeMinor), spending = BigInt(summary.spendingMinor), net = BigInt(summary.netMinor);
  const shown = clampSpendingMinor(summary.spendingMinor), refunds = BigInt(summary.refundCount ?? "0");
  const natures = (report.byNature ?? []).filter((row) => row.currency === currency);
  const categoryParents = (report.byCategoryParent ?? []).filter((row) => row.currency === currency);
  const hasNetWorth = Boolean(data.assets && "netWorthMinor" in data.assets && typeof data.assets.netWorthMinor === "string");
  const days = elapsedDaysInPeriod(report);
  const daily: Kpi = { label: "Rata-rata belanja per hari", value: money(BigInt(clampSpendingMinor(data.patternSummary!.spendingMinor)) / days), about: `Belanja dibagi ${days} hari yang sudah berjalan.` };
  const rate: Kpi | null = income > 0n
    ? { label: "Rasio tabungan", value: percentageLabel((((income - spending) * 10000n) / income).toString()), plain: true, tone: spending > income ? "negative" : undefined, about: "Bagian pemasukan yang tidak dibelanjakan." }
    : null;
  const compared = changeText(data.comparison?.spending, report);
  const refundNote = refunds > 0n || spending < 0n ? ` Sudah dikurangi ${refunds > 0n ? `${refunds} refund` : "refund"}${spending < 0n ? ` (bersih ${money(spending)})` : ""}.` : "";

  return (
    <div className="insight-report">
      <Kpis tour="insight-summary" sets={[{
        id: currency, name: "Ringkasan keuangan",
        figures: [
          { label: "Total belanja", value: money(shown), note: compared, about: `Belanja, biaya, dan pajak. ${comparedWith(report)}${refundNote}` },
          { label: "Pemasukan", value: money(income) },
          { label: "Selisih", value: signedMoney(summary.netMinor, currency, summary.exponent), tone: net < 0n ? "negative" : undefined, about: "Pemasukan dikurangi belanja, bukan pertumbuhan total aset." },
          rate ?? daily,
        ],
        more: [
          ...(rate ? [daily] : []),
          ...(data.assets && hasNetWorth ? [{ label: "Kekayaan bersih", value: money(data.assets.netWorthMinor), about: "Saat ini, bukan di akhir periode." }] : []),
          ...(data.assets ? [{ label: "Dana siap pakai", value: money(data.assets.availableMinor), about: "Saat ini, setelah kewajiban." }] : []),
        ],
      }]} />
      {compared && <p className="insight-compared phone-only">Belanja {compared}{report.period.partial ? " (bulan penuh)" : ""}</p>}
      {onIncludeNonRoutine && <RoutineRow scope={scope} onChange={onIncludeNonRoutine} />}
      {!!(data.assets?.unpricedCount || data.investment?.unpricedCount) && (
        <p className="insight-warning" role="note">
          Ada posisi investasi tanpa harga. Total aset diketahui dan nilai pasar belum mencakup semuanya; lengkapi harganya di Investasi.
        </p>
      )}
      {report.context && !report.context.planningReady && (
        <p className="insight-warning" role="note">
          Rencana belum tersedia; konteks kewajiban belum lengkap.
        </p>
      )}
      {summary.activityCount === "0" && <p className="insight-empty">Belum ada transaksi tercatat pada periode ini.</p>}

      {shows("ringkasan") && <>
        <InsightsPrimary
          report={report}
          trend={trend}
          currency={currency}
          exponent={summary.exponent}
          totalMinor={data.patternSummary!.spendingMinor}
          selection={monthSelection}
          categories={data.categories.rows}
          charges={data.charges}
          granularity={granularity}
        />
        <InsightsReconciliationBridge summary={summary} flows={data.flows} currency={currency} exponent={summary.exponent} />
        <details className="surface insight-panel insight-components wide-only">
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
      </>}

      <InsightsFinancialSuite report={report} currency={currency} exponent={summary.exponent} granularity={granularity} view={view} thisMonth={periodKind === "current_month"} />

      {shows("rincian") && <SpendingDetails expenses={data.expenseItems} accounts={data.accounts} totalMinor={summary.spendingMinor} currency={currency} exponent={summary.exponent} looks={looks} />}
    </div>
  );
}
