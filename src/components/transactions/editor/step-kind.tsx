"use client";

import type { AnyActivityKind } from "@/lib/finance/types";

export const KIND_LABELS: Record<AnyActivityKind, string> = {
  expense: "Pengeluaran",
  income: "Pemasukan",
  transfer: "Transfer",
  borrow: "Pinjam",
  repay: "Lunas",
  refund: "Refund",
  adjustment: "Koreksi",
};

type StepKindProps = {
  kind: AnyActivityKind;
  splitEnabled: boolean;
  onSelectKind: (item: AnyActivityKind) => void;
  onSelectSplitBill: () => void;
};

export function StepKind({ kind, splitEnabled, onSelectKind, onSelectSplitBill }: StepKindProps) {
  return (
    <div className="field">
      <span>Jenis transaksi</span>
      <div className="segmented" role="group" aria-label="Jenis transaksi">
        {(["expense", "income", "transfer", "borrow", "repay", "refund", "adjustment"] as const).map((item) => (
          <button
            type="button"
            key={item}
            className={kind === item && !(item === "expense" && splitEnabled) ? "selected" : ""}
            onClick={() => onSelectKind(item)}
          >
            {KIND_LABELS[item]}
          </button>
        ))}
        <button
          type="button"
          className={kind === "expense" && splitEnabled ? "selected" : ""}
          onClick={onSelectSplitBill}
        >
          Split Bill
        </button>
      </div>
    </div>
  );
}
