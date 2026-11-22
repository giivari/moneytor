import type { FinanceActivity } from "./types";

/**
 * Judul mutasi di daftar: catatan pengguna, lalu nama aturan otomatisasi, lalu kategori
 * (kategori yang tersimpan adalah subkategori bila dipilih), dan terakhir nama jenis mutasi.
 */
export function activityTitle(item: Pick<FinanceActivity, "note" | "recurringRuleName" | "categoryName">, kindLabel: string): string {
  return item.note?.trim() || item.recurringRuleName?.trim() || item.categoryName?.trim() || kindLabel;
}
