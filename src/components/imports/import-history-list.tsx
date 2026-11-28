"use client";

import type { ImportBatchSummary } from "@/lib/imports/types";
import { FinancialDataTable } from "../shared/list/financial-data-table";
import { SectionHeading } from "../shared/ui/section-heading";

export function ImportHistoryList({ batches }: { batches: ImportBatchSummary[] }) {
  return (
    <section className="surface import-section">
      <SectionHeading title="Riwayat & Jejak Impor (Traceability)" eyebrow="AUDIT BATCH IMPOR" />
      {batches.length === 0 ? (
        <p className="finance-hint">Belum ada riwayat batch impor yang disimpan.</p>
      ) : (
        <FinancialDataTable
          label="Riwayat batch impor"
          records={batches}
          identity={(b) => b.id}
          columns={[
            {
              key: "createdAt",
              heading: "Waktu Impor",
              render: (b) => (
                <time dateTime={b.createdAt}>
                  {new Date(b.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
                </time>
              ),
            },
            {
              key: "file",
              heading: "File & Sheet",
              render: (b) => (
                <>
                  <strong>{b.fileName}</strong>
                  <small>
                    {b.sourceFormat.toUpperCase()}
                    {b.sheetName ? ` · Sheet: ${b.sheetName}` : ""}
                  </small>
                </>
              ),
            },
            {
              key: "imported",
              heading: "Diimpor",
              numeric: true,
              render: (b) => <strong className="pnl-positive">{b.importedCount} baris</strong>,
            },
            {
              key: "skipped",
              heading: "Dilewati",
              numeric: true,
              render: (b) => <span className="record-muted">{b.skippedCount} baris</span>,
            },
            {
              key: "categories",
              heading: "Kategori Baru",
              numeric: true,
              render: (b) => <span>{b.createdCategoriesCount}</span>,
            },
          ]}
          compact={(b) => (
            <div className="import-compact-row">
              <div className="import-compact-body">
                <div className="import-compact-top">
                  <strong>{b.fileName}</strong>
                  <strong className="pnl-positive">{b.importedCount} diimpor</strong>
                </div>
                <div className="import-compact-meta">
                  <span>
                    {new Date(b.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB ·{" "}
                    {b.sourceFormat.toUpperCase()}
                    {b.sheetName ? ` (${b.sheetName})` : ""} · {b.skippedCount} dilewati
                  </span>
                </div>
              </div>
            </div>
          )}
        />
      )}
    </section>
  );
}
