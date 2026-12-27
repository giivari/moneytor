import type { FinanceActivity } from "./types";

/** Catatan bawaan server untuk selisih saldo sebelum Cocokkan saldo mengirim catatannya sendiri. */
const OLD_BALANCE_NOTES: readonly string[] = ["Rekap sisa dompet (pengeluaran harian tunai)", "Rekap sisa dompet (kelebihan fisik)"];
export const BALANCE_NOTE = "Pencocokan saldo";

/** Catatan untuk dibaca, bukan untuk diisikan ke form: catatan bawaan lama diganti di tampilan saja. */
export function activityNote(note: string | null | undefined): string {
  const text = note?.trim() ?? "";
  return OLD_BALANCE_NOTES.includes(text) ? BALANCE_NOTE : text;
}

/**
 * Judul mutasi di daftar: catatan pengguna, lalu nama aturan otomatisasi, lalu kategori
 * (kategori yang tersimpan adalah subkategori bila dipilih), dan terakhir nama jenis mutasi.
 */
export function activityTitle(item: Pick<FinanceActivity, "note" | "recurringRuleName" | "categoryName">, kindLabel: string): string {
  return activityNote(item.note) || item.recurringRuleName?.trim() || item.categoryName?.trim() || kindLabel;
}
