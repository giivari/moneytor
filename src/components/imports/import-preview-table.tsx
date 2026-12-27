"use client";

import { CheckCircle, FileArrowUp, WarningCircle } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import type { ImportPreviewResult, StagedPreviewRow } from "@/lib/imports/types";
import { ListToolbar } from "../shared/list/list-toolbar";
import { BusyLabel } from "../shared/ui/busy-label";
import { SectionHeading } from "../shared/ui/section-heading";
import { IMPORT_KIND_LABELS } from "./import-mapping-panel";

export const IMPORT_PAGE_SIZE = 25;

export type ImportStatusFilter = "all" | "ready" | "duplicate" | "invalid";

function renderRowStatusBadge(row: StagedPreviewRow, checked: boolean) {
  if (row.status === "ready") {
    return (
      <span className="ui-chip" data-tone="positive">
        <CheckCircle size={14} aria-hidden="true" /> Siap diimpor
      </span>
    );
  }
  if (row.status === "duplicate") {
    return (
      <span className="ui-chip" data-tone="warning">
        <WarningCircle size={14} aria-hidden="true" /> {checked ? "Tetap diimpor" : "Duplikat, dilewati"}
      </span>
    );
  }
  return <span className="ui-chip" data-tone="negative">Perlu pemetaan</span>;
}

type ImportPreviewTableProps = {
  preview: ImportPreviewResult;
  visibleRows: StagedPreviewRow[];
  pagedRows: StagedPreviewRow[];
  selectedRows: Set<number>;
  statusFilter: ImportStatusFilter;
  startDate: string;
  endDate: string;
  safePage: number;
  totalPages: number;
  activeSelectedCount: number;
  defaultCurrency: string;
  defaultExponent: number;
  pending: boolean;
  refreshing: boolean;
  onStatusFilterChange: (value: ImportStatusFilter) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onSelectAllVisibleReady: () => void;
  onClearVisibleSelection: () => void;
  onToggleRow: (row: StagedPreviewRow, checked: boolean) => void;
  onCommitSelected: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

export function ImportPreviewTable({
  preview,
  visibleRows,
  pagedRows,
  selectedRows,
  statusFilter,
  startDate,
  endDate,
  safePage,
  totalPages,
  activeSelectedCount,
  defaultCurrency,
  defaultExponent,
  pending,
  refreshing,
  onStatusFilterChange,
  onStartDateChange,
  onEndDateChange,
  onSelectAllVisibleReady,
  onClearVisibleSelection,
  onToggleRow,
  onCommitSelected,
  onPreviousPage,
  onNextPage,
}: ImportPreviewTableProps) {
  return (
    <section className="surface import-section import-list">
      <SectionHeading title="3. Pratinjau dan duplikat" />
      <div className="figures">
        <div>
          <span>Total baris terbaca</span>
          <strong>{preview.summary.totalRows}</strong>
        </div>
        <div>
          <span>Siap diimpor</span>
          <strong>{preview.summary.readyCount}</strong>
        </div>
        <div>
          <span>Duplikat (dilewati)</span>
          <strong>{preview.summary.duplicateCount}</strong>
        </div>
        <div>
          <span>Perlu pemetaan atau tidak valid</span>
          <strong className={preview.summary.invalidCount > 0 ? "pnl-negative" : undefined}>
            {preview.summary.invalidCount + preview.summary.skippedStatusCount}
          </strong>
        </div>
      </div>

      <div className="import-filter-grid">
        <label className="field">
          <span>Filter status baris</span>
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as ImportStatusFilter)}
          >
            <option value="all">Semua baris ({preview.rows.length})</option>
            <option value="ready">Siap diimpor ({preview.summary.readyCount})</option>
            <option value="duplicate">Terdeteksi duplikat ({preview.summary.duplicateCount})</option>
            <option value="invalid">
              Belum valid / dilewati ({preview.summary.invalidCount + preview.summary.skippedStatusCount})
            </option>
          </select>
        </label>
        <label className="field">
          <span>Dari tanggal (opsional)</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => onStartDateChange(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Sampai tanggal (opsional)</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => onEndDateChange(e.target.value)}
          />
        </label>
      </div>

      <div className="import-action-bar">
        <div className="investment-row-actions">
          <button type="button" className="row-action" onClick={onSelectAllVisibleReady}>
            Pilih semua yang siap ({visibleRows.filter((r) => r.status === "ready").length})
          </button>
          <button type="button" className="row-action" onClick={onClearVisibleSelection}>
            Kosongkan pilihan
          </button>
          <span className="record-muted">· {activeSelectedCount} baris dipilih</span>
        </div>
        <button
          type="button"
          className="button-primary"
          disabled={pending || refreshing || activeSelectedCount === 0}
          aria-busy={pending}
          onClick={onCommitSelected}
        >
          <BusyLabel busy={pending} busyText={`Menyimpan ${activeSelectedCount} transaksi...`}><>
              <FileArrowUp size={17} /> Impor {activeSelectedCount} transaksi
            </></BusyLabel>
        </button>
      </div>

      {pagedRows.length === 0 ? (
        <p className="finance-empty-inline">Tidak ada baris yang cocok dengan filter ini.</p>
      ) : (
        <div className="list-rows" role="group" aria-label="Pratinjau baris impor">
          {pagedRows.map((row) => {
            const checked = selectedRows.has(row.rowNumber);
            const disabled = row.status === "invalid" || row.status === "skipped_status" || pending || refreshing;
            const kind = row.kind ? IMPORT_KIND_LABELS[row.kind] : row.rawKind;
            const account = row.kind === "transfer" ? `${row.sourceAccountName} → ${row.destinationAccountName}` : row.sourceAccountName || row.destinationAccountName;
            const context = [row.occurredDay ?? row.rawDate, row.note && kind, account, row.categoryName && `${row.categoryName}${row.willCreateCategory ? " (kategori baru)" : ""}`, `baris ${row.rowNumber}`].filter(Boolean).join(" · ");
            const failed = row.status === "invalid" || row.status === "skipped_status";
            const reason = failed ? row.validationErrors.join(" ") || row.duplicateReason : row.status === "duplicate" ? row.duplicateReason : null;
            return (
              <label className="list-row import-row" key={row.rowNumber} data-disabled={disabled || undefined}>
                <input
                  type="checkbox"
                  className="import-row-checkbox"
                  checked={checked}
                  disabled={disabled}
                  aria-label={`Impor baris ${row.rowNumber}`}
                  onChange={(e) => onToggleRow(row, e.target.checked)}
                />
                <span className="list-copy">
                  <strong className="list-cut" title={row.note || kind}>{row.note || kind}</strong>
                  <small className="list-cut" title={context}>{context}</small>
                </span>
                <span className="wide-only">{renderRowStatusBadge(row, checked)}</span>
                <span className="financial-value financial-amount" data-kind={row.kind ?? undefined}>
                  {row.kind === "expense" ? "−" : row.kind === "income" ? "+" : ""}
                  {row.amountMinor ? formatMinor(row.amountMinor, defaultCurrency, defaultExponent) : row.rawAmount}
                </span>
                {reason && <small className="import-reason" data-tone={failed ? "negative" : undefined}><WarningCircle size={14} aria-hidden="true" /> {reason}</small>}
              </label>
            );
          })}
        </div>
      )}

      {visibleRows.length > IMPORT_PAGE_SIZE && (
        <ListToolbar label="Halaman pratinjau impor">
          <button
            type="button"
            className="row-action"
            disabled={safePage <= 1}
            onClick={onPreviousPage}
          >
            Sebelumnya
          </button>
          <span className="record-muted">
            Halaman {safePage} dari {totalPages} ({visibleRows.length} baris)
          </span>
          <button
            type="button"
            className="row-action"
            disabled={safePage >= totalPages}
            onClick={onNextPage}
          >
            Berikutnya
          </button>
        </ListToolbar>
      )}
    </section>
  );
}
