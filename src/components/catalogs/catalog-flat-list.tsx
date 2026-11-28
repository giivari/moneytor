"use client";

import { PencilSimple } from "@phosphor-icons/react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import type { CatalogRecord } from "@/lib/finance/types";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";

type CatalogFlatListProps = {
  visibleItems: CatalogRecord[];
  showMarks: boolean;
  editingId: string | null;
  name: string;
  pending: boolean;
  pendingId: string;
  operationPending: string;
  onNameChange: (value: string) => void;
  onStartRename: (item: CatalogRecord) => void;
  onStopEditing: () => void;
  onConfirm: (item: CatalogRecord, operation: "catalog-archive" | "catalog-delete") => void;
  onRename: (id: string, displayName: string) => void;
  onRestore: (id: string) => void;
};

export function CatalogFlatList({
  visibleItems,
  showMarks,
  editingId,
  name,
  pending,
  pendingId,
  operationPending,
  onNameChange,
  onStartRename,
  onStopEditing,
  onConfirm,
  onRename,
  onRestore,
}: CatalogFlatListProps) {
  return (
    <div className="settings-catalog-list">
      {visibleItems.map((item) => {
        const mark = showMarks ? resolveProviderMark(item.displayName) : null;
        return (
          <div className="settings-catalog-item" key={item.id}>
            <div className="settings-catalog-row compact-management-item data-list-row data-list-row--actions">
              <div className={mark ? "data-list-identity" : "settings-catalog-identity"}>
                {mark && <ProviderBrandMark mark={mark} />}
                <div className="settings-catalog-identity">
                  <strong>{item.displayName}</strong>
                  <small>
                    {item.isBuiltIn ? "Bawaan" : item.isActive ? "Kustom" : "Diarsipkan"}
                  </small>
                </div>
              </div>
              {!item.isBuiltIn && editingId !== item.id && (
                <div className="settings-catalog-actions compact-management-actions">
                  <button
                    type="button"
                    className="finance-edit-button"
                    onClick={() => onStartRename(item)}
                    aria-label={`Ubah nama ${item.displayName}`}
                  >
                    <PencilSimple size={14} aria-hidden="true" /> Ubah
                  </button>
                  {item.isActive ? (
                    <button
                      type="button"
                      className="finance-danger"
                      onClick={() => {
                        onConfirm(item, "catalog-archive");
                        onStopEditing();
                      }}
                    >
                      Arsipkan
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="finance-secondary"
                        aria-busy={pending && pendingId === item.id}
                        onClick={() => onRestore(item.id)}
                      >
                        {pending && pendingId === item.id ? <LoadingIndicator>Memulihkan...</LoadingIndicator> : "Pulihkan"}
                      </button>
                      {item.canDelete && (
                        <button
                          type="button"
                          className="finance-danger"
                          onClick={() => onConfirm(item, "catalog-delete")}
                        >
                          Hapus permanen
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            {editingId === item.id && (
              <form
                className="settings-catalog-editor compact-management-body"
                onSubmit={(event) => {
                  event.preventDefault();
                  onRename(item.id, name);
                }}
              >
                <label className="field">
                  <span>Nama baru</span>
                  <input autoFocus required maxLength={120} value={name} onChange={(event) => onNameChange(event.target.value)} />
                </label>
                <div className="settings-catalog-editor-actions">
                  <button type="button" className="finance-secondary" onClick={onStopEditing}>
                    Batal
                  </button>
                  <button type="submit" className="button-primary" aria-busy={pending}>
                    {pending && operationPending === "catalog-rename" ? <LoadingIndicator>Memperbarui…</LoadingIndicator> : "Simpan nama"}
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
