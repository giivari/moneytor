"use client";

import { FileCsv, FileXls } from "@phosphor-icons/react";
import type { ImportBatchSummary } from "@/lib/imports/types";
import { Mark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { SectionHeading } from "../shared/ui/section-heading";

export function ImportHistoryList({ batches }: { batches: ImportBatchSummary[] }) {
  return (
    <section className="surface import-section import-list">
      <SectionHeading title="Riwayat impor" />
      {batches.length === 0 ? (
        <p className="finance-empty-inline">Belum ada riwayat impor.</p>
      ) : (
        <div className="list-rows">
          {batches.map((batch) => {
            const Icon = batch.sourceFormat === "csv" ? FileCsv : FileXls;
            const context = [
              `${new Date(batch.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB`,
              batch.sheetName && `Sheet ${batch.sheetName}`,
              batch.createdCategoriesCount > 0 && `${batch.createdCategoriesCount} kategori baru`,
            ].filter(Boolean).join(" · ");
            return (
              <div className="list-row import-batch" key={batch.id}>
                <Mark><Icon size={ICON_SM} aria-hidden="true" /></Mark>
                <span className="list-copy">
                  <strong className="list-cut" title={batch.fileName}>{batch.fileName}</strong>
                  <small className="list-cut" title={context}>{context}</small>
                </span>
                <span className="import-count"><strong>{batch.importedCount} diimpor</strong><small>{batch.skippedCount} dilewati</small></span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
