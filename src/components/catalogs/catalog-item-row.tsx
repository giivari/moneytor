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

/** Satu pilihan katalog: ikon, nama di atas keterangan, tindakan. Isian namanya terbuka di bawah barisnya. */
export function CatalogItemRow({ item, mark, context, contextTitle, actions, lockable = true, children, state }: {
  item: CatalogRecord; mark: ReactNode; context: string; contextTitle?: string;
  /** Tindakan khusus sebelum Ubah. */ actions?: ReactNode; /** Boleh dinonaktifkan. */ lockable?: boolean; children?: ReactNode; state: CatalogRowState;
}) {
  const { editingId, name, pending, pendingId, operationPending } = state;
  const editable = !item.isBuiltIn && editingId !== item.id;
  return <>
    <div className="list-row settings-catalog-row" data-row data-child={Boolean(item.parentId) || undefined}>
      {mark}
      <span className="list-copy">
        <strong className="list-cut" title={item.displayName}>{item.displayName}</strong>
        <small className="list-cut" title={contextTitle ?? context}>{context}</small>
      </span>
      <div className="settings-catalog-actions">
        {actions}
        {editable && <button type="button" className="row-action" onClick={() => state.onStartRename(item)} aria-label={`Ubah nama ${item.displayName}`}>Ubah</button>}
        {lockable && (item.isActive
          ? <button type="button" className="row-action" data-tone="danger" aria-label={`Nonaktifkan ${item.displayName}`} onClick={() => { state.onConfirm(item, "catalog-archive"); state.onStopEditing(); }}>Nonaktifkan</button>
          : <>
            <button type="button" className="row-action" aria-label={`Aktifkan ${item.displayName}`} aria-busy={pending && pendingId === item.id} onClick={() => state.onRestore(item.id)}>
              <BusyLabel busy={pending && pendingId === item.id} busyText="Mengaktifkan…">Aktifkan</BusyLabel>
            </button>
            {item.canDelete && <button type="button" className="row-action" data-tone="danger" onClick={() => state.onConfirm(item, "catalog-delete")}>Hapus permanen</button>}
          </>)}
      </div>
    </div>
    {editingId === item.id && <form className="settings-catalog-editor" onSubmit={(event) => { event.preventDefault(); state.onRename(item.id, name); }}>
      <label className="field"><span>Nama baru</span><input autoFocus required maxLength={120} value={name} onChange={(event) => state.onNameChange(event.target.value)} /></label>
      <div className="settings-catalog-editor-actions">
        <button type="button" className="finance-secondary" onClick={state.onStopEditing}>Batal</button>
        <button type="submit" className="finance-secondary" aria-busy={pending}><BusyLabel busy={pending && operationPending === "catalog-rename"} busyText="Memperbarui…">Simpan nama</BusyLabel></button>
      </div>
    </form>}
    {children}
  </>;
}
