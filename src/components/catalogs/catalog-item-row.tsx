"use client";

import type { ReactNode } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { BusyLabel } from "../shared/ui/busy-label";

export type CatalogRowState = {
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

/**
 * Satu pilihan katalog: ikon, nama, tanda bila dibuat sendiri, lalu tindakannya. Isian nama terbuka di bawah barisnya.
 * Di ponsel barisnya hanya memuat "Ubah"; menonaktifkan, mengaktifkan, dan menghapus ada di bawah isian itu.
 */
export function CatalogItemRow({ item, mark, context, lockable = true, state }: {
  item: CatalogRecord; mark: ReactNode; context: string;
 /** Boleh dinonaktifkan. */ lockable?: boolean; state: CatalogRowState;
}) {
  const { editingId, name, pending, pendingId, operationPending } = state;
  const editable = !item.isBuiltIn && editingId !== item.id;
  const lifecycle = !lockable ? null : item.isActive
    ? <button type="button" className="row-action" data-tone="danger" aria-label={`Nonaktifkan ${item.displayName}`} onClick={() => { state.onConfirm(item, "catalog-archive"); state.onStopEditing(); }}>Nonaktifkan</button>
    : <>
      <button type="button" className="row-action" aria-label={`Aktifkan ${item.displayName}`} aria-busy={pending && pendingId === item.id} onClick={() => state.onRestore(item.id)}>
        <BusyLabel busy={pending && pendingId === item.id} busyText="Mengaktifkan…">Aktifkan</BusyLabel>
      </button>
      {item.canDelete && <button type="button" className="row-action" data-tone="danger" aria-label={`Hapus permanen ${item.displayName}`} onClick={() => state.onConfirm(item, "catalog-delete")}>Hapus permanen</button>}
    </>;
  return <>
    <div className="list-row settings-catalog-row" data-row>
      {mark}
      <span className="list-copy">
        <strong className="list-cut" title={item.displayName}>{item.displayName}</strong>
        {context && <small className="list-cut" title={context}>{context}</small>}
      </span>
      {(editable || lockable) && <div className="settings-catalog-actions">
        {editable && <button type="button" className="row-action" onClick={() => state.onStartRename(item)} aria-label={`Ubah nama ${item.displayName}`}>Ubah</button>}
        <span className="settings-catalog-actions wide-only">{lifecycle}</span>
      </div>}
    </div>
    {editingId === item.id && <form className="settings-catalog-editor" onSubmit={(event) => { event.preventDefault(); state.onRename(item.id, name); }}>
      <label className="field"><span>Nama baru</span><input autoFocus required maxLength={120} value={name} onChange={(event) => state.onNameChange(event.target.value)} /></label>
      <div className="settings-catalog-editor-actions">
        <button type="button" className="finance-secondary" onClick={state.onStopEditing}>Batal</button>
        <button type="submit" className="finance-secondary" aria-busy={pending}><BusyLabel busy={pending && operationPending === "catalog-rename"} busyText="Memperbarui…">Simpan nama</BusyLabel></button>
      </div>
      <div className="settings-catalog-editor-actions phone-only">{lifecycle}</div>
    </form>}
  </>;
}
