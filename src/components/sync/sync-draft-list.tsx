"use client";

import { useState } from "react";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import { draftAccountIssue, draftAccountOptions, initialDraftState, type DraftEditState } from "@/lib/sync/draft-form";
import {
  SYNC_PROVIDERS,
  SYNC_PROVIDER_LABELS,
  type SyncDraftRecord,
  type SyncProvider,
  type SyncWorkspaceData,
} from "@/lib/sync/types";
import { AppLink as Link } from "../shared/layout/app-link";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { BusyLabel } from "../shared/ui/busy-label";
import { Card, Chip, shortDate } from "../shared/ui/ui";
import { TransactionEditor } from "../transaction-editor";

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
  const [editingDraft, setEditingDraft] = useState<SyncDraftRecord | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteSubject, setPasteSubject] = useState("");
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState("");

  const pendingDrafts = workspace.drafts.filter((d) => d.status === "pending");
  const resolvedDrafts = workspace.drafts.filter((d) => d.status !== "pending");
  const visiblePending =
    filter === "all" ? pendingDrafts : pendingDrafts.filter((d) => d.provider === filter);

  function getEdit(draft: SyncDraftRecord): DraftEditState {
    return edits[draft.id] ?? initialDraftState(draft, draftAccountOptions(assets, draft.currency));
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
    const issue = draftAccountIssue(getEdit(draft), draftAccountOptions(assets, draft.currency), draft.currency);
    if (issue) {
      setError(issue);
      return;
    }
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
      notify("Draft berhasil dikonfirmasi dan dicatat ke Transaksi.");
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
              <button type="submit" className="finance-secondary" disabled={pending || refreshing}>
                <BusyLabel busy={pending} busyText="Memproses…">Proses ke Antrean</BusyLabel>
              </button>
            </div>
          </form>
        </Card>
      )}

      {!visiblePending.length ? (
        <Card title="Antrean draft bersih" meta="Tidak ada transaksi email yang menunggu konfirmasi">
          <p className="ui-card-body ui-muted">
            Semua transaksi dari Gmail sudah dikonfirmasi atau belum ada email baru masuk. Anda bisa menyalin skrip Gmail di <Link href="/settings/sync" className="text-link">Sumber email</Link> atau memakai tombol Tempel email manual.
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
            const parentSet = new Set(kindCategories.filter((c) => !c.parentId).map((c) => c.id));
            const rootCategories = kindCategories.filter((c) => !c.parentId || !parentSet.has(c.parentId));
            const selectedCategory = form.categoryId
              ? kindCategories.find((c) => c.id === form.categoryId)
              : undefined;
            const selectedParentId = selectedCategory
              ? selectedCategory.parentId && parentSet.has(selectedCategory.parentId)
                ? selectedCategory.parentId
                : selectedCategory.id
              : "";
            const childCategories = selectedParentId
              ? kindCategories.filter((c) => c.parentId === selectedParentId)
              : [];
            const selectedChildId =
              selectedCategory?.parentId && parentSet.has(selectedCategory.parentId)
                ? selectedCategory.id
                : "";
            const accountOptions = draftAccountOptions(assets, draft.currency);
            const accountIssue = draftAccountIssue(form, accountOptions, draft.currency);
            const accountIssueId = `sync-account-issue-${draft.id}`;
            const singleAssetId = form.kind === "income" ? form.destinationAssetId : form.sourceAssetId;

            return (
              <article className="sync-draft-card" key={draft.id}>
                <div className="sync-draft-row">
                  <div className="sync-draft-title">
                    <strong>{draft.merchantName}</strong>
                    <div className="sync-draft-meta">
                      <Chip tone="info">{SYNC_PROVIDER_LABELS[draft.provider]}</Chip>
                      <span>{shortDate(draft.occurredAt)} · {formatWibTime(draft.occurredAt)} WIB</span>
                      {form.kind !== "expense" && (
                        <Chip tone={form.kind === "income" ? "positive" : "neutral"}>
                          {form.kind === "income" ? "Pemasukan" : "Transfer"}
                        </Chip>
                      )}
                      {draft.accountHint && <span>· *{draft.accountHint}</span>}
                    </div>
                  </div>

                  <div className="sync-draft-quick">
                    {form.kind === "transfer" ? (
                      <>
                        <select
                          className="sync-inline-select"
                          aria-label="Dari akun"
                          aria-invalid={accountIssue ? true : undefined}
                          aria-describedby={accountIssue ? accountIssueId : undefined}
                          value={form.sourceAssetId}
                          disabled={isBusy}
                          onChange={(e) => updateEdit(draft, { sourceAssetId: e.target.value })}
                        >
                          <option value="">Dari akun…</option>
                          {accountOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.displayName} ({a.currency})
                            </option>
                          ))}
                        </select>
                        <select
                          className="sync-inline-select"
                          aria-label="Ke akun"
                          aria-invalid={accountIssue ? true : undefined}
                          aria-describedby={accountIssue ? accountIssueId : undefined}
                          value={form.destinationAssetId}
                          disabled={isBusy}
                          onChange={(e) => updateEdit(draft, { destinationAssetId: e.target.value })}
                        >
                          <option value="">Ke akun…</option>
                          {accountOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.displayName} ({a.currency})
                            </option>
                          ))}
                        </select>
                      </>
                    ) : (
                      <>
                        <select
                          className="sync-inline-select"
                          aria-label="Akun"
                          aria-invalid={accountIssue ? true : undefined}
                          aria-describedby={accountIssue ? accountIssueId : undefined}
                          value={singleAssetId}
                          disabled={isBusy}
                          onChange={(e) =>
                            updateEdit(
                              draft,
                              form.kind === "income"
                                ? { destinationAssetId: e.target.value }
                                : { sourceAssetId: e.target.value },
                            )
                          }
                        >
                          <option value="">Pilih akun…</option>
                          {accountOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.displayName} ({a.currency})
                            </option>
                          ))}
                        </select>

                        <select
                          className="sync-inline-select"
                          aria-label="Kategori"
                          value={selectedParentId}
                          disabled={isBusy}
                          onChange={(e) => updateEdit(draft, { categoryId: e.target.value })}
                        >
                          <option value="">Pilih kategori…</option>
                          {rootCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.displayName}
                            </option>
                          ))}
                        </select>

                        {childCategories.length > 0 && (
                          <select
                            className="sync-inline-select"
                            aria-label="Sub-kategori"
                            value={selectedChildId}
                            disabled={isBusy}
                            onChange={(e) =>
                              updateEdit(draft, { categoryId: e.target.value || selectedParentId })
                            }
                          >
                            <option value="">Umum</option>
                            {childCategories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.displayName}
                              </option>
                            ))}
                          </select>
                        )}
                      </>
                    )}
                    {accountIssue && (
                      <p className="sync-account-issue" id={accountIssueId}>
                        {accountIssue}
                      </p>
                    )}
                  </div>

                  <div className="sync-draft-end">
                    <FinancialAmount
                      value={formatMinor(totalMinor, draft.currency, draft.exponent)}
                      level="entity"
                      className={`sync-draft-amount ${form.kind === "income" ? "pnl-positive" : form.kind === "expense" ? "pnl-negative" : ""}`}
                    />
                    <div className="sync-row-actions">
                      <button
                        type="button"
                        className="finance-secondary sync-btn-compact"
                        disabled={pending || refreshing || accountIssue !== null}
                        aria-describedby={accountIssue ? accountIssueId : undefined}
                        onClick={() => void handleConfirm(draft)}
                      >
                        <BusyLabel busy={isBusy} busyText="Mencatat…">Catat</BusyLabel>
                      </button>
                      <button
                        type="button"
                        className="finance-secondary sync-btn-compact"
                        disabled={pending || refreshing}
                        onClick={() => setEditingDraft(draft)}
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        className="finance-secondary sync-btn-compact"
                        disabled={pending || refreshing}
                        onClick={() => void handleDismiss(draft)}
                      >
                        Abaikan
                      </button>
                    </div>
                  </div>
                </div>

                {draft.enrichmentNote && (
                  <p className="sync-enrichment-note">
                    Digabung otomatis dengan rincian Shopee: {draft.enrichmentNote}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {resolvedDrafts.length > 0 && (
        <Card title="Draft yang sudah diproses" meta={`${resolvedDrafts.length} entri terbaru`}>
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

      {editingDraft && (() => {
        const draft = editingDraft;
        const form = getEdit(draft);
        const sourceLabel = [
          SYNC_PROVIDER_LABELS[draft.provider],
          `${shortDate(draft.occurredAt)} ${formatWibTime(draft.occurredAt)} WIB`,
          draft.accountHint ? `*${draft.accountHint}` : "",
          draft.referenceCode ? `Ref ${draft.referenceCode}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <TransactionEditor
            key={draft.id}
            requireAccountChoice={{ currency: draft.currency, exponent: draft.exponent }}
            preset={{
              kind: form.kind,
              accountId: form.kind === "income" ? form.destinationAssetId : form.sourceAssetId,
              destinationId: form.kind === "transfer" ? form.destinationAssetId : undefined,
              amount: form.amount,
              categoryId: form.categoryId || undefined,
              occurredAt: draft.occurredAt,
              fee: form.fee || undefined,
              note: form.note,
              sourceLabel,
              allowedKinds: ["expense", "income", "transfer", "repay", "refund"],
            }}
            onSaved={async (saved) => {
              await requestJson("/api/sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "link-confirmed",
                  id: draft.id,
                  activityId: saved.activityId,
                  kind: saved.kind,
                  categoryId: saved.categoryId,
                }),
                cache: "no-store",
              });
              await reloadWorkspace();
            }}
            onClose={() => setEditingDraft(null)}
          />
        );
      })()}
    </div>
  );
}
