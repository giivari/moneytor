"use client";

import { useState } from "react";
import { InlineCatalogSelect } from "../shared/ui/inline-catalog-select";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { inputToMinor, minorToInput } from "@/lib/finance/format";
import { isDedicatedCategory } from "@/lib/domain/catalog";
import type { PlanKind, ReservePurpose } from "@/lib/domain/planning";
import type { PlanningData, PlanningItem } from "@/lib/planning/repository";
import { errorMessage, kinds, purposeNames, usePlanningRequest, type Position, type Source } from "./planning-shared";

export function PlanningForm({ kind, initial, data, sources, positions, today, onClose }: {
  kind: PlanKind; initial?: PlanningItem; data: PlanningData; sources: Source[]; positions: Position[]; today: string; onClose: () => void;
}) {
  const dialog = useFinanceDialog(onClose), send = usePlanningRequest();
  const { refresh, notify } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const [error, setError] = useState("");
  const [name, setName] = useState(initial?.title ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? data.currencies[0]?.code ?? "IDR");
  const exponent = data.currencies.find((row) => row.code === currency)?.exponent ?? 0;
  const [labelId, setLabelId] = useState(initial?.labelId ?? data.labels.find((row) => row.kind === kind && row.isActive)?.id ?? "");
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [savingLabel, setSavingLabel] = useState(false);
  const [localLabels, setLocalLabels] = useState<{ id: string; displayName: string }[]>([]);
  const [number, setNumber] = useState(initial ? minorToInput(initial.kind === "budget" ? initial.limitMinor : initial.kind === "goal" ? initial.targetMinor : initial.amountMinor, initial.exponent) : "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [categoryId, setCategoryId] = useState(initial?.kind === "budget" ? initial.categoryId ?? "" : "");
  const monthStart = `${today.slice(0,7)}-01`;
  const nextMonth = new Date(`${monthStart}T00:00:00Z`); nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
  const [periodStart, setPeriodStart] = useState(initial?.kind === "budget" ? initial.periodStart : monthStart);
  const [periodEnd, setPeriodEnd] = useState(initial?.kind === "budget" ? initial.periodEnd : nextMonth.toISOString().slice(0,10));
  const [targetOn, setTargetOn] = useState(initial?.kind === "goal" ? initial.targetOn ?? "" : "");
  const [dueOn, setDueOn] = useState(initial?.kind === "obligation" ? initial.dueOn : "");
  const [purpose, setPurpose] = useState<ReservePurpose>(initial?.kind === "reserve" ? initial.purpose : "general");
  const [sourceAssetId, setSourceAssetId] = useState(initial?.kind === "reserve" ? initial.sourceAssetId ?? "" : "");
  const [goalId, setGoalId] = useState(initial?.kind === "reserve" ? initial.goalId ?? "" : "");
  const [obligationId, setObligationId] = useState(initial?.kind === "reserve" ? initial.obligationId ?? "" : "");
  const activeGoals = data.goals.filter((row) => row.isActive && row.currency === currency);
  const openObligations = data.obligations.filter((row) => row.status === "open" && row.currency === currency);
  const eligibleSources = sources.filter((row) => row.currency === currency);
  const currentPosition = positions.find((row) => row.currency === currency);
  let allocationWarning = "";
  if (kind === "reserve" && number) {
    try {
      const current = data.reserves.filter((row) => row.isActive && row.currency === currency && row.id !== initial?.id)
        .reduce((total,row) => total + BigInt(row.amountMinor),0n);
      const proposed = BigInt(inputToMinor(number,exponent));
      if (currentPosition && current + proposed > BigInt(currentPosition.eligibleMinor)) allocationWarning = "Total cadangan melebihi dana yang dapat digunakan. Saldo tidak berubah, tetapi Spendable akan negatif.";
      const source = eligibleSources.find((row) => row.id === sourceAssetId);
      if (source && proposed > BigInt(source.balanceMinor)) allocationWarning = "Cadangan ini melebihi saldo aset sumber. Anda tetap dapat menyimpan; periksa alokasinya.";
    } catch { /* input error is shown on submission */ }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!begin()) return; setError("");
    try {
      const amountMinor = inputToMinor(number,exponent);
      const common = { action: `save-${kind}`,id: initial?.id,version: initial?.version,
        labelId,title: name,currency,note: note || undefined };
      const specific = kind === "budget" ? { limitMinor: amountMinor,periodStart,periodEnd,categoryId: categoryId || undefined }
        : kind === "goal" ? { targetMinor: amountMinor,targetOn: targetOn || undefined }
        : kind === "reserve" ? { amountMinor,purpose,sourceAssetId: sourceAssetId || undefined,
          goalId: purpose === "goal" ? goalId || undefined : undefined,obligationId: purpose === "obligation" ? obligationId || undefined : undefined }
        : { amountMinor,dueOn };
      await send({ ...common,...specific });
      notify(initial ? "Rencana diperbarui." : "Rencana ditambahkan."); refresh(); onClose();
    } catch (cause) { setError(errorMessage(cause)); } finally { finish(); }
  }
  return <dialog ref={dialog} className="finance-dialog planning-dialog" aria-labelledby="planning-form-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <div className="planning-dialog-heading"><h2 id="planning-form-title">{initial ? "Ubah" : "Tambah"} {kinds.find((row) => row.kind === kind)!.name.toLowerCase()}</h2>
      <button type="button" className="finance-secondary" aria-label="Tutup" disabled={pending} onClick={() => dialog.current?.close()}>×</button></div>
    <form onSubmit={(event) => void save(event)}>
      <label className="field"><span>Nama</span><input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <div className="planning-form-grid"><div className="inline-catalog-select"><label className="field"><span>Jenis</span><select value={labelId} onChange={(event) => {
        if (event.target.value === "__create_new__") { setCreatingLabel(true); return; }
        setLabelId(event.target.value);
      }} required>
        {data.labels.filter((row) => row.kind === kind && (row.isActive || row.id === initial?.labelId)).map((row) => <option value={row.id} key={row.id}>{row.displayName}</option>)}
        {localLabels.filter((created) => !data.labels.some((row) => row.id === created.id)).map((row) => <option value={row.id} key={row.id}>{row.displayName}</option>)}
        <option value="__create_new__">+ Tambah jenis rencana baru…</option></select></label>
        {creatingLabel && <div className="inline-catalog-creator"><div className="inline-field-action"><label className="field"><span>Jenis rencana baru</span><input autoFocus maxLength={120} disabled={savingLabel} value={newLabelName} onChange={(e) => setNewLabelName(e.target.value)} onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (newLabelName.trim() && !savingLabel) { setSavingLabel(true); void send({ action: "label-save", kind, displayName: newLabelName.trim() }).then((res) => { setLocalLabels((prev) => [...prev, { id: res.id, displayName: newLabelName.trim() }]); setLabelId(res.id); setNewLabelName(""); setCreatingLabel(false); notify("Jenis rencana ditambahkan."); refresh(); }).catch((err) => setError(errorMessage(err))).finally(() => setSavingLabel(false)); } }
        }} /></label>
        <button type="button" className="button-primary" disabled={savingLabel || !newLabelName.trim()} onClick={() => { setSavingLabel(true); void send({ action: "label-save", kind, displayName: newLabelName.trim() }).then((res) => { setLocalLabels((prev) => [...prev, { id: res.id, displayName: newLabelName.trim() }]); setLabelId(res.id); setNewLabelName(""); setCreatingLabel(false); notify("Jenis rencana ditambahkan."); refresh(); }).catch((err) => setError(errorMessage(err))).finally(() => setSavingLabel(false)); }}>{savingLabel ? <LoadingIndicator>Menambah…</LoadingIndicator> : "Tambah"}</button>
        <button type="button" className="finance-secondary" disabled={savingLabel} onClick={() => { setCreatingLabel(false); setNewLabelName(""); }}>Batal</button></div></div>}
      </div>
        <label className="field"><span>Mata uang</span><select value={currency} disabled={!!initial} onChange={(event) => { setCurrency(event.target.value); setSourceAssetId(""); setGoalId(""); setObligationId(""); }}>
          {data.currencies.map((row) => <option value={row.code} key={row.code}>{row.code}</option>)}</select></label></div>
      <label className="field"><span>{kind === "budget" ? "Batas pengeluaran" : kind === "goal" ? "Target tabungan" : kind === "reserve" ? "Jumlah yang disisihkan" : "Jumlah kewajiban"}</span>
        <input inputMode="decimal" value={number} onChange={(event) => setNumber(event.target.value)} required placeholder="0" /></label>
      {kind === "budget" && <><div className="planning-form-grid"><label className="field"><span>Mulai (termasuk)</span><input type="date" required value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label>
        <label className="field"><span>Akhir (tidak termasuk)</span><input type="date" required value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label></div>
        <InlineCatalogSelect
          label="Kategori (opsional)"
          catalog="transactionCategories"
          appliesTo="expense"
          value={categoryId}
          emptyLabel="Semua pengeluaran"
          items={data.categories
            .filter((row) => !isDedicatedCategory({ displayName: row.name }) || (initial?.kind === "budget" && row.id === initial.categoryId))
            .map((row) => ({ id: row.id, displayName: row.name }))}
          extraOptions={initial?.kind === "budget" && initial.categoryId && !data.categories.some((row) => row.id === initial.categoryId)
            ? <option value={initial.categoryId}>{initial.categoryName} · diarsipkan</option>
            : undefined}
          onChange={setCategoryId}
        /></>}
      {kind === "goal" && <label className="field"><span>Tanggal target (opsional)</span><input type="date" value={targetOn} onChange={(event) => setTargetOn(event.target.value)} /></label>}
      {kind === "obligation" && <label className="field"><span>Jatuh tempo</span><input type="date" required value={dueOn} onChange={(event) => setDueOn(event.target.value)} /></label>}
      {kind === "reserve" && <><label className="field"><span>Tujuan cadangan</span><select value={purpose} onChange={(event) => { setPurpose(event.target.value as ReservePurpose); setGoalId(""); setObligationId(""); }}>
        {Object.entries(purposeNames).map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="field"><span>Aset sumber (opsional)</span><select value={sourceAssetId} onChange={(event) => setSourceAssetId(event.target.value)}><option value="">Pool dana {currency}</option>
          {eligibleSources.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        {purpose === "goal" && <label className="field"><span>Target terkait</span><select value={goalId} onChange={(event) => setGoalId(event.target.value)} required><option value="">Pilih target</option>
          {activeGoals.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>}
        {purpose === "obligation" && <label className="field"><span>Kewajiban terkait</span><select value={obligationId} onChange={(event) => setObligationId(event.target.value)} required><option value="">Pilih kewajiban</option>
          {openObligations.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>}
        {allocationWarning && <p className="planning-warning-copy" role="status">{allocationWarning}</p>}</>}
      <label className="field"><span>Catatan (opsional)</span><textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} /></label>
      <p className="finance-hint">{kind === "budget" ? "Batas hanya membandingkan pengeluaran. Tidak ada dana yang disisihkan." : kind === "goal" ? "Kemajuan hanya berasal dari cadangan yang ditautkan." : kind === "reserve" ? "Cadangan mengurangi Spendable tanpa memindahkan uang." : "Menandai selesai tidak mencatat pembayaran. Catat transaksi terpisah."}</p>
      {error && <p className="finance-error" role="alert">{error}</p>}
      <div className="finance-actions"><button type="button" className="finance-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
        <button type="submit" className="button-primary" disabled={pending} aria-busy={pending}>{pending ? <LoadingIndicator>Menyimpan...</LoadingIndicator> : "Simpan"}</button></div>
    </form>
  </dialog>;
}

export function ConfirmAction({ item, action, onClose }: { item: PlanningItem; action: "archive" | "settle" | "cancel" | "delete"; onClose: () => void }) {
  const dialog = useFinanceDialog(onClose), send = usePlanningRequest();
  const { notify,refresh } = useFinanceFeedback(); const { pending,begin,finish } = useMutationPending();
  const [error,setError] = useState("");
  const label = action === "delete" ? "Hapus" : action === "archive" ? item.kind === "reserve" ? "Lepaskan cadangan" : "Arsipkan" : action === "settle" ? "Tandai selesai" : "Batalkan kewajiban";
  async function confirm() {
    if (!begin()) return; setError("");
    try { await send({ action,kind: item.kind,id: item.id,version: item.version });
      notify(action === "delete" ? "Rencana berhasil dihapus." : action === "archive" ? "Rencana diarsipkan dan dapat dipulihkan." : "Status kewajiban diperbarui."); refresh(); onClose(); }
    catch (cause) { setError(errorMessage(cause)); } finally { finish(); }
  }
  return <dialog ref={dialog} className="security-confirm" aria-labelledby="planning-confirm-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id="planning-confirm-title">{label} {item.title}?</h2>
    <p>{action === "delete" ? "Rencana ini dikeluarkan dari daftar aktif dan cadangannya dilepas. Riwayatnya tetap tersimpan dan dapat dipulihkan." : action === "archive" ? "Rencana tidak lagi memengaruhi ringkasan. Riwayat tetap ada dan dapat dipulihkan." : "Status Planning berubah, tetapi tidak ada transaksi atau saldo aset yang berubah. Cadangan terkait tetap disisihkan sampai dilepaskan."}</p>
    {error && <p className="finance-error" role="alert">{error}</p>}
    <div className="security-confirm-actions"><button autoFocus type="button" className="finance-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
      <button type="button" className={action === "settle" ? "finance-secondary planning-success" : "planning-warning"} disabled={pending} aria-busy={pending} onClick={() => void confirm()}>{pending ? <LoadingIndicator>Menyimpan...</LoadingIndicator> : label}</button></div>
  </dialog>;
}
