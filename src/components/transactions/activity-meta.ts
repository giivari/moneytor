import {
  activityChargeTotalMinor,
  activityGrossTotalMinor,
  isFlowActivityKind,
} from "@/lib/domain/activity-totals";
import { shortRefCode as formatRefCode } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";

export const ACTIVITY_LABELS: Record<FinanceActivity["kind"], string> = {
  income: "Pemasukan",
  expense: "Pengeluaran",
  transfer: "Transfer / Top-Up",
  borrow: "Pinjam",
  repay: "Bayar Kredit",
  refund: "Refund",
  adjustment: "Koreksi",
};

export const ACTIVITY_KIND_TONES: Record<
  FinanceActivity["kind"],
  "positive" | "negative" | "info" | "warning" | "neutral"
> = {
  income: "positive",
  expense: "negative",
  transfer: "info",
  borrow: "warning",
  repay: "positive",
  refund: "positive",
  adjustment: "neutral",
};

export const isFlowKind = (kind: FinanceActivity["kind"]) => isFlowActivityKind(kind);

export function totalMinor(item: FinanceActivity) {
  return activityGrossTotalMinor(item).toString();
}

export function feeMinor(item: FinanceActivity) {
  return activityChargeTotalMinor(item).toString();
}

export function shortRefCode(id: string) {
  return formatRefCode("MUT", id);
}
