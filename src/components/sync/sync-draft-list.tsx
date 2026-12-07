"use client";

import { useState } from "react";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import {
  SYNC_PROVIDERS,
  SYNC_PROVIDER_LABELS,
  type SyncDraftKind,
  type SyncDraftRecord,
  type SyncProvider,
  type SyncWorkspaceData,
} from "@/lib/sync/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { Card, Chip, shortDate } from "../shared/ui/ui";

type DraftEditState = {
  kind: SyncDraftKind;
  sourceAssetId: string;
  destinationAssetId: string;
  categoryId: string;
  amount: string;
  fee: string;
  note: string;
};

function initialDraftState(draft: SyncDraftRecord, defaultAssetId: string): DraftEditState {
  const assetId = draft.suggestedAssetId ?? defaultAssetId;
  const baseNote = draft.note && !draft.merchantName.includes(draft.note)
    ? `${draft.merchantName} · ${draft.note}`
    : draft.merchantName;
  return {
    kind: draft.kind,
    sourceAssetId: draft.kind === "income" ? "" : assetId,
    destinationAssetId: draft.kind === "income" ? assetId : "",
    categoryId: draft.suggestedCategoryId ?? "",
    amount: minorToInput(draft.amountMinor, draft.exponent),
    fee: BigInt(draft.feeMinor) > 0n ? minorToInput(draft.feeMinor, draft.exponent) : "",
    note: baseNote.slice(0, 300),
  };
}

function formatWibTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function SyncDraftList({
  workspace,
  assets,
  categories,
  onSyncUpdate,
}: {
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  onSyncUpdate: (next: SyncWorkspaceData) => void;
}) {
  const { notify, refresh, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const [filter, setFilter] = useState<"all" | SyncProvider>("all");
  const [edits, setEdits] = useState<Record<string, DraftEditState>>({});
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteSubject, setPasteSubject] = useState("");
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState("");

  const activeAssets = assets.filter((a) => a.isActive);
  const defaultAssetId = activeAssets[0]?.id ?? "";
  const pendingDrafts = workspace.drafts.filter((d) => d.status === "pending");
  const resolvedDrafts = workspace.drafts.filter((d) => d.status !== "pending");
  const visiblePending =
    filter === "all" ? pendingDrafts : pendingDrafts.filter((d) => d.provider === filter);

  function getEdit(draft: SyncDraftRecord): DraftEditState {
    return edits[draft.id] ?? initialDraftState(draft, defaultAssetId);
  }

  function updateEdit(draft: SyncDraftRecord, patch: Partial<DraftEditState>) {
    const current = getEdit(draft);
    setEdits((prev) => ({ ...prev, [draft.id]: { ...current, ...patch } }));
  }

  async function reloadWorkspace() {
    const fresh = await requestJson<SyncWorkspaceData>("/api/sync", { cache: "no-store" });
    onSyncUpdate(fresh);
  }

  async function handleConfirm(draft: SyncDraftRecord) {
    if (refreshing || !begin()) return;
    setError("");
    setActiveId(draft.id);
    try {
      const form = getEdit(draft);
      const amountMinor = inputToMinor(form.amount, draft.exponent);
      const feeMinor = form.fee.trim() ? inputToMinor(form.fee, draft.exponent) : "0";
      await requestJson<{ activityId: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          id: draft.id,
          kind: form.kind,
          amountMinor,
          feeMinor,
          sourceAssetId: form.kind === "income" ? undefined : form.sourceAssetId,
          destinationAssetId: form.kind === "expense" ? undefined : form.destinationAssetId,
          categoryId: form.kind === "transfer" ? undefined : form.categoryId || undefined,
          occurredAt: draft.occurredAt,
          note: form.note,
        }),
        cache: "no-store",
      });
      await reloadWorkspace();
      notify("Draft berhasil dikonfirmasi dan dicatat ke Buku Mutasi.");
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal mengonfirmasi draft.");
    } finally {
      finish();
      setActiveId("");
    }
  }

  async function handleDismiss(draft: SyncDraftRecord) {
    if (refreshing || !begin()) return;
    setError("");
    setActiveId(draft.id);
    try {
      await requestJson<{ ok: true }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss", id: draft.id }),
        cache: "no-store",
      });
      await reloadWorkspace();
      notify("Draft diabaikan.");
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal mengabaikan draft.");
    } finally {
      finish();
      setActiveId("");
    }
  }

  async function handlePasteEmail(event: React.FormEvent) {
    event.preventDefault();
    if (refreshing || !begin()) return;
    setError("");
    try {
      const res = await requestJson<{ status: string; reason?: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "paste-email",
          subject: pasteSubject.trim() || undefined,
          bodyText: pasteText,
        }),
        cache: "no-store",
      });
      if (res.status === "ignored") {
        setError(res.reason ?? "Format email tidak dikenali.");
      } else {
        setPasteText("");
        setPasteSubject("");
        setPasteOpen(false);
        await reloadWorkspace();
        notify(
          res.status === "merged"
            ? "Email diproses & digabungkan otomatis ke draft yang cocok."
            : res.status === "duplicate"
              ? "Email tersebut sudah ada di antrean/riwayat."
              : "Email berhasil diparsing masuk ke antrean draft.",
        );
        refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memproses teks email.");
    } finally {
      finish();
    }
  }

  return (
    <div className="sync-workspace">
      <div className="sync-toolbar">
        <div className="sync-filter-group" role="group" aria-label="Filter penyedia draft">
          <button
            type="button"
            className="filter-chip"
            data-active={filter === "all" ? "true" : undefined}
            onClick={() => setFilter("all")}
          >
            Semua ({pendingDrafts.length})
          </button>
          {SYNC_PROVIDERS.map((p) => {
            const count = pendingDrafts.filter((d) => d.provider === p).length;
            return (
              <button
                key={p}
                type="button"
                className="filter-chip"
                data-active={filter === p ? "true" : undefined}
                onClick={() => setFilter(p)}
              >
                {SYNC_PROVIDER_LABELS[p]} ({count})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="finance-secondary"
          onClick={() => setPasteOpen((prev) => !prev)}
          aria-expanded={pasteOpen}
        >
          {pasteOpen ? "Tutup tempel email" : "Tempel email manual"}
        </button>
      </div>

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      {pasteOpen && (
        <Card title="Tempel isi email bank / Shopee" meta="Untuk uji cepat atau isi manual yang terlewat">
          <form className="sync-paste-box" onSubmit={handlePasteEmail}>
            <label className="field">
              <span>Subjek email (opsional)</span>
              <input
                type="text"
                value={pasteSubject}
                onChange={(e) => setPasteSubject(e.target.value)}
                placeholder="Mis. Pembayaran Berhasil"
              />
            </label>
            <label className="field">
              <span>Isi teks email</span>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Tempel teks email transaksi dari Livin' Mandiri, wondr BNI, atau Shopee di sini…"
                required
              />
            </label>
            <div className="sync-actions">
              <button type="button" className="finance-secondary" onClick={() => setPasteOpen(false)}>
                Batal
              </button>
              <button type="submit" className="button-primary" disabled={pending || refreshing}>
                {pending ? <LoadingIndicator>Memproses…</LoadingIndicator> : "Proses ke Antrean"}
              </button>
            </div>
          </form>
        </Card>
      )}

      {!visiblePending.length ? (
        <Card title="Antrean draft bersih" meta="Tidak ada transaksi email yang menunggu konfirmasi">
          <p className="ui-card-body ui-muted">
            Semua transaksi dari Gmail sudah dikonfirmasi atau belum ada email baru masuk. Anda bisa menyalin skrip Gmail di tab Sumber &amp; Skrip Gmail atau memakai tombol Tempel email manual.
          </p>
        </Card>
      ) : (
        <div className="sync-draft-list">
          {visiblePending.map((draft) => {
            const form = getEdit(draft);
            const totalMinor = (BigInt(draft.amountMinor) + BigInt(draft.feeMinor)).toString();
            const isBusy = pending && activeId === draft.id;
            const kindCategories = categories.filter(
              (c) => c.isActive && c.appliesTo === (form.kind === "income" ? "income" : "expense"),
            );
            return (
              <article className="sync-draft-card" key={draft.id}>
                <div className="sync-draft-head">
                  <div className="sync-draft-title">
                    <strong>{draft.merchantName}</strong>
                    <div className="sync-draft-meta">
                      <Chip tone="info">{SYNC_PROVIDER_LABELS[draft.provider]}</Chip>
                      <span>{shortDate(draft.occurredAt)} · {formatWibTime(draft.occurredAt)} WIB</span>
                      {draft.accountHint && <span>· Akun *{draft.accountHint}</span>}
                      {draft.referenceCode && <span>· Ref {draft.referenceCode}</span>}
                    </div>
                  </div>
                  <FinancialAmount
                    value={formatMinor(totalMinor, draft.currency, draft.exponent)}
                    level="entity"
                    className={`sync-draft-amount ${form.kind === "income" ? "pnl-positive" : form.kind === "expense" ? "pnl-negative" : ""}`}
                  />
                </div>

                {draft.enrichmentNote && (
                  <p className="sync-enrichment-note">
                    Digabung otomatis dengan rincian Shopee: {draft.enrichmentNote}
                  </p>
                )}

                <div className="sync-form-grid">
                  <label className="field">
                    <span>Jenis</span>
                    <select
                      value={form.kind}
                      disabled={isBusy}
                      onChange={(e) => {
                        const nextKind = e.target.value as SyncDraftKind;
                        updateEdit(draft, {
                          kind: nextKind,
                          sourceAssetId: nextKind === "income" ? "" : form.sourceAssetId || defaultAssetId,
                          destinationAssetId:
                            nextKind === "expense" ? "" : form.destinationAssetId || defaultAssetId,
                          categoryId: "",
                        });
                      }}
                    >
                      <option value="expense">Pengeluaran</option>
                      <option value="income">Pemasukan</option>
                      <option value="transfer">Transfer antar akun</option>
                    </select>
                  </label>

                  {form.kind !== "income" && (
                    <label className="field">
                      <span>{form.kind === "transfer" ? "Dari akun" : "Akun sumber"}</span>
                      <select
                        value={form.sourceAssetId}
                        disabled={isBusy}
                        onChange={(e) => updateEdit(draft, { sourceAssetId: e.target.value })}
                      >
                        <option value="">Pilih akun…</option>
                        {activeAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.displayName} ({a.currency})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {form.kind !== "expense" && (
                    <label className="field">
                      <span>{form.kind === "transfer" ? "Ke akun" : "Masuk ke akun"}</span>
                      <select
                        value={form.destinationAssetId}
                        disabled={isBusy}
                        onChange={(e) => updateEdit(draft, { destinationAssetId: e.target.value })}
                      >
                        <option value="">Pilih akun…</option>
                        {activeAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.displayName} ({a.currency})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {form.kind !== "transfer" && (
                    <label className="field">
                      <span>Kategori</span>
                      <select
                        value={form.categoryId}
                        disabled={isBusy}
                        onChange={(e) => updateEdit(draft, { categoryId: e.target.value })}
                      >
                        <option value="">Tanpa kategori</option>
                        {kindCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="field">
                    <span>Nominal ({draft.currency})</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={form.amount}
                      disabled={isBusy}
                      onChange={(e) => updateEdit(draft, { amount: e.target.value })}
                    />
                  </label>

                  <label className="field">
                    <span>Biaya admin (opsional)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={form.fee}
                      disabled={isBusy}
                      placeholder="0"
                      onChange={(e) => updateEdit(draft, { fee: e.target.value })}
                    />
                  </label>

                  <label className="field sync-form-wide">
                    <span>Catatan</span>
                    <input
                      type="text"
                      value={form.note}
                      disabled={isBusy}
                      maxLength={300}
                      onChange={(e) => updateEdit(draft, { note: e.target.value })}
                    />
                  </label>
                </div>

                <div className="sync-actions">
                  <button
                    type="button"
                    className="finance-secondary"
                    disabled={pending || refreshing}
                    onClick={() => void handleDismiss(draft)}
                  >
                    Abaikan
                  </button>
                  <button
                    type="button"
                    className="button-primary"
                    disabled={pending || refreshing}
                    onClick={() => void handleConfirm(draft)}
                  >
                    {isBusy ? <LoadingIndicator>Mencatat…</LoadingIndicator> : "Konfirmasi & Catat"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {resolvedDrafts.length > 0 && (
        <Card title="Riwayat sinkronisasi terakhir" meta={`${resolvedDrafts.length} entri terbaru`}>
          <ul className="sync-history-list">
            {resolvedDrafts.map((row) => (
              <li className="sync-history-row" key={row.id}>
                <span>
                  <strong>{row.merchantName}</strong> ·{" "}
                  <span className="ui-muted">
                    {SYNC_PROVIDER_LABELS[row.provider]} · {shortDate(row.occurredAt)}
                  </span>
                </span>
                <span>
                  <Chip tone={row.status === "confirmed" ? "positive" : "neutral"}>
                    {row.status === "confirmed" ? "Tercatat" : "Diabaikan"}
                  </Chip>{" "}
                  <FinancialAmount value={formatMinor(row.amountMinor, row.currency, row.exponent)} as="span" />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
