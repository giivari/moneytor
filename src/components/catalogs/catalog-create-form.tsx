"use client";

import { Plus } from "@phosphor-icons/react";
import type { CURATED_PROVIDERS } from "@/lib/domain/provider-marks";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";

export type CreationContext = {
  parentId?: string;
  parentName?: string;
  appliesTo: "income" | "expense";
  isAlias?: boolean;
} | null;

type CuratedPreset = Pick<(typeof CURATED_PROVIDERS)[number], "key" | "displayName" | "monogram" | "tone">;

type CatalogCreateFormProps = {
  isCategory: boolean;
  creationContext: CreationContext;
  isCreatingRoot: boolean;
  rootScope: "income" | "expense";
  scopeFilter: "all" | "expense" | "income";
  name: string;
  pending: boolean;
  operationPending: string;
  visibleCount: number;
  availablePresets: readonly CuratedPreset[];
  onNameChange: (value: string) => void;
  onRootScopeChange: (value: "income" | "expense") => void;
  onStartNewRoot: (scope: "income" | "expense") => void;
  onStopEditing: () => void;
  onCreate: (body: Record<string, unknown>) => void;
};

export function CatalogCreateForm({
  isCategory,
  creationContext,
  isCreatingRoot,
  rootScope,
  scopeFilter,
  name,
  pending,
  operationPending,
  visibleCount,
  availablePresets,
  onNameChange,
  onRootScopeChange,
  onStartNewRoot,
  onStopEditing,
  onCreate,
}: CatalogCreateFormProps) {
  return (
    <>
      {/* Form: Tambah Anak / Alias Kategori */}
      {creationContext && (
        <form
          className="settings-catalog-new compact-management-body"
          onSubmit={(event) => {
            event.preventDefault();
            onCreate({
              displayName: name,
              appliesTo: creationContext.appliesTo,
              parentId: creationContext.parentId,
            });
          }}
        >
          <div className="settings-catalog-banner">
            <span>
              {creationContext.isAlias ? "Tambah alias" : "Tambah subkategori"} di bawah induk:{" "}
              <strong>{creationContext.parentName}</strong> ({creationContext.appliesTo === "expense" ? "Pengeluaran" : "Pemasukan"})
            </span>
          </div>
          <label className="field">
            <span>Nama {creationContext.isAlias ? "alias" : "subkategori"} baru</span>
            <input
              autoFocus
              required
              maxLength={120}
              value={name}
              placeholder={creationContext.isAlias ? "Mis. Kopi susu / Warung Bu Siti" : "Nama subkategori"}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </label>
          <div className="settings-catalog-editor-actions">
            <button type="button" className="finance-secondary" onClick={onStopEditing}>
              Batal
            </button>
            <button type="submit" className="button-primary" aria-busy={pending}>
              {pending && operationPending === "catalog-create" ? (
                <LoadingIndicator>Menyimpan…</LoadingIndicator>
              ) : (
                `Simpan ${creationContext.isAlias ? "alias" : "subkategori"}`
              )}
            </button>
          </div>
        </form>
      )}

      {/* Form: Tambah Kategori Induk Baru (atau item baru untuk non-kategori) */}
      {isCreatingRoot ? (
        <form
          className="settings-catalog-new compact-management-body"
          onSubmit={(event) => {
            event.preventDefault();
            onCreate({
              displayName: name,
              appliesTo: isCategory ? rootScope : undefined,
            });
          }}
        >
          <label className="field">
            <span>Nama {isCategory ? "kategori induk baru" : "pilihan baru"}</span>
            <input autoFocus required maxLength={120} value={name} onChange={(event) => onNameChange(event.target.value)} />
          </label>
          {isCategory && (
            <label className="field">
              <span>Untuk</span>
              <select value={rootScope} onChange={(event) => onRootScopeChange(event.target.value as "income" | "expense")}>
                <option value="expense">Pengeluaran</option>
                <option value="income">Pemasukan</option>
              </select>
            </label>
          )}
          <div className="settings-catalog-editor-actions">
            <button type="button" className="finance-secondary" onClick={onStopEditing}>
              Batal
            </button>
            <button type="submit" className="button-primary" aria-busy={pending}>
              {pending && operationPending === "catalog-create" ? <LoadingIndicator>Menyimpan…</LoadingIndicator> : "Simpan pilihan"}
            </button>
          </div>
        </form>
      ) : (
        !creationContext && (
          <button
            type="button"
            className="settings-catalog-add"
            onClick={() => onStartNewRoot(scopeFilter === "income" ? "income" : "expense")}
          >
            <Plus size={18} aria-hidden="true" /> {isCategory ? "Tambah kategori induk" : "Tambah pilihan"}
          </button>
        )
      )}

      {availablePresets.length > 0 && (
        <details className="investment-optional" open={visibleCount === 0 || undefined}>
          <summary>
            Tambah cepat dari katalog terkurasi ({availablePresets.length}) <span>opsional</span>
          </summary>
          <div className="catalog-preset-grid">
            {availablePresets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                className="finance-edit-button catalog-preset-chip"
                onClick={() => onCreate({ displayName: preset.displayName })}
              >
                <ProviderBrandMark mark={{ monogram: preset.monogram, tone: preset.tone, matchedKey: preset.key }} size="sm" />
                <span>+ {preset.displayName}</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
