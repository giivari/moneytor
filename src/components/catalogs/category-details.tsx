"use client";

import { useState, type FormEvent } from "react";
import { financeRequest } from "@/lib/finance/client";
import type { CatalogRecord, CategoryNature } from "@/lib/finance/types";
import { BusyLabel } from "../shared/ui/busy-label";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { CATEGORY_NATURE_LABELS } from "../shared/ui/inline-catalog-select";
import { LifecycleConfirmation } from "../shared/ui/lifecycle-confirmation";

const catalog = "transactionCategories";
const NATURES: readonly CategoryNature[] = ["need", "want", "obligation", "social", "saving"];
type Editing = "add" | "rename" | "nature";

export const natureName = (item: CatalogRecord) => (item.effectiveNature ? CATEGORY_NATURE_LABELS[item.effectiveNature] : "Tanpa sifat");

/** Rincian satu kategori di panel samping: faktanya, lalu semua tindakannya. Isian menggantikan deretan tombol selama dibuka. */
export function CategoryDetails({ item, parent, childCount }: { item: CatalogRecord; /** Kategori utamanya, bila ini subkategori. */ parent?: CatalogRecord; childCount: number }) {
  const { refresh, notify, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [value, setValue] = useState("");
  const [confirming, setConfirming] = useState<"catalog-archive" | "catalog-delete" | null>(null);
  const [error, setError] = useState("");
  const expense = item.appliesTo === "expense", alias = Boolean(item.parentId), busy = pending || refreshing;

  function edit(next: Editing) {
    setEditing(next);
    setValue(next === "rename" ? item.displayName : next === "nature" ? item.natureOverride ?? "" : "");
    setError("");
  }
  async function run(operation: string, body: Record<string, unknown>, done: string) {
    if (refreshing || !begin()) return;
    setError("");
    try {
      await financeRequest(operation, body);
      setEditing(null);
      refresh();
      notify(done);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan.");
    } finally {
      finish();
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (editing === "add") void run("catalog-create", { catalog, displayName: value, appliesTo: item.appliesTo ?? "expense", parentId: item.parentId ?? item.id }, `${value.trim()} ditambahkan.`);
    if (editing === "rename") void run("catalog-rename", { catalog, id: item.id, displayName: value }, "Nama diperbarui.");
    if (editing === "nature") void run("category-nature", { id: item.id, nature: value || null }, `Sifat ${item.displayName} diperbarui.`);
  }

  const under = parent?.displayName ?? item.displayName;
  const addLabel = alias ? "Tambah alias" : "Tambah subkategori";
  return <div className="detail-panel">
    <dl className="detail-facts">
      <div><dt>Untuk</dt><dd>{expense ? "Pengeluaran" : "Pemasukan"}</dd></div>
      {parent ? <div><dt>Kategori utama</dt><dd>{parent.displayName}</dd></div> : <div><dt>Subkategori</dt><dd>{childCount || "Belum ada"}</dd></div>}
      {expense && <div><dt>Sifat</dt><dd>{natureName(item)}{item.natureOverride ? " (diubah)" : ""}</dd></div>}
      <div><dt>Asal</dt><dd>{item.isBuiltIn ? "Bawaan, namanya tetap" : "Buatan sendiri"}</dd></div>
      {!item.isActive && <div><dt>Status</dt><dd>Dinonaktifkan</dd></div>}
    </dl>
    {editing ? <form className="detail-form" onSubmit={save}>
      {editing === "nature"
        ? <label className="field"><span>Sifat {item.displayName}</span>
          <select autoFocus value={value} onChange={(event) => setValue(event.target.value)}>
            <option value="">Ikuti bawaan</option>
            {NATURES.map((nature) => <option key={nature} value={nature}>{CATEGORY_NATURE_LABELS[nature]}</option>)}
          </select></label>
        : <label className="field"><span>{editing === "rename" ? "Nama baru" : `${alias ? "Alias" : "Subkategori"} baru di ${under}`}</span>
          <input autoFocus required maxLength={120} value={value} placeholder={editing === "add" ? (alias ? "Mis. Warung Bu Siti" : "Nama subkategori") : undefined} onChange={(event) => setValue(event.target.value)} /></label>}
      <div className="detail-actions">
        <button type="button" className="finance-secondary" disabled={busy} onClick={() => { setEditing(null); setError(""); }}>Batal</button>
        <button type="submit" className="finance-secondary" disabled={busy} aria-busy={pending}><BusyLabel busy={pending} busyText="Menyimpan…">Simpan</BusyLabel></button>
      </div>
    </form> : <>
      <div className="detail-actions">
        {item.isActive ? <>
          <button type="button" className="finance-secondary" disabled={busy} onClick={() => edit("add")}>{addLabel}</button>
          {expense && <button type="button" className="finance-secondary" disabled={busy} onClick={() => edit("nature")}>Ubah sifat</button>}
        </> : <button type="button" className="finance-secondary" disabled={busy} aria-busy={pending} onClick={() => void run("catalog-restore", { catalog, id: item.id }, "Kategori diaktifkan lagi.")}><BusyLabel busy={pending} busyText="Mengaktifkan…">Aktifkan</BusyLabel></button>}
        {!item.isBuiltIn && <button type="button" className="finance-secondary" disabled={busy} onClick={() => edit("rename")}>Ubah nama</button>}
      </div>
      {item.isActive && <button type="button" className="text-link detail-quiet" data-tone="danger" disabled={busy} onClick={() => setConfirming("catalog-archive")}>Nonaktifkan</button>}
      {!item.isActive && item.canDelete && <button type="button" className="text-link detail-quiet" data-tone="danger" disabled={busy} onClick={() => setConfirming("catalog-delete")}>Hapus permanen</button>}
    </>}
    {error && <p className="finance-error" role="alert">{error}</p>}
    {confirming && <LifecycleConfirmation operation={confirming} body={{ catalog, id: item.id }} title={`${confirming === "catalog-delete" ? "Hapus permanen" : "Nonaktifkan"} ${item.displayName}?`} onClose={() => setConfirming(null)} />}
  </div>;
}
