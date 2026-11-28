"use client";

import { useState } from "react";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import type { PlanKind } from "@/lib/domain/planning";
import type { PlanningData, PlanningLabel } from "@/lib/planning/repository";
import { errorMessage, kinds, usePlanningRequest } from "./planning-shared";

export function LabelManager({ data }: { data: PlanningData }) {
  const send = usePlanningRequest(), { notify,refresh } = useFinanceFeedback(), { pending,begin,finish } = useMutationPending();
  const [kind,setKind] = useState<PlanKind>("budget"), [name,setName] = useState(""), [editing,setEditing] = useState<string | null>(null);
  const [archive,setArchive] = useState<PlanningLabel | null>(null), [error,setError] = useState("");
  async function act(body: Record<string,unknown>, success: string) {
    if (!begin()) return; setError("");
    try { await send(body); notify(success); refresh(); setName(""); setEditing(null); setArchive(null); }
    catch (cause) { setError(errorMessage(cause)); } finally { finish(); }
  }
  return <details className="planning-labels"><summary>Kelola jenis rencana</summary><div className="configuration-grid"><div className="compact-management-body"><p className="finance-hint supporting-prose">Jenis bawaan tersedia; jenis buatan sendiri dapat ditambah, diubah, diarsipkan, dan dipulihkan.</p>
    <label className="field"><span>Kelompok</span><select value={kind} onChange={(event) => { setKind(event.target.value as PlanKind); setName(""); setEditing(null); }}>
      {kinds.map((row) => <option value={row.kind} key={row.kind}>{row.name}</option>)}</select></label>
    <div className="planning-label-list">{data.labels.filter((row) => row.kind === kind).map((row) => <div className="planning-label-row compact-management-item data-list-row data-list-row--actions" key={row.id}><span>{row.displayName} <small>{row.isBuiltIn ? "Bawaan" : row.isActive ? "Kustom" : "Diarsipkan"}</small></span>
      {!row.isBuiltIn && <span className="planning-row-actions compact-management-actions"><button type="button" className="finance-secondary" disabled={pending} onClick={() => { setEditing(row.id); setName(row.displayName); }}>Ubah</button>
        <button type="button" className="finance-secondary" disabled={pending} onClick={() => row.isActive ? setArchive(row) : void act({ action: "label-restore",id: row.id },"Jenis dipulihkan.")}>{pending ? <LoadingIndicator>Memproses...</LoadingIndicator> : row.isActive ? "Arsipkan" : "Pulihkan"}</button></span>}</div>)}</div>
    <form className="planning-label-form compact-form-block" onSubmit={(event) => { event.preventDefault(); void act({ action: "label-save",kind,id: editing ?? undefined,displayName: name },editing ? "Jenis diperbarui." : "Jenis ditambahkan."); }}><div className="inline-field-action">
      <label className="field"><span>{editing ? "Ubah nama jenis" : "Jenis baru"}</span><input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <button type="submit" className="finance-secondary" disabled={pending} aria-busy={pending}>{pending ? <LoadingIndicator>Menyimpan...</LoadingIndicator> : editing ? "Simpan" : "Tambah jenis"}</button></div>
      {editing && <button type="button" className="finance-text-button" onClick={() => { setEditing(null); setName(""); }}>Batal</button>}</form>
    {archive && <div className="finance-confirm"><p>Arsipkan {archive.displayName}? Jenis tidak tersedia untuk rencana baru, tetapi tetap tercatat dan dapat dipulihkan.</p>
      <button type="button" className="finance-secondary" disabled={pending} onClick={() => setArchive(null)}>Batal</button>
      <button type="button" className="planning-warning" disabled={pending} aria-busy={pending} onClick={() => void act({ action: "label-archive",id: archive.id },"Jenis diarsipkan.")}>{pending ? <LoadingIndicator>Mengarsipkan...</LoadingIndicator> : "Arsipkan"}</button></div>}
    {error && <p className="finance-error" role="alert">{error}</p>}
  </div></div></details>;
}
