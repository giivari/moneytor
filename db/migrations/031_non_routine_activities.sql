-- 031: Tanda "Tidak rutin" pada pengeluaran dan pemasukan. Hanya menambah: tidak ada baris, saldo, atau pergerakan buku besar yang berubah.
-- Transaksi bertanda tetap dihitung di saldo dan total; tandanya hanya dipakai saat melihat pola di Analitik.
-- Refund tidak menyimpan tanda sendiri: tandanya mengikuti versi terkini pengeluaran asalnya (view di bawah).

ALTER TABLE financial_activities
  ADD COLUMN non_routine boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT financial_activities_non_routine_kind CHECK (NOT non_routine OR kind IN ('income', 'expense'));

-- Sama dengan definisi di 020, ditambah satu kolom di akhir.
CREATE OR REPLACE VIEW financial_activities_effective AS
SELECT f.id, f.kind, f.base_amount_minor, f.currency_code,
  CASE WHEN f.kind = 'refund' THEN o.source_asset_id ELSE f.source_asset_id END AS source_asset_id,
  f.destination_asset_id,
  CASE WHEN f.kind = 'refund' THEN o.category_id ELSE f.category_id END AS category_id,
  f.category_kind, f.occurred_at, f.note, f.created_at, f.status, f.replaces_activity_id, f.voided_at,
  f.refund_of_activity_id, f.adjustment_reason,
  CASE WHEN f.kind = 'refund' THEN COALESCE(o.non_routine, false) ELSE f.non_routine END AS non_routine
FROM financial_activities f
LEFT JOIN expense_versions ev ON f.kind = 'refund' AND ev.version_id = f.refund_of_activity_id
LEFT JOIN financial_activities o ON o.id = ev.current_id;
