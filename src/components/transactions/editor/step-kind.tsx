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

const ALL_KINDS: readonly AnyActivityKind[] = [
  "expense",
  "income",
  "transfer",
  "borrow",
  "repay",
  "refund",
  "adjustment",
];

type StepKindProps = {
  kind: AnyActivityKind;
  splitEnabled: boolean;
  allowedKinds?: readonly AnyActivityKind[];
  onSelectKind: (item: AnyActivityKind) => void;
  onSelectSplitBill: () => void;
};

export function StepKind({ kind, splitEnabled, allowedKinds, onSelectKind, onSelectSplitBill }: StepKindProps) {
  const kinds = allowedKinds && allowedKinds.length > 0 ? allowedKinds : ALL_KINDS;
  return (
    <div className="field">
      <span>Jenis transaksi</span>
      <div className="segmented" role="group" aria-label="Jenis transaksi">
        {kinds.map((item) => (
          <button
            type="button"
            key={item}
            className={kind === item && !(item === "expense" && splitEnabled) ? "selected" : ""}
            onClick={() => onSelectKind(item)}
          >
            {KIND_LABELS[item]}
          </button>
        ))}
        {kinds.includes("expense") && (
          <button
            type="button"
            className={kind === "expense" && splitEnabled ? "selected" : ""}
            onClick={onSelectSplitBill}
          >
            Split Bill
          </button>
        )}
      </div>
    </div>
  );
}
