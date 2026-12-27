"use client";

import { activityTitle } from "@/lib/finance/activity-title";
import { formatMinor } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { ACTIVITY_LABELS, feeMinor, totalMinor } from "./activity-meta";

type ActivityTableProps = {
  items: FinanceActivity[];
  loading: boolean;
  pageNumber: number;
  hasNext: boolean;
  /** Teks saat tidak ada baris dan tidak sedang memuat. */
  emptyText?: string;
  timeMode?: "occurred" | "created";
  onPrevious: () => void;
  onNext: () => void;
  onOpenDetails: (item: FinanceActivity, trigger: HTMLElement) => void;
};

function formatCompactTimestamp(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
}

export function ActivityTable({
  items,
  loading,
  pageNumber,
  hasNext,
  emptyText = "Tidak ada transaksi pada filter ini.",
  timeMode = "occurred",
  onPrevious,
  onNext,
  onOpenDetails,
}: ActivityTableProps) {
  return (
    <>
      {/* Desktop Adaptive Table (Zero Horizontal Scroll, Single-Line Locked) */}
      <div className="mutasi-table-wrapper mutasi-table-desktop" data-activity-list aria-busy={loading}>
        <table className="mutasi-table">
          <thead>
            <tr>
              <th className="mutasi-col-date">{timeMode === "created" ? "Waktu input" : "Tanggal"}</th>
              <th className="mutasi-col-kind">Jenis</th>
              <th className="mutasi-col-route">Akun Sumber → Tujuan</th>
              <th className="mutasi-col-category mutasi-col-secondary">Kategori</th>
              <th className="mutasi-col-note">Catatan / Keterangan</th>
              <th className="mutasi-col-fee mutasi-col-secondary mutasi-text-right">Biaya Admin</th>
              <th className="mutasi-col-total mutasi-text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {!items.length ? (
              <tr>
                <td colSpan={7} className="mutasi-empty-state">
                  {loading ? "Memuat transaksi…" : emptyText}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const displayAt = timeMode === "created" ? (item.createdAt ?? item.occurredAt) : item.occurredAt;
                const d = new Date(displayAt);
                const dateStr = d.toLocaleDateString("id-ID", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  timeZone: "Asia/Jakarta",
                });
                const timeStr = d.toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Asia/Jakarta",
                });
                const timeTitle =
                  timeMode === "created"
                    ? `Waktu transaksi: ${formatCompactTimestamp(item.occurredAt)}`
                    : item.createdAt
                      ? `Dicatat pada: ${formatCompactTimestamp(item.createdAt)}`
                      : undefined;
                const feeBig = BigInt(feeMinor(item));
                const isVoided = item.status === "voided";
                const title = activityTitle(item, ACTIVITY_LABELS[item.kind]);
                const routeText =
                  item.sourceName && item.destinationName
                    ? `${item.sourceName} → ${item.destinationName}`
                    : item.sourceName || item.destinationName || "—";

                return (
                  <tr
                    key={item.id}
                    data-activity-id={item.id}
                    data-voided={isVoided}
                    onClick={(e) => onOpenDetails(item, e.currentTarget)}
                    title="Klik untuk membuka rincian transaksi"
                  >
                    <td className="mutasi-col-date">
                      <div className="mutasi-cell-inline" title={timeTitle}>
                        <strong className="mutasi-date-main">{dateStr}</strong>
                        <span className="mutasi-time-inline">{timeStr}</span>
                      </div>
                    </td>
                    <td className="mutasi-col-kind">
                      <span className={`mutasi-badge mutasi-badge--${item.kind}`}>
                        {ACTIVITY_LABELS[item.kind]}
                      </span>
                    </td>
                    <td className="mutasi-col-route">
                      <div className="mutasi-truncate" title={routeText}>
                        {item.sourceName || "—"}
                        {item.destinationName && (
                          <span className="mutasi-route-dest"> → {item.destinationName}</span>
                        )}
                      </div>
                    </td>
                    <td className="mutasi-col-category mutasi-col-secondary">
                      <div className="mutasi-truncate">{item.categoryName || "—"}</div>
                    </td>
                    <td className="mutasi-col-note">
                      <div className="mutasi-note-inline">
                        {item.categoryName && title !== item.categoryName.trim() && (
                          <span className="mutasi-inline-cat-pill">{item.categoryName}</span>
                        )}
                        <span className="mutasi-note-text">{title}</span>
                        {item.status === "superseded" && (
                          <span className="mutasi-badge-corrected">Dikoreksi</span>
                        )}
                        {isVoided && <span className="mutasi-badge-corrected">Void</span>}
                      </div>
                    </td>
                    <td className="mutasi-col-fee mutasi-col-secondary mutasi-text-right mutasi-tabular">
                      {feeBig > 0n ? (
                        <span className="mutasi-fee">
                          {formatMinor(feeBig.toString(), item.currency, item.exponent)}
                        </span>
                      ) : (
                        <span className="mutasi-dash">—</span>
                      )}
                    </td>
                    <td className="mutasi-col-total mutasi-text-right mutasi-tabular">
                      <div className="mutasi-total-cell">
                        <span
                          className={
                            item.kind === "income"
                              ? "mutasi-amount--in"
                              : item.kind === "expense"
                              ? "mutasi-amount--out"
                              : "mutasi-amount--neutral"
                          }
                        >
                          {item.kind === "income" ? "+" : item.kind === "expense" ? "−" : ""}
                          {formatMinor(totalMinor(item), item.currency, item.exponent)}
                        </span>
                        {feeBig > 0n && (
                          <span className="mutasi-inline-fee-dot" title="Termasuk biaya admin">
                            +admin
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile 2-Sided Compact List (Figma Make 095803.png pattern) */}
      <div className="mutasi-list-mobile" data-activity-list aria-busy={loading} role="list" aria-label="Daftar transaksi">
        {!items.length ? (
          <div className="mutasi-empty-state">
            {loading ? "Memuat transaksi…" : emptyText}
          </div>
        ) : (
          items.map((item) => {
            const displayAt = timeMode === "created" ? (item.createdAt ?? item.occurredAt) : item.occurredAt;
            const d = new Date(displayAt);
            const shortDate = d.toLocaleDateString("id-ID", {
              day: "2-digit",
              month: "short",
              timeZone: "Asia/Jakarta",
            });
            const mobileDateLabel = timeMode === "created" ? `Input ${shortDate}` : shortDate;
            const feeBig = BigInt(feeMinor(item));
            const title = activityTitle(item, ACTIVITY_LABELS[item.kind]);
            const routeText =
              item.sourceName && item.destinationName
                ? `${item.sourceName} → ${item.destinationName}`
                : item.sourceName || item.destinationName || "—";

            return (
              <div
                key={item.id}
                role="listitem"
                data-activity-id={item.id}
                className="mutasi-mobile-item"
                data-voided={item.status === "voided"}
                onClick={(e) => onOpenDetails(item, e.currentTarget)}
              >
                <div className="mutasi-mobile-left">
                  <div className="mutasi-mobile-title">
                    {item.status !== "posted" && (
                      <><span className="mutasi-badge-corrected">{item.status === "voided" ? "Void" : "Dikoreksi"}</span>{" "}</>
                    )}
                    {title}
                  </div>
                  <div className="mutasi-mobile-route">
                    {mobileDateLabel} · {routeText}
                    {item.categoryName && title !== item.categoryName.trim() ? ` · ${item.categoryName}` : ""}
                  </div>
                </div>
                <div className="mutasi-mobile-right">
                  <div
                    className={`mutasi-tabular ${
                      item.kind === "income"
                        ? "mutasi-amount--in"
                        : item.kind === "expense"
                        ? "mutasi-amount--out"
                        : "mutasi-amount--neutral"
                    }`}
                  >
                    {item.kind === "income" ? "+" : item.kind === "expense" ? "−" : ""}
                    {formatMinor(totalMinor(item), item.currency, item.exponent)}
                  </div>
                  {feeBig > 0n ? (
                    <div className="mutasi-fee">
                      Admin {formatMinor(feeBig.toString(), item.currency, item.exponent)}
                    </div>
                  ) : (
                    <div className="mutasi-time-sub">{ACTIVITY_LABELS[item.kind]}</div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {(pageNumber > 1 || hasNext) && (
        <div className="mutasi-pager">
          <button
            type="button"
            className="mutasi-btn"
            disabled={loading || pageNumber === 1}
            onClick={onPrevious}
          >
            Sebelumnya
          </button>
          <span className="mutasi-pager-label">Halaman {pageNumber}</span>
          <button
            type="button"
            className="mutasi-btn"
            disabled={loading || !hasNext}
            onClick={onNext}
          >
            Berikutnya
          </button>
        </div>
      )}
    </>
  );
}
