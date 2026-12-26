"use client";

import { useEffect, useRef, useState } from "react";
import { financeRequest } from "@/lib/finance/client";
import type { CatalogRecord } from "@/lib/finance/types";
import { BusyLabel } from "../../shared/ui/busy-label";
import { useFinanceFeedback } from "../../shared/ui/finance-feedback";
import { afterBackLayer } from "../../shared/ui/use-back-layer";
import { similarCategory } from "./category-search";
import type { CategoryChoices } from "./use-category-choices";

/** Tambah kategori baru; bila ada yang mirip, yang sudah ada ditawarkan lebih dulu. */
export function CategoryCreate({ kind, choices, startName, onCancel, onPick, onCreated }: {
  kind: "expense" | "income"; choices: CategoryChoices; startName: string; onCancel: () => void; onPick: (id: string) => void; onCreated: () => void;
}) {
  const { notify, refresh } = useFinanceFeedback();
  const [name, setName] = useState(startName);
  const [parentId, setParentId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const similar = similarCategory(choices.all, name);
  // Kategori yang belum jadi menahan form: tanpa ini transaksinya tersimpan dengan kategori sebelumnya.
  useEffect(() => { field.current?.setCustomValidity("Selesaikan atau batalkan kategori baru dulu."); }, []);

  async function save() {
    const displayName = name.trim();
    if (!displayName || saving) return;
    setSaving(true);
    setError("");
    try {
      const { item } = await financeRequest<{ item: CatalogRecord }>("catalog-create", {
        catalog: "transactionCategories", displayName, appliesTo: kind, ...(parentId ? { parentId } : {}),
      });
      choices.addCreated({ ...item, appliesTo: kind, parentId: item.parentId ?? (parentId || null) });
      onCreated();
      notify(`${item.displayName} berhasil ditambahkan.`);
      onPick(item.id);
      afterBackLayer(refresh);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kategori gagal ditambahkan.");
      setSaving(false);
    }
  }

  return (
    <div className="entry-create" role="group" aria-label="Tambah kategori baru" onKeyDown={(event) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      if (event.key === "Enter" && !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Enter") void save(); else if (!saving) onCancel();
    }}>
      <label className="field"><span>Nama kategori baru</span>
        <input ref={field} autoFocus maxLength={120} disabled={saving} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field"><span>Letakkan di bawah</span>
        <select disabled={saving} value={parentId} onChange={(event) => setParentId(event.target.value)}>
          <option value="">Tidak ada (kategori utama)</option>
          {choices.all.filter((item) => !item.parentId).map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}
        </select>
      </label>
      <div className="category-similar" role="status">
        {similar && <><span>Mungkin maksud Anda: <strong>{similar.displayName}</strong></span>
          <button type="button" className="finance-secondary" disabled={saving} aria-label={`Pakai ${similar.displayName}`} onClick={() => onPick(similar.id)}>Pakai</button></>}
      </div>
      <div className="entry-create-actions">
        <button type="button" className="finance-secondary" disabled={saving} onClick={onCancel}>Batal</button>
        <button type="button" className="finance-secondary" disabled={saving || !name.trim()} onClick={() => void save()}><BusyLabel busy={saving} busyText="Menambah…">Tambah</BusyLabel></button>
      </div>
      {error && <p className="finance-error" role="alert">{error}</p>}
    </div>
  );
}
