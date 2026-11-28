"use client";

import { PencilSimple, Plus } from "@phosphor-icons/react";
import type { InvestmentSnapshot } from "@/lib/investments/types";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { SectionHeading } from "../shared/ui/section-heading";
import type { Confirmation, FormState } from "./investment-shared";

export interface InvestmentMarketTabProps {
  snapshot: InvestmentSnapshot;
  showArchived: boolean;
  onShowArchivedChange: (checked: boolean) => void;
  pending: boolean;
  pendingTarget: string;
  refreshing: boolean;
  onOpenForm: (state: FormState) => void;
  onConfirm: (action: Confirmation) => void;
  onRestore: (kind: "portfolio" | "instrument", id: string) => Promise<void>;
}

export function InvestmentMarketTab({
  snapshot,
  showArchived,
  onShowArchivedChange,
  pending,
  pendingTarget,
  refreshing,
  onOpenForm,
  onConfirm,
  onRestore,
}: InvestmentMarketTabProps) {
  function restoreButton(kind: "portfolio" | "instrument", id: string, label = "Pulihkan") {
    return (
      <button
        type="button"
        className="row-action"
        disabled={pending || refreshing}
        aria-busy={pending && pendingTarget === id}
        onClick={() => void onRestore(kind, id)}
      >
        {pending && pendingTarget === id ? <LoadingIndicator>Memulihkan...</LoadingIndicator> : label}
      </button>
    );
  }

  function deleteButton(
    kind: "portfolio" | "instrument",
    item: { id: string; displayName: string; canDelete?: boolean }
  ) {
    return item.canDelete ? (
      <button
        type="button"
        className="row-action"
        data-tone="danger"
        disabled={pending || refreshing}
        onClick={() =>
          onConfirm({
            operation: "delete",
            kind,
            id: item.id,
            title: `Hapus permanen ${item.displayName}?`,
            description:
              "Data ini belum memiliki referensi atau riwayat. Penghapusan tidak dapat dibatalkan. Server akan memeriksa ulang sebelum menghapus.",
          })
        }
      >
        Hapus permanen
      </button>
    ) : (
      <small className="finance-hint">Memiliki riwayat / referensi; tidak dapat dihapus.</small>
    );
  }

  return (
    <div className="inv-workspace">
      <div className="inv-toolbar-bar">
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => onShowArchivedChange(e.target.checked)}
          />{" "}
          Tampilkan yang diarsipkan (
          {snapshot.portfolios.filter((p) => !p.isActive).length +
            snapshot.instruments.filter((i) => !i.isActive).length}
          )
        </label>
        <div className="inv-toolbar-actions">
          <button
            type="button"
            className="finance-secondary inv-btn-sm"
            disabled={refreshing}
            onClick={() => onOpenForm({ mode: "portfolio" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Tambah Portofolio</span>
          </button>
          <button
            type="button"
            className="button-primary inv-btn-sm"
            disabled={refreshing}
            onClick={() => onOpenForm({ mode: "instrument" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Tambah Instrumen</span>
          </button>
        </div>
      </div>

      <div className="investment-management-grid">
        <section className="surface inv-master-card">
          <SectionHeading
            title="Tempat Investasi (Portofolio / RDN)"
            action={
              <button
                type="button"
                className="row-action"
                disabled={refreshing}
                onClick={() => onOpenForm({ mode: "portfolio" })}
              >
                <Plus size={14} /> Tambah
              </button>
            }
          />
          {!snapshot.portfolios.some((p) => showArchived || p.isActive) ? (
            <p className="finance-hint">Belum ada portofolio pada tampilan ini.</p>
          ) : (
            <div className="inv-master-list">
              {snapshot.portfolios
                .filter((p) => showArchived || p.isActive)
                .map((p) => (
                  <div className="inv-master-item" key={p.id}>
                    <div className="inv-master-info">
                      <strong>{p.displayName}</strong>
                      <small>
                        {p.providerName ?? "Tanpa penyedia"} · {p.currency}
                        {!p.isActive ? " · Diarsipkan" : ""}
                      </small>
                    </div>
                    <div className="investment-row-actions">
                      <button
                        type="button"
                        className="row-action"
                        disabled={refreshing}
                        onClick={() =>
                          onOpenForm({
                            mode: "rename",
                            rename: { kind: "portfolio", id: p.id, displayName: p.displayName },
                          })
                        }
                      >
                        <PencilSimple size={14} /> Ubah
                      </button>
                      {!p.isActive && (
                        <>
                          {restoreButton("portfolio", p.id)}
                          {deleteButton("portfolio", p)}
                        </>
                      )}
                      {p.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          data-tone="warning"
                          disabled={refreshing}
                          onClick={() =>
                            onConfirm({
                              operation: "archive",
                              kind: "portfolio",
                              id: p.id,
                              title: `Arsipkan ${p.displayName}?`,
                              description:
                                "Transaksi baru akan ditolak. Posisi terbuka dan seluruh riwayat tetap terlihat.",
                            })
                          }
                        >
                          Arsipkan
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="surface inv-master-card">
          <SectionHeading
            title="Daftar Instrumen &amp; Harga Pasar"
            action={
              <button
                type="button"
                className="row-action"
                disabled={refreshing}
                onClick={() => onOpenForm({ mode: "instrument" })}
              >
                <Plus size={14} /> Tambah
              </button>
            }
          />
          {!snapshot.instruments.some((i) => showArchived || i.isActive) ? (
            <p className="finance-hint">Belum ada instrumen pada tampilan ini.</p>
          ) : (
            <div className="inv-master-list">
              {snapshot.instruments
                .filter((i) => showArchived || i.isActive)
                .map((i) => (
                  <div className="inv-master-item" key={i.id}>
                    <div className="inv-master-info">
                      <strong>{i.displayName}</strong>
                      <small>
                        {[i.symbol, i.market, i.typeName, i.currency, !i.isActive ? "Diarsipkan" : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <div className="investment-row-actions">
                      {i.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          disabled={refreshing}
                          onClick={() => onOpenForm({ mode: "price", instrumentId: i.id })}
                        >
                          Ubah Harga
                        </button>
                      )}
                      <button
                        type="button"
                        className="row-action"
                        disabled={refreshing}
                        onClick={() =>
                          onOpenForm({
                            mode: "rename",
                            rename: {
                              kind: "instrument",
                              id: i.id,
                              displayName: i.displayName,
                              symbol: i.symbol ?? "",
                              market: i.market ?? "",
                              priceSymbol: i.priceSymbol ?? "",
                            },
                          })
                        }
                      >
                        <PencilSimple size={14} /> Ubah
                      </button>
                      {!i.isActive && (
                        <>
                          {restoreButton("instrument", i.id)}
                          {deleteButton("instrument", i)}
                        </>
                      )}
                      {i.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          data-tone="warning"
                          disabled={refreshing}
                          onClick={() =>
                            onConfirm({
                              operation: "archive",
                              kind: "instrument",
                              id: i.id,
                              title: `Arsipkan ${i.displayName}?`,
                              description:
                                "Transaksi baru akan ditolak. Posisi yang masih dimiliki tetap dihitung.",
                            })
                          }
                        >
                          Arsipkan
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
