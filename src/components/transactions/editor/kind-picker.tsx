"use client";

import type { AnyActivityKind } from "@/lib/finance/types";

const MAIN: readonly AnyActivityKind[] = ["expense", "income", "transfer"];
const OTHERS: readonly AnyActivityKind[] = ["borrow", "repay", "refund", "adjustment"];
const LABELS: Record<AnyActivityKind, string> = {
  expense: "Pengeluaran",
  income: "Pemasukan",
  transfer: "Transfer",
  borrow: "Pinjam uang",
  repay: "Bayar utang",
  refund: "Refund",
  adjustment: "Penyesuaian saldo",
};

type KindPickerProps = {
  kind: AnyActivityKind;
  allowedKinds?: readonly AnyActivityKind[];
  onSelectKind: (item: AnyActivityKind) => void;
};

/** Tiga jenis utama sebagai tombol; sisanya di dropdown "Lainnya". */
export function KindPicker({ kind, allowedKinds, onSelectKind }: KindPickerProps) {
  const allowed = (item: AnyActivityKind) => !allowedKinds?.length || allowedKinds.includes(item);
  const others = OTHERS.filter(allowed);
  const isOther = others.includes(kind);
  return (
    <div className="entry-kinds" role="group" aria-label="Jenis transaksi">
      {MAIN.filter(allowed).map((item) => (
        <button type="button" key={item} aria-pressed={kind === item} onClick={() => onSelectKind(item)}>{LABELS[item]}</button>
      ))}
      {others.length > 0 && (
        <select aria-label="Jenis lainnya" data-selected={isOther || undefined} value={isOther ? kind : ""}
          onChange={(event) => onSelectKind(event.target.value as AnyActivityKind)}>
          <option value="" disabled hidden>Lainnya</option>
          {others.map((item) => <option key={item} value={item}>{LABELS[item]}</option>)}
        </select>
      )}
    </div>
  );
}
