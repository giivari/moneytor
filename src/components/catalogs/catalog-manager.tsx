"use client";

import { useState } from "react";
import { CURATED_PAYMENT_NETWORKS, CURATED_PROVIDERS, resolveProviderMark } from "@/lib/domain/provider-marks";
import { financeRequest } from "@/lib/finance/client";
import type { Catalog, CatalogRecord } from "@/lib/finance/types";
import { sortNamed } from "@/lib/list-order";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LifecycleConfirmation } from "../shared/ui/lifecycle-confirmation";
import { CatalogCreateForm } from "./catalog-create-form";
import { CatalogFlatList } from "./catalog-flat-list";
import { CategoryTreeList } from "./category-tree-list";

export function CatalogManager({ catalog, items }: { catalog: Catalog; items: CatalogRecord[] }) {
  const { refresh, notify, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const isCategory = catalog === "transactionCategories";

  const [archived, setArchived] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<"all" | "expense" | "income">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreatingRoot, setIsCreatingRoot] = useState(false);
  const [rootScope, setRootScope] = useState<"income" | "expense">("expense");
  const [name, setName] = useState("");
  const [confirmation, setConfirmation] = useState<{ id: string; name: string; operation: "catalog-archive" | "catalog-delete" } | null>(null);
  const [pendingId, setPendingId] = useState("");
  const [operationPending, setOperationPending] = useState("");
  const [error, setError] = useState("");

  function stopEditing() {
    setEditingId(null);
    setIsCreatingRoot(false);
    setName("");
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
          ? "Pilihan dipulihkan."
          : operation === "catalog-archive"
            ? "Pilihan dinonaktifkan."
            : operation === "catalog-rename"
              ? "Nama diperbarui."
              : "Pilihan ditambahkan."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan.");
    } finally {
      finish();
    }
  }

  function startRename(item: CatalogRecord) {
    setEditingId(item.id);
    setName(item.displayName);
    setIsCreatingRoot(false);
    setConfirmation(null);
    setError("");
  }

  function startNewRoot(scope: "income" | "expense") {
    setIsCreatingRoot(true);
    setRootScope(scope);
    setName("");
    setEditingId(null);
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

  const shownItems = isCategory && scopeFilter !== "all" ? visibleItems.filter((item) => item.appliesTo === scopeFilter) : visibleItems;

  return (
    <section className="settings-detail-surface" aria-label="Daftar pilihan">
      <fieldset className="finance-fieldset" disabled={pending || refreshing} aria-busy={pending || refreshing}>
        <div className="settings-catalog-toolbar">
          {isCategory && (
            <div className="segmented" role="group" aria-label="Pilih jenis kategori">
              {([["all", "Semua"], ["expense", "Pengeluaran"], ["income", "Pemasukan"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={scopeFilter === value} onClick={() => setScopeFilter(value)}>{label}</button>
              ))}
            </div>
          )}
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
        </div>

        {isCategory ? (
          <CategoryTreeList
            visibleItems={visibleItems}
            scopeFilter={scopeFilter}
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

        {!shownItems.length && (
          <p className="settings-catalog-empty">
            {archived ? "Belum ada pilihan yang dinonaktifkan." : "Belum ada pilihan aktif."}
          </p>
        )}

        {archived && visibleItems.some((item) => !item.isBuiltIn && !item.canDelete) && (
          <p className="finance-hint">Pilihan yang sudah dipakai tidak dapat dihapus permanen. Aktifkan kembali untuk menggunakannya.</p>
        )}

        <CatalogCreateForm
          isCategory={isCategory}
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
