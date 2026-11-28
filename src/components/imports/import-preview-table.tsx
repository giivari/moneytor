"use client";

import { CheckCircle, FileArrowUp, WarningCircle } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import type { ImportPreviewResult, StagedPreviewRow } from "@/lib/imports/types";
import { FinancialDataTable } from "../shared/list/financial-data-table";
import { ListToolbar } from "../shared/list/list-toolbar";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { SectionHeading } from "../shared/ui/section-heading";
import { IMPORT_KIND_LABELS } from "./import-mapping-panel";

export const IMPORT_PAGE_SIZE = 25;

export type ImportStatusFilter = "all" | "ready" | "duplicate" | "invalid";

function renderRowStatusBadge(row: StagedPreviewRow, checked: boolean) {
  if (row.status === "ready") {
    return (
      <span className="automation-status posted">
        <CheckCircle size={14} aria-hidden="true" /> Siap diimpor
      </span>
    );
  }
  if (row.status === "duplicate") {
    return (
      <span className="automation-status pending_confirmation">
        <WarningCircle size={14} aria-hidden="true" /> {checked ? "Diimpor (Override)" : "Lewati (Duplikat)"}
      </span>
    );
  }
  return <span className="automation-status" data-financial-state="source_voided">Perlu pemetaan</span>;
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
    <section className="surface import-section">
      <SectionHeading title="3. Pratinjau Baris & Deteksi Duplikat" eyebrow="TINJAUAN SEBELUM COMMIT" />
      <div className="summary-strip import-summary-strip">
        <div>
          <span>Total baris terbaca</span>
          <strong>{preview.summary.totalRows}</strong>
        </div>
        <div>
          <span>Siap diimpor (Baru)</span>
          <strong className="pnl-positive">{preview.summary.readyCount}</strong>
        </div>
        <div>
          <span>Terdeteksi duplikat (Default: Lewati)</span>
          <strong className="investment-warning">{preview.summary.duplicateCount}</strong>
        </div>
        <div>
          <span>Perlu pemetaan / tidak valid</span>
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
          {pending ? (
            <LoadingIndicator>Menyimpan {activeSelectedCount} transaksi...</LoadingIndicator>
          ) : (
            <>
              <FileArrowUp size={17} /> Simpan &amp; Impor {activeSelectedCount} Transaksi
            </>
          )}
        </button>
      </div>

      {pagedRows.length === 0 ? (
        <p className="finance-empty-inline">Tidak ada baris yang cocok dengan filter ini.</p>
      ) : (
        <FinancialDataTable
          label="Pratinjau baris impor transaksi"
          records={pagedRows}
          identity={(row) => String(row.rowNumber)}
          rowAction={{
            onActivate: (row) => onToggleRow(row, !selectedRows.has(row.rowNumber)),
            disabled: pending || refreshing,
          }}
          columns={[
            {
              key: "select",
              heading: "Pilih",
              render: (row) => {
                const checked = selectedRows.has(row.rowNumber);
                const disabled = row.status === "invalid" || row.status === "skipped_status" || pending || refreshing;
                return (
                  <input
                    type="checkbox"
                    className="import-row-checkbox"
                    checked={checked}
                    disabled={disabled}
                    aria-label={`Impor baris ${row.rowNumber}`}
                    onChange={(e) => onToggleRow(row, e.target.checked)}
                  />
                );
              },
            },
            {
              key: "row",
              heading: "Baris",
              render: (row) => <span className="record-muted">#{row.rowNumber}</span>,
            },
            {
              key: "date",
              heading: "Tanggal",
              render: (row) => <time dateTime={row.occurredAt ?? undefined}>{row.occurredDay ?? row.rawDate}</time>,
            },
            {
              key: "activity",
              heading: "Catatan & Jenis",
              render: (row) => (
                <>
                  <strong>{row.note || (row.kind ? IMPORT_KIND_LABELS[row.kind] : row.rawKind)}</strong>
                  <small data-kind={row.kind ?? undefined}>{row.kind ? IMPORT_KIND_LABELS[row.kind] : row.rawKind}</small>
                </>
              ),
            },
            {
              key: "account",
              heading: "Akun & Kategori",
              render: (row) => (
                <>
                  <strong>
                    {row.kind === "transfer"
                      ? `${row.sourceAccountName} → ${row.destinationAccountName}`
                      : row.sourceAccountName || row.destinationAccountName || "—"}
                  </strong>
                  {row.categoryName && (
                    <small>
                      {row.categoryName}
                      {row.willCreateCategory ? " (+ Kategori baru)" : ""}
                    </small>
                  )}
                </>
              ),
            },
            {
              key: "amount",
              heading: "Nominal",
              numeric: true,
              render: (row) => (
                <strong className="financial-value financial-value--row" data-kind={row.kind ?? undefined}>
                  {row.kind === "expense" ? "−" : row.kind === "income" ? "+" : ""}
                  {row.amountMinor ? formatMinor(row.amountMinor, defaultCurrency, defaultExponent) : row.rawAmount}
                </strong>
              ),
            },
            {
              key: "status",
              heading: "Status & Deteksi",
              render: (row) => {
                const checked = selectedRows.has(row.rowNumber);
                return (
                  <div className="import-status-cell">
                    {renderRowStatusBadge(row, checked)}
                    {row.status === "duplicate" && row.duplicateReason && <small>{row.duplicateReason}</small>}
                    {(row.status === "invalid" || row.status === "skipped_status") && (
                      <small className="pnl-negative">
                        {row.validationErrors.join(" ") || row.duplicateReason}
                      </small>
                    )}
                  </div>
                );
              },
            },
          ]}
          compact={(row) => {
            const checked = selectedRows.has(row.rowNumber);
            const disabled = row.status === "invalid" || row.status === "skipped_status" || pending || refreshing;
            return (
              <div
                className="import-compact-row"
                data-selected={checked}
                onClick={(e) => {
                  if (!disabled && !(e.target as HTMLElement).closest("input")) {
                    onToggleRow(row, !checked);
                  }
                }}
              >
                <input
                  type="checkbox"
                  className="import-row-checkbox"
                  checked={checked}
                  disabled={disabled}
                  aria-label={`Impor baris ${row.rowNumber}`}
                  onChange={(e) => onToggleRow(row, e.target.checked)}
                />
                <div className="import-compact-body">
                  <div className="import-compact-top">
                    <strong>{row.note || (row.kind ? IMPORT_KIND_LABELS[row.kind] : row.rawKind)}</strong>
                    <strong className="financial-value" data-kind={row.kind ?? undefined}>
                      {row.kind === "expense" ? "−" : row.kind === "income" ? "+" : ""}
                      {row.amountMinor ? formatMinor(row.amountMinor, defaultCurrency, defaultExponent) : row.rawAmount}
                    </strong>
                  </div>
                  <div className="import-compact-meta">
                    <span>
                      #{row.rowNumber} · {row.occurredDay ?? row.rawDate} ·{" "}
                      {row.kind === "transfer"
                        ? `${row.sourceAccountName} → ${row.destinationAccountName}`
                        : row.sourceAccountName || row.destinationAccountName}
                      {row.categoryName ? ` · ${row.categoryName}` : ""}
                    </span>
                  </div>
                  <div className="import-compact-status">
                    {renderRowStatusBadge(row, checked)}
                    {row.status === "duplicate" && row.duplicateReason && <small>{row.duplicateReason}</small>}
                    {(row.status === "invalid" || row.status === "skipped_status") && (
                      <small className="pnl-negative">
                        {row.validationErrors.join(" ") || row.duplicateReason}
                      </small>
                    )}
                  </div>
                </div>
              </div>
            );
          }}
        />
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
