import {
  activityChargeTotalMinor,
  activityGrossTotalMinor,
  isFlowActivityKind,
} from "@/lib/domain/activity-totals";
import { formatMinor, shortRefCode as formatRefCode } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";

export const ACTIVITY_LABELS: Record<FinanceActivity["kind"], string> = {
  income: "Pemasukan",
  expense: "Pengeluaran",
  transfer: "Transfer",
  borrow: "Pinjam",
  repay: "Bayar kredit",
  refund: "Refund",
  adjustment: "Penyesuaian",
};

/** Pengeluaran tidak berlabel di daftar: itu jenis yang paling umum. */
export const ACTIVITY_KIND_TONES: Record<Exclude<FinanceActivity["kind"], "expense">, "positive" | "info" | "warning" | "neutral"> = {
  income: "positive",
  transfer: "info",
  borrow: "warning",
  repay: "neutral",
  refund: "positive",
  adjustment: "neutral",
};

export const ACTIVITY_STATUS_LABELS: Record<Exclude<FinanceActivity["status"], "posted">, string> = { voided: "Dibatalkan", superseded: "Diubah" };

export const isFlowKind = (kind: FinanceActivity["kind"]) => isFlowActivityKind(kind);

export function totalMinor(item: FinanceActivity) {
  return activityGrossTotalMinor(item).toString();
}

export function feeMinor(item: FinanceActivity) {
  return activityChargeTotalMinor(item).toString();
}

/** Nominal total seperti tampil di daftar dan rincian: masuk hijau "+", keluar merah "−", penyesuaian bertanda tetapi netral, perpindahan antar akun netral. */
export function activityAmount(item: FinanceActivity): { text: string; tone: string } {
  const text = formatMinor(totalMinor(item), item.currency, item.exponent);
  if (item.kind === "income" || item.kind === "refund") return { text: `+${text}`, tone: "pnl-positive" };
  if (item.kind === "adjustment") return { text: `${item.destinationAssetId ? "+" : "−"}${text}`, tone: "" };
  return item.kind === "expense" ? { text: `−${text}`, tone: "pnl-negative" } : { text, tone: "" };
}

/** Biaya yang sudah termasuk di total, atau kosong bila tidak ada. */
export function activityFeeText(item: FinanceActivity): string {
  const fee = feeMinor(item);
  if (fee === "0") return "";
  return `${item.kind === "transfer" ? "admin" : item.kind === "repay" ? "bunga" : "biaya"} ${formatMinor(fee, item.currency, item.exponent)}`;
}

export function activityRoute(item: FinanceActivity): string {
  return [item.sourceName, item.destinationName].filter(Boolean).join(" → ") || "—";
}

export function shortRefCode(id: string) {
  return formatRefCode("MUT", id);
}
