import type { ActivityTotals } from "@/lib/domain/activity-totals";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { changeText, comparedWith, ROUTINE_ONLY, routineScope } from "@/lib/analytics/presentation";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import { Kpis, type Kpi, type KpiSet } from "../shared/ui/kpis";

/** Bulan ini dari laporan Analitik yang sama dengan Beranda; hitungan sepanjang waktu ada di penjelasannya. */
export function activityKpis(report: AnalyticsReport | null, totals: ActivityTotals, currency: string): KpiSet[] {
  const month = report?.summary.find((item) => item.currency === currency) ?? report?.summary[0];
  const overall = totals.currencies.find((item) => item.currency === (month?.currency ?? currency)) ?? totals.currencies[0];
  // Beberapa mata uang tidak dijumlahkan: sebutkan yang dihitung.
  const several = new Set([...totals.currencies, ...report?.summary ?? []].map((item) => item.currency)).size > 1;
  const { expense = 0, income = 0, transfer = 0 } = totals.counts, others = totals.total - expense - income - transfer;
  const all: Kpi[] = overall ? [
    { label: "Masuk sepanjang waktu", value: formatMinor(overall.inMinor, overall.currency, overall.exponent) },
    { label: "Keluar sepanjang waktu", value: formatMinor(overall.outMinor, overall.currency, overall.exponent) },
    { label: "Selisih sepanjang waktu", value: formatSignedMinor(BigInt(overall.inMinor) - BigInt(overall.outMinor), overall.currency, overall.exponent) },
  ] : [];
  const about = [
    `Sepanjang waktu ada ${totals.total} transaksi: ${expense} pengeluaran, ${income} pemasukan, ${transfer} transfer${others > 0 ? `, ${others} lainnya` : ""}.`,
    overall && BigInt(overall.feeMinor) > 0n ? `Keluar sudah termasuk biaya tambahan ${formatMinor(overall.feeMinor, overall.currency, overall.exponent)}.` : "",
    overall ? "Selisih adalah pemasukan dikurangi pengeluaran, bukan perubahan saldo." : "",
  ].filter(Boolean).join(" ");
  const suffix = several ? ` · ${(month ?? overall)!.currency}` : "";
  if (!report || !month) return all[0] ? [{ id: "all", name: "Ringkasan transaksi", suffix, figures: [all[0], ...all.slice(1)], about }] : [];
  const change = report.comparison.currencies.find((item) => item.currency === month.currency)?.spending;
  const compared = changeText(change, report), only = routineScope(report, month.currency).routineOnly;
  const spending = BigInt(month.spendingMinor), net = BigInt(month.netMinor);
  return [{ id: "month", name: "Ringkasan transaksi", suffix, more: all, about, figures: [
    { label: "Belanja bulan ini", value: formatMinor(spending < 0n ? 0n : spending, month.currency, month.exponent), note: compared && `${compared}${only ? `, ${ROUTINE_ONLY}` : ""}`,
      about: `Pengeluaran dan biaya bulan ini, setelah refund.${change?.percentageChangeBps ? ` ${comparedWith(report)}${only ? " Perbandingannya hanya memakai transaksi rutin." : ""}` : ""}` },
    { label: "Pemasukan bulan ini", value: formatMinor(month.incomeMinor, month.currency, month.exponent) },
    { label: "Selisih bulan ini", value: formatSignedMinor(net, month.currency, month.exponent), tone: net < 0n ? "negative" : undefined, about: "Pemasukan dikurangi belanja bulan ini." },
  ] }];
}

export const ActivityKpis = (props: { report: AnalyticsReport | null; totals: ActivityTotals; currency: string }) => <Kpis sets={activityKpis(props.report, props.totals, props.currency)} />;
