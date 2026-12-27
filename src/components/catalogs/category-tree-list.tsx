"use client";

import { ArrowElbowDownRight } from "@phosphor-icons/react";
import type { CatalogRecord } from "@/lib/finance/types";
import { sortNamed } from "@/lib/list-order";
import { CATEGORY_NATURE_LABELS } from "../shared/ui/inline-catalog-select";
import { BusyLabel } from "../shared/ui/busy-label";
import { CategoryMark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { CatalogItemRow, type CatalogRowState } from "./catalog-item-row";

type CategoryTreeListProps = CatalogRowState & {
  visibleItems: CatalogRecord[];
  scopeFilter: "all" | "expense" | "income";
  editingNatureId: string | null;
  natureValue: string;
  onNatureValueChange: (value: string) => void;
  onStartNewChild: (parent: CatalogRecord) => void;
  onStartNewAlias: (parent: CatalogRecord | undefined, child: CatalogRecord) => void;
  onStartNatureChange: (item: CatalogRecord) => void;
  onSubmitNature: (item: CatalogRecord) => void;
};

const natureName = (item: CatalogRecord) => (item.effectiveNature ? CATEGORY_NATURE_LABELS[item.effectiveNature] : "Tanpa sifat");

export function CategoryTreeList({
  visibleItems,
  scopeFilter,
  editingNatureId,
  natureValue,
  onNatureValueChange,
  onStartNewChild,
  onStartNewAlias,
  onStartNatureChange,
  onSubmitNature,
  ...state
}: CategoryTreeListProps) {
  const { pending, operationPending } = state;

  /** Kategori utama dan turunannya memakai baris yang sama; turunannya menjorok dan ditandai panah. */
  function renderRow(item: CatalogRecord, root: CatalogRecord) {
    const child = item !== root;
    const expense = item.appliesTo === "expense";
    const context = [
      item.isBuiltIn ? "Bawaan" : item.isActive ? "Buatan sendiri" : "Dinonaktifkan",
      expense && `Sifat ${natureName(item).toLowerCase()}${item.natureOverride ? " (diubah)" : ""}`,
    ].filter(Boolean).join(" · ");
    return (
      <CatalogItemRow
        key={item.id}
        item={item}
        mark={child ? <span className="settings-catalog-branch"><ArrowElbowDownRight size={ICON_SM} aria-hidden="true" /></span> : <CategoryMark rootId={item.parentId ?? item.id} />}
        context={context}
        contextTitle={item.isBuiltIn ? `${context} · nama dan induknya tidak bisa diubah${item.systemKey ? ` · ${item.systemKey}` : ""}` : context}
        actions={<>
          {child
            ? <button type="button" className="row-action" onClick={() => onStartNewAlias(root, item)} aria-label={`Tambah alias untuk ${item.displayName}`}>Tambah alias</button>
            : <button type="button" className="row-action" onClick={() => onStartNewChild(item)} aria-label={`Tambah anak kategori di bawah ${item.displayName}`}>Tambah anak</button>}
          {expense && <button type="button" className="row-action" onClick={() => onStartNatureChange(item)} aria-label={`Ganti sifat kategori ${item.displayName}`}>Sifat</button>}
        </>}
        state={state}
      >
        {editingNatureId === item.id && (
          <form
            className="settings-catalog-editor"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmitNature(item);
            }}
          >
            <label className="field">
              <span>Sifat {item.displayName} (sekarang: {natureName(item).toLowerCase()})</span>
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
              <button type="button" className="finance-secondary" onClick={state.onStopEditing}>
                Batal
              </button>
              <button type="submit" className="finance-secondary" aria-busy={pending}>
                <BusyLabel busy={pending && operationPending === "category-nature"} busyText="Menyimpan…">Simpan sifat</BusyLabel>
              </button>
            </div>
          </form>
        )}
      </CatalogItemRow>
    );
  }

  function renderCategoryTree(scope: "expense" | "income") {
    const scopeItems = visibleItems.filter((item) => item.appliesTo === scope);
    if (!scopeItems.length) return null;
    const visibleParentIds = new Set(scopeItems.filter((item) => !item.parentId).map((item) => item.id));
    const named = (items: CatalogRecord[]) => sortNamed(items, (item) => item.displayName, (item) => item.id);
    const roots = named(scopeItems.filter((item) => !item.parentId || !visibleParentIds.has(item.parentId)));
    return (
      <section key={scope}>
        <h2 className="list-band"><span>{scope === "expense" ? "Pengeluaran" : "Pemasukan"}</span><span>{scopeItems.length}</span></h2>
        <div className="list-rows settings-catalog-tree">
          {roots.flatMap((root) => [renderRow(root, root), ...named(scopeItems.filter((item) => item.parentId === root.id)).map((child) => renderRow(child, root))])}
        </div>
      </section>
    );
  }

  return (
    <>
      {scopeFilter !== "income" && renderCategoryTree("expense")}
      {scopeFilter !== "expense" && renderCategoryTree("income")}
    </>
  );
}
