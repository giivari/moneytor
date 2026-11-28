"use client";

import { useState } from "react";
import { CURATED_PAYMENT_NETWORKS, CURATED_PROVIDERS, resolveProviderMark } from "@/lib/domain/provider-marks";
import { financeRequest } from "@/lib/finance/client";
import type { Catalog, CatalogRecord, CategoryNature } from "@/lib/finance/types";
import { sortNamed } from "@/lib/list-order";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LifecycleConfirmation } from "../shared/ui/lifecycle-confirmation";
import { CatalogCreateForm, type CreationContext } from "./catalog-create-form";
import { CatalogFlatList } from "./catalog-flat-list";
import { CategoryTreeList } from "./category-tree-list";

export function CatalogManager({ catalog, items }: { catalog: Catalog; items: CatalogRecord[] }) {
  const { refresh, notify, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const isCategory = catalog === "transactionCategories";

  const [archived, setArchived] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<"all" | "expense" | "income">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNatureId, setEditingNatureId] = useState<string | null>(null);
  const [natureValue, setNatureValue] = useState<string>("");
  const [creationContext, setCreationContext] = useState<CreationContext>(null);
  const [isCreatingRoot, setIsCreatingRoot] = useState(false);
  const [rootScope, setRootScope] = useState<"income" | "expense">("expense");
  const [name, setName] = useState("");
  const [confirmation, setConfirmation] = useState<{ id: string; name: string; operation: "catalog-archive" | "catalog-delete" } | null>(null);
  const [pendingId, setPendingId] = useState("");
  const [operationPending, setOperationPending] = useState("");
  const [error, setError] = useState("");

  function stopEditing() {
    setEditingId(null);
    setEditingNatureId(null);
    setCreationContext(null);
    setIsCreatingRoot(false);
    setName("");
    setNatureValue("");
    setError("");
  }

  async function run(operation: string, body: Record<string, unknown>) {
    if (refreshing || !begin()) return;
    setOperationPending(operation);
    setPendingId(String(body.id ?? ""));
    setError("");
    try {
      await financeRequest(operation, { catalog, ...body });
      stopEditing();
      setConfirmation(null);
      if (operation === "catalog-create") setArchived(false);
      refresh();
      notify(
        operation === "catalog-restore"
          ? "Pilihan dipulihkan. Tersedia di daftar aktif."
          : operation === "catalog-archive"
            ? "Pilihan berhasil dinonaktifkan."
            : operation === "catalog-rename"
              ? "Nama berhasil diperbarui."
              : "Pilihan berhasil ditambahkan."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan.");
    } finally {
      finish();
    }
  }

  async function submitNature(item: CatalogRecord) {
    if (refreshing || !begin()) return;
    setOperationPending("category-nature");
    setPendingId(item.id);
    setError("");
    const nextNature = (natureValue || null) as CategoryNature | null;
    try {
      await financeRequest<{ ok: boolean }>("category-nature", {
        id: item.id,
        nature: nextNature,
      });
      stopEditing();
      refresh();
      notify(`Sifat kategori ${item.displayName} berhasil diperbarui.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memperbarui sifat kategori.");
    } finally {
      finish();
    }
  }

  function startRename(item: CatalogRecord) {
    setEditingId(item.id);
    setName(item.displayName);
    setEditingNatureId(null);
    setCreationContext(null);
    setIsCreatingRoot(false);
    setConfirmation(null);
    setError("");
  }

  function startNatureChange(item: CatalogRecord) {
    setEditingNatureId(item.id);
    setNatureValue(item.natureOverride ?? "");
    setEditingId(null);
    setCreationContext(null);
    setIsCreatingRoot(false);
    setConfirmation(null);
    setError("");
  }

  function startNewChild(parent: CatalogRecord) {
    setCreationContext({
      parentId: parent.id,
      parentName: parent.displayName,
      appliesTo: parent.appliesTo ?? "expense",
      isAlias: false,
    });
    setName("");
    setEditingId(null);
    setEditingNatureId(null);
    setIsCreatingRoot(false);
    setConfirmation(null);
    setError("");
  }

  function startNewAlias(parent: CatalogRecord | undefined, child: CatalogRecord) {
    setCreationContext({
      parentId: parent?.id ?? child.parentId ?? undefined,
      parentName: parent?.displayName ?? "kategori induk",
      appliesTo: child.appliesTo ?? "expense",
      isAlias: true,
    });
    setName("");
    setEditingId(null);
    setEditingNatureId(null);
    setIsCreatingRoot(false);
    setConfirmation(null);
    setError("");
  }

  function startNewRoot(scope: "income" | "expense") {
    setIsCreatingRoot(true);
    setRootScope(scope);
    setName("");
    setCreationContext(null);
    setEditingId(null);
    setEditingNatureId(null);
    setConfirmation(null);
    setError("");
  }

  // Brand marks for providers & payment networks
  const showMarks = catalog === "providers" || catalog === "paymentNetworks";
  const existingKeys = new Set(items.map((item) => resolveProviderMark(item.displayName).matchedKey).filter(Boolean));
  const existingNorms = new Set(items.map((item) => item.displayName.toLowerCase().trim()));
  const availablePresets =
    catalog === "providers"
      ? CURATED_PROVIDERS.filter((p) => !existingKeys.has(p.key) && !existingNorms.has(p.displayName.toLowerCase()))
      : catalog === "paymentNetworks"
        ? CURATED_PAYMENT_NETWORKS.filter((p) => !existingKeys.has(p.key) && !existingNorms.has(p.displayName.toLowerCase()))
        : [];

  // Filter items by active/archived state
  const visibleItems = sortNamed(
    items.filter((item) => (archived ? !item.isActive : item.isActive)),
    (item) => item.displayName,
    (item) => item.id
  );

  return (
    <section className="settings-detail-surface" aria-label="Daftar pilihan">
      <fieldset className="finance-fieldset" disabled={pending || refreshing} aria-busy={pending || refreshing}>
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => {
              setArchived(event.target.checked);
              stopEditing();
            }}
          />{" "}
          Lihat yang dinonaktifkan ({items.filter((item) => !item.isActive).length})
        </label>

        {isCategory && (
          <div className="settings-catalog-scope-nav" role="tablist" aria-label="Pilih jenis kategori">
            <button
              type="button"
              role="tab"
              aria-selected={scopeFilter === "all"}
              className="settings-catalog-scope-btn"
              data-active={scopeFilter === "all" ? "true" : undefined}
              onClick={() => setScopeFilter("all")}
            >
              Semua Kategori
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scopeFilter === "expense"}
              className="settings-catalog-scope-btn"
              data-active={scopeFilter === "expense" ? "true" : undefined}
              onClick={() => setScopeFilter("expense")}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scopeFilter === "income"}
              className="settings-catalog-scope-btn"
              data-active={scopeFilter === "income" ? "true" : undefined}
              onClick={() => setScopeFilter("income")}
            >
              Pemasukan
            </button>
          </div>
        )}

        {isCategory ? (
          <CategoryTreeList
            visibleItems={visibleItems}
            scopeFilter={scopeFilter}
            editingId={editingId}
            editingNatureId={editingNatureId}
            name={name}
            natureValue={natureValue}
            pending={pending}
            pendingId={pendingId}
            operationPending={operationPending}
            onNameChange={setName}
            onNatureValueChange={setNatureValue}
            onStartNewChild={startNewChild}
            onStartNewAlias={startNewAlias}
            onStartNatureChange={startNatureChange}
            onStartRename={startRename}
            onStopEditing={stopEditing}
            onConfirm={(item, operation) => setConfirmation({ id: item.id, name: item.displayName, operation })}
            onRename={(id, displayName) => void run("catalog-rename", { id, displayName })}
            onRestore={(id) => void run("catalog-restore", { id })}
            onSubmitNature={(item) => void submitNature(item)}
          />
        ) : (
          <CatalogFlatList
            visibleItems={visibleItems}
            showMarks={showMarks}
            editingId={editingId}
            name={name}
            pending={pending}
            pendingId={pendingId}
            operationPending={operationPending}
            onNameChange={setName}
            onStartRename={startRename}
            onStopEditing={stopEditing}
            onConfirm={(item, operation) => setConfirmation({ id: item.id, name: item.displayName, operation })}
            onRename={(id, displayName) => void run("catalog-rename", { id, displayName })}
            onRestore={(id) => void run("catalog-restore", { id })}
          />
        )}

        {!visibleItems.length && (
          <p className="settings-catalog-empty">
            {archived ? "Belum ada pilihan yang dinonaktifkan." : "Belum ada pilihan aktif."}
          </p>
        )}

        {archived && visibleItems.some((item) => !item.isBuiltIn && !item.canDelete) && (
          <p className="finance-hint">Pilihan yang sudah dipakai tidak dapat dihapus permanen. Aktifkan kembali untuk menggunakannya.</p>
        )}

        <CatalogCreateForm
          isCategory={isCategory}
          creationContext={creationContext}
          isCreatingRoot={isCreatingRoot}
          rootScope={rootScope}
          scopeFilter={scopeFilter}
          name={name}
          pending={pending}
          operationPending={operationPending}
          visibleCount={visibleItems.length}
          availablePresets={availablePresets}
          onNameChange={setName}
          onRootScopeChange={setRootScope}
          onStartNewRoot={startNewRoot}
          onStopEditing={stopEditing}
          onCreate={(body) => void run("catalog-create", body)}
        />
      </fieldset>

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      {confirmation && (
        <LifecycleConfirmation
          operation={confirmation.operation}
          body={{ catalog, id: confirmation.id }}
          title={`${confirmation.operation === "catalog-delete" ? "Hapus permanen" : "Nonaktifkan"} ${confirmation.name}?`}
          onClose={() => setConfirmation(null)}
        />
      )}
    </section>
  );
}
