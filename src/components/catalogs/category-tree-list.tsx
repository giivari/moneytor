"use client";

import { LockKey, PencilSimple, Plus, SlidersHorizontal, Tag } from "@phosphor-icons/react";
import type { CatalogRecord } from "@/lib/finance/types";
import { sortNamed } from "@/lib/list-order";
import { CATEGORY_NATURE_LABELS } from "../shared/ui/inline-catalog-select";
import { LoadingIndicator } from "../shared/ui/loading-indicator";

type CategoryTreeListProps = {
  visibleItems: CatalogRecord[];
  scopeFilter: "all" | "expense" | "income";
  editingId: string | null;
  editingNatureId: string | null;
  name: string;
  natureValue: string;
  pending: boolean;
  pendingId: string;
  operationPending: string;
  onNameChange: (value: string) => void;
  onNatureValueChange: (value: string) => void;
  onStartNewChild: (parent: CatalogRecord) => void;
  onStartNewAlias: (parent: CatalogRecord | undefined, child: CatalogRecord) => void;
  onStartNatureChange: (item: CatalogRecord) => void;
  onStartRename: (item: CatalogRecord) => void;
  onStopEditing: () => void;
  onConfirm: (item: CatalogRecord, operation: "catalog-archive" | "catalog-delete") => void;
  onRename: (id: string, displayName: string) => void;
  onRestore: (id: string) => void;
  onSubmitNature: (item: CatalogRecord) => void;
};

export function CategoryTreeList({
  visibleItems,
  scopeFilter,
  editingId,
  editingNatureId,
  name,
  natureValue,
  pending,
  pendingId,
  operationPending,
  onNameChange,
  onNatureValueChange,
  onStartNewChild,
  onStartNewAlias,
  onStartNatureChange,
  onStartRename,
  onStopEditing,
  onConfirm,
  onRename,
  onRestore,
  onSubmitNature,
}: CategoryTreeListProps) {
  function renderCategoryTree(scope: "expense" | "income") {
    const scopeItems = visibleItems.filter((item) => item.appliesTo === scope);
    const visibleParentIds = new Set(scopeItems.filter((item) => !item.parentId).map((item) => item.id));
    const roots = sortNamed(
      scopeItems.filter((item) => !item.parentId || !visibleParentIds.has(item.parentId)),
      (item) => item.displayName,
      (item) => item.id
    );

    const scopeTitle = scope === "expense" ? "Kategori Pengeluaran" : "Kategori Pemasukan";

    return (
      <div className="settings-catalog-scope-section" key={scope}>
        <h3 className="settings-catalog-scope-heading">
          <Tag size={16} aria-hidden="true" />
          <span>{scopeTitle}</span>
          <span className="count-pill">{scopeItems.length}</span>
        </h3>

        <div className="settings-catalog-tree">
          {roots.map((root) => {
            const children = sortNamed(
              scopeItems.filter((item) => item.parentId === root.id),
              (item) => item.displayName,
              (item) => item.id
            );

            return (
              <div className="settings-catalog-group" key={root.id}>
                {/* Parent Row */}
                <div className="settings-catalog-parent-head data-list-row data-list-row--actions">
                  <div className="settings-catalog-parent-identity">
                    <strong>{root.displayName}</strong>
                    <div className="settings-catalog-meta-tags">
                      <span className="u-pill">Induk</span>
                      {root.isBuiltIn ? (
                        <span className="catalog-locked-pill" title="Entri bawaan terkunci: nama, induk, dan system_key tidak bisa diubah">
                          <LockKey size={12} aria-hidden="true" /> Bawaan (Terkunci)
                        </span>
                      ) : (
                        <span className="u-pill">{root.isActive ? "Kustom" : "Diarsipkan"}</span>
                      )}
                      {root.systemKey && (
                        <code className="catalog-key-pill" title="Kunci sistem bawaan">
                          {root.systemKey}
                        </code>
                      )}
                      {root.appliesTo === "expense" && (
                        <span
                          className="catalog-nature-pill"
                          data-overridden={root.natureOverride ? "true" : undefined}
                          title={root.natureOverride ? "Sifat diubah oleh pengguna" : "Sifat efektif"}
                        >
                          Sifat: {root.effectiveNature ? CATEGORY_NATURE_LABELS[root.effectiveNature] : "Tanpa sifat"}
                          {root.natureOverride ? " (diubah)" : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="settings-catalog-actions compact-management-actions">
                    <button
                      type="button"
                      className="finance-edit-button"
                      onClick={() => onStartNewChild(root)}
                      aria-label={`Tambah anak kategori di bawah ${root.displayName}`}
                    >
                      <Plus size={14} aria-hidden="true" /> Anak
                    </button>
                    {root.appliesTo === "expense" && (
                      <button
                        type="button"
                        className="finance-edit-button"
                        onClick={() => onStartNatureChange(root)}
                        aria-label={`Ganti sifat kategori ${root.displayName}`}
                      >
                        <SlidersHorizontal size={14} aria-hidden="true" /> Sifat
                      </button>
                    )}
                    {!root.isBuiltIn && editingId !== root.id && (
                      <button
                        type="button"
                        className="finance-edit-button"
                        onClick={() => onStartRename(root)}
                        aria-label={`Ubah nama ${root.displayName}`}
                      >
                        <PencilSimple size={14} aria-hidden="true" /> Ubah
                      </button>
                    )}
                    {root.isActive ? (
                      <button
                        type="button"
                        className="finance-danger"
                        onClick={() => {
                          onConfirm(root, "catalog-archive");
                          onStopEditing();
                        }}
                      >
                        Nonaktifkan
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="finance-secondary"
                          aria-busy={pending && pendingId === root.id}
                          onClick={() => onRestore(root.id)}
                        >
                          {pending && pendingId === root.id ? <LoadingIndicator>Mengaktifkan...</LoadingIndicator> : "Aktifkan"}
                        </button>
                        {root.canDelete && (
                          <button
                            type="button"
                            className="finance-danger"
                            onClick={() => onConfirm(root, "catalog-delete")}
                          >
                            Hapus permanen
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Rename Form for Parent */}
                {editingId === root.id && (
                  <form
                    className="settings-catalog-editor compact-management-body"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onRename(root.id, name);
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

                {/* Inline Nature Change Form for Parent */}
                {editingNatureId === root.id && (
                  <form
                    className="settings-catalog-nature-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onSubmitNature(root);
                    }}
                  >
                    <div className="settings-catalog-nature-header">
                      <strong>Ganti sifat kategori ({root.displayName})</strong>
                      <small className="finance-hint">
                        Sifat efektif saat ini: <strong>{root.effectiveNature ? CATEGORY_NATURE_LABELS[root.effectiveNature] : "Tanpa sifat"}</strong>
                      </small>
                    </div>
                    <label className="field">
                      <span>Pilih sifat</span>
                      <select value={natureValue} onChange={(e) => onNatureValueChange(e.target.value)}>
                        <option value="">Ikuti bawaan (hapus penyesuaian)</option>
                        <option value="need">Kebutuhan</option>
                        <option value="want">Keinginan</option>
                        <option value="obligation">Kewajiban</option>
                        <option value="social">Sosial</option>
                        <option value="saving">Tabungan</option>
                      </select>
                    </label>
                    <div className="settings-catalog-editor-actions">
                      <button type="button" className="finance-secondary" onClick={onStopEditing}>
                        Batal
                      </button>
                      <button type="submit" className="button-primary" aria-busy={pending}>
                        {pending && operationPending === "category-nature" ? <LoadingIndicator>Menyimpan…</LoadingIndicator> : "Simpan sifat"}
                      </button>
                    </div>
                  </form>
                )}

                {/* Children Rows */}
                {children.length > 0 && (
                  <div className="settings-catalog-children">
                    {children.map((child) => (
                      <div className="settings-catalog-child-row data-list-row data-list-row--actions" key={child.id}>
                        <div className="settings-catalog-parent-identity">
                          <strong>{child.displayName}</strong>
                          <div className="settings-catalog-meta-tags">
                            <span className="u-pill">Anak</span>
                            {child.isBuiltIn ? (
                              <span className="catalog-locked-pill" title="Entri bawaan terkunci: nama, induk, dan system_key tidak bisa diubah">
                                <LockKey size={12} aria-hidden="true" /> Bawaan (Terkunci)
                              </span>
                            ) : (
                              <span className="u-pill">{child.isActive ? "Kustom" : "Diarsipkan"}</span>
                            )}
                            {child.systemKey && (
                              <code className="catalog-key-pill" title="Kunci sistem bawaan">
                                {child.systemKey}
                              </code>
                            )}
                            {child.appliesTo === "expense" && (
                              <span
                                className="catalog-nature-pill"
                                data-overridden={child.natureOverride ? "true" : undefined}
                                title={child.natureOverride ? "Sifat diubah oleh pengguna" : "Sifat efektif"}
                              >
                                Sifat: {child.effectiveNature ? CATEGORY_NATURE_LABELS[child.effectiveNature] : "Tanpa sifat"}
                                {child.natureOverride ? " (diubah)" : ""}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="settings-catalog-actions compact-management-actions">
                          <button
                            type="button"
                            className="finance-edit-button"
                            onClick={() => onStartNewAlias(root, child)}
                            aria-label={`Tambah alias untuk ${child.displayName}`}
                          >
                            <Plus size={14} aria-hidden="true" /> Alias
                          </button>
                          {child.appliesTo === "expense" && (
                            <button
                              type="button"
                              className="finance-edit-button"
                              onClick={() => onStartNatureChange(child)}
                              aria-label={`Ganti sifat kategori ${child.displayName}`}
                            >
                              <SlidersHorizontal size={14} aria-hidden="true" /> Sifat
                            </button>
                          )}
                          {!child.isBuiltIn && editingId !== child.id && (
                            <button
                              type="button"
                              className="finance-edit-button"
                              onClick={() => onStartRename(child)}
                              aria-label={`Ubah nama ${child.displayName}`}
                            >
                              <PencilSimple size={14} aria-hidden="true" /> Ubah
                            </button>
                          )}
                          {child.isActive ? (
                            <button
                              type="button"
                              className="finance-danger"
                              onClick={() => {
                                onConfirm(child, "catalog-archive");
                                onStopEditing();
                              }}
                            >
                              Nonaktifkan
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="finance-secondary"
                                aria-busy={pending && pendingId === child.id}
                                onClick={() => onRestore(child.id)}
                              >
                                {pending && pendingId === child.id ? <LoadingIndicator>Mengaktifkan...</LoadingIndicator> : "Aktifkan"}
                              </button>
                              {child.canDelete && (
                                <button
                                  type="button"
                                  className="finance-danger"
                                  onClick={() => onConfirm(child, "catalog-delete")}
                                >
                                  Hapus permanen
                                </button>
                              )}
                            </>
                          )}
                        </div>

                        {/* Inline Rename Form for Child */}
                        {editingId === child.id && (
                          <form
                            className="settings-catalog-editor compact-management-body"
                            onSubmit={(event) => {
                              event.preventDefault();
                              onRename(child.id, name);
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

                        {/* Inline Nature Change Form for Child */}
                        {editingNatureId === child.id && (
                          <form
                            className="settings-catalog-nature-form"
                            onSubmit={(event) => {
                              event.preventDefault();
                              onSubmitNature(child);
                            }}
                          >
                            <div className="settings-catalog-nature-header">
                              <strong>Ganti sifat kategori ({child.displayName})</strong>
                              <small className="finance-hint">
                                Sifat efektif saat ini: <strong>{child.effectiveNature ? CATEGORY_NATURE_LABELS[child.effectiveNature] : "Tanpa sifat"}</strong>
                              </small>
                            </div>
                            <label className="field">
                              <span>Pilih sifat</span>
                              <select value={natureValue} onChange={(e) => onNatureValueChange(e.target.value)}>
                                <option value="">Ikuti bawaan (hapus penyesuaian)</option>
                                <option value="need">Kebutuhan</option>
                                <option value="want">Keinginan</option>
                                <option value="obligation">Kewajiban</option>
                                <option value="social">Sosial</option>
                                <option value="saving">Tabungan</option>
                              </select>
                            </label>
                            <div className="settings-catalog-editor-actions">
                              <button type="button" className="finance-secondary" onClick={onStopEditing}>
                                Batal
                              </button>
                              <button type="submit" className="button-primary" aria-busy={pending}>
                                {pending && operationPending === "category-nature" ? <LoadingIndicator>Menyimpan…</LoadingIndicator> : "Simpan sifat"}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div>
      {(scopeFilter === "all" || scopeFilter === "expense") && renderCategoryTree("expense")}
      {(scopeFilter === "all" || scopeFilter === "income") && renderCategoryTree("income")}
    </div>
  );
}
