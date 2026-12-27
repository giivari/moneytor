"use client";

import { useSearchParams } from "next/navigation";
import { Check } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { requestJson } from "@/lib/finance/client";
import { inputToMinor } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import { draftAccountIssue, draftAccountOptions, draftCategory, draftRecordError, initialDraftState } from "@/lib/sync/draft-form";
import {
  SYNC_PROVIDERS,
  SYNC_PROVIDER_LABELS,
  type SyncDraftRecord,
  type SyncProvider,
  type SyncWorkspaceData,
} from "@/lib/sync/types";
import { AppLink } from "../shared/layout/app-link";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_MD } from "../shared/ui/icon-size";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";
import { Card } from "../shared/ui/ui";
import { TransactionEditor } from "../transaction-editor";
import { createSkipQueue } from "./skip-queue";
import { DraftAmount, draftDay, DraftMark, SyncDraftRow, type DraftRowState } from "./sync-draft-row";

/** Sama dengan --duration-normal, yang menutup baris. */
const LEAVE_MS = 200;
/** Lama baris "Tercatat" tetap di tempatnya sebelum pindah ke riwayat. */
const RECORDED_MS = 5000;
/** "Ubah" muncul di tempat tombol Catat: ketukan kedua yang terlalu cepat tidak boleh membukanya. */
const RECORDED_GUARD_MS = 500;

function postSync<T>(body: Record<string, unknown>): Promise<T> {
  return requestJson<T>("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
}

function formatWibTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export type ProviderFilter = "all" | SyncProvider;
/** Riwayat yang langsung terlihat; sisanya di balik "Lihat semua". */
const HISTORY_COUNT = 3;

export function SyncDraftList({
  workspace,
  assets,
  categories,
  onSyncUpdate,
  pasteOpen,
  onPasteOpenChange: setPasteOpen,
  filter,
  onFilter: setFilter,
  filtering,
  onFilteringChange: setFiltering,
}: {
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  onSyncUpdate: Dispatch<SetStateAction<SyncWorkspaceData>>;
  /** Tombolnya ada di baris judul halaman. */
  pasteOpen: boolean;
  onPasteOpenChange: (open: boolean) => void;
  filter: ProviderFilter;
  onFilter: (filter: ProviderFilter) => void;
  /** Lembar Filter ponsel; tombolnya di baris pilihan tampilan. */
  filtering: boolean;
  onFilteringChange: (open: boolean) => void;
}) {
  const { notify, highlight, editActivity, refresh, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  // "Buka draft" di Cocokkan saldo membawa akunnya: hanya draft akun itu yang ditampilkan.
  const accountId = useSearchParams()?.get("account") ?? "";
  const onlyAccount = accountId ? assets.find((asset) => asset.id === accountId) : undefined;
  const ofAccount = (draft: SyncDraftRecord) => !onlyAccount || draft.suggestedAssetId === onlyAccount.id;
  const [allHistory, setAllHistory] = useState(false);
  const [editingDraft, setEditingDraft] = useState<SyncDraftRecord | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteSubject, setPasteSubject] = useState("");
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState("");
  const [rowStates, setRowStates] = useState<Record<string, DraftRowState>>({});
  // Draft yang baru tercatat, dengan transaksinya: barisnya masih di antara yang menunggu selama 5 detik.
  const [recorded, setRecorded] = useState<Record<string, { activityId: string; at: number }>>({});

  const pendingDrafts = workspace.drafts.filter((d) => d.status === "pending" && ofAccount(d));
  const resolvedDrafts = workspace.drafts.filter((d) => d.status !== "pending" && !recorded[d.id]);
  const waitingDrafts = workspace.drafts.filter((d) => (d.status === "pending" || recorded[d.id]) && ofAccount(d)).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const providers = SYNC_PROVIDERS.map((provider) => ({ provider, count: pendingDrafts.filter((d) => d.provider === provider).length })).filter((item) => item.count > 0);
  // Penyedia yang draftnya habis hilang dari pilihan, jadi daftarnya kembali ke semua.
  const activeFilter = providers.length > 1 && providers.some((item) => item.provider === filter) ? filter : "all";
  const visibleWaiting = activeFilter === "all" ? waitingDrafts : waitingDrafts.filter((d) => d.provider === activeFilter);

  const filterChoices = [{ provider: "all" as const, label: "Semua", count: pendingDrafts.length }, ...providers.map((item) => ({ ...item, label: SYNC_PROVIDER_LABELS[item.provider] }))];

  function readDraft(draft: SyncDraftRecord) {
    const accounts = draftAccountOptions(assets, draft.currency);
    const category = draftCategory(draft, categories);
    const form = { ...initialDraftState(draft, accounts), categoryId: category?.id ?? "" };
    const accountId = form.kind === "income" ? form.destinationAssetId : form.sourceAssetId;
    return {
      form,
      accountId,
      accountName: accounts.find((account) => account.id === accountId)?.displayName,
      category,
      complete: draftAccountIssue(form, accounts, draft.currency) === null && (form.kind === "transfer" || category !== undefined),
    };
  }

  async function reloadWorkspace() {
    onSyncUpdate(await requestJson<SyncWorkspaceData>("/api/sync", { cache: "no-store" }));
  }

  function setRowState(id: string, state: DraftRowState | null) {
    setRowStates((previous) => {
      const next = { ...previous };
      if (state) next[id] = state; else delete next[id];
      return next;
    });
  }

  /** Menutup barisnya dengan halus, lalu `move` memindahkannya ke riwayat. */
  async function leaveList(id: string, move: () => void) {
    setRowState(id, "leaving");
    const row = document.getElementById(`sync-draft-${id}`);
    const hadFocus = Boolean(row?.contains(document.activeElement));
    const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
    await new Promise((resolve) => setTimeout(resolve, LEAVE_MS));
    move();
    setRowState(id, null);
    if (hadFocus) [...neighbour?.querySelectorAll("button") ?? []].find((button) => button.checkVisibility())?.focus({ preventScroll: true });
  }

  const markDraft = (id: string, change: Partial<SyncDraftRecord>) =>
    onSyncUpdate((current) => ({ ...current, drafts: current.drafts.map((draft) => draft.id === id ? { ...draft, ...change } : draft) }));

  // Jumlah draft di menu ikut disegarkan. Penyimpanannya sudah berhasil; daftar yang belum segar bukan kegagalan.
  function refreshAll() {
    refresh();
    void reloadWorkspace().catch(() => undefined);
  }

  /** Server sudah mencatat: barisnya menjadi "Tercatat" dengan tombol "Ubah" selama 5 detik, lalu pindah ke riwayat. */
  function showRecorded(draft: SyncDraftRecord, activityId: string) {
    const { id } = draft;
    setRecorded((previous) => ({ ...previous, [id]: { activityId, at: performance.now() } }));
    markDraft(id, { status: "confirmed", confirmedActivityId: activityId });
    highlight([`sync-draft-${id}`], `${draft.merchantName} tercatat.`);
    refreshAll();
    // Setelah dari form, tombol yang membukanya sudah tidak ada.
    window.setTimeout(() => { if (document.activeElement === document.body) document.getElementById(`sync-draft-${id}`)?.querySelector("button")?.focus({ preventScroll: true }); }, LEAVE_MS);
    window.setTimeout(() => void leaveList(id, () => setRecorded((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    })), RECORDED_MS);
  }

  function editRecorded(id: string) {
    const entry = recorded[id];
    if (entry && performance.now() - entry.at >= RECORDED_GUARD_MS) editActivity(entry.activityId);
  }

  async function handleConfirm(draft: SyncDraftRecord) {
    const { form, complete } = readDraft(draft);
    if (!complete || refreshing || !begin()) return;
    setError("");
    setActiveId(draft.id);
    try {
      const { activityId } = await postSync<{ activityId: string }>({
        action: "confirm",
        id: draft.id,
        kind: form.kind,
        amountMinor: inputToMinor(form.amount, draft.exponent),
        feeMinor: form.fee.trim() ? inputToMinor(form.fee, draft.exponent) : "0",
        sourceAssetId: form.kind === "income" ? undefined : form.sourceAssetId,
        destinationAssetId: form.kind === "expense" ? undefined : form.destinationAssetId,
        categoryId: form.kind === "transfer" ? undefined : form.categoryId,
        occurredAt: draft.occurredAt,
        note: form.note,
      });
      showRecorded(draft, activityId);
    } catch (cause) {
      setError(draftRecordError(cause, "Gagal mengonfirmasi draft."));
    } finally {
      finish();
      setActiveId("");
    }
  }

  async function sendSkip(id: string) {
    setRowState(id, "sending");
    try {
      await postSync<{ ok: true }>({ action: "dismiss", id });
      await leaveList(id, () => markDraft(id, { status: "dismissed" }));
      refreshAll();
    } catch (cause) {
      setRowState(id, null);
      setError(`Draft belum dilewati. ${cause instanceof Error ? cause.message : "Coba lagi."}`);
    }
  }
  const latestSendSkip = useRef(sendSkip);
  useEffect(() => { latestSendSkip.current = sendSkip; });
  const [skipQueue] = useState(() => createSkipQueue((id) => void latestSendSkip.current(id)));
  useEffect(() => () => skipQueue.cancelAll(), [skipQueue]);

  function handleSkip(id: string) {
    setError("");
    setRowState(id, "skipped");
    skipQueue.skip(id);
  }

  function handleUndo(id: string) {
    if (!skipQueue.undo(id)) return;
    setRowState(id, null);
    requestAnimationFrame(() => document.getElementById(`sync-draft-${id}`)?.querySelector<HTMLElement>(".sync-draft-open")?.focus());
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
            ? "Email digabungkan ke draft yang cocok."
            : res.status === "duplicate"
              ? "Email ini sudah pernah masuk."
              : "Email masuk ke daftar draft.",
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
      {onlyAccount && (
        <div className="sync-account-filter">
          <p>Hanya draft {onlyAccount.displayName}</p>
          <button type="button" className="finance-secondary" onClick={() => window.history.replaceState(null, "", "/transactions/sync")}>Tampilkan semua</button>
        </div>
      )}
      {filterChoices.length > 2 && (
        <div className="sync-toolbar wide-only">
          <div className="sync-filter-group" role="group" aria-label="Filter penyedia draft">
            {filterChoices.map((item) => (
              <button key={item.provider} type="button" className="filter-chip" aria-pressed={activeFilter === item.provider} onClick={() => setFilter(item.provider)}>
                {item.label} ({item.count})
              </button>
            ))}
          </div>
        </div>
      )}

      {filtering && (
        <FormSheet title="Filter" onClose={() => setFiltering(false)}>
          <div className="page-menu" role="group" aria-label="Penyedia draft">
            {filterChoices.map((item) => (
              <button key={item.provider} type="button" className="page-menu-item" aria-pressed={activeFilter === item.provider} onClick={() => { setFilter(item.provider); setFiltering(false); }}>
                <span>{item.label}</span><small>{item.count}</small>{activeFilter === item.provider && <Check size={ICON_MD} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </FormSheet>
      )}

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

      {!waitingDrafts.length ? (
        <p className="sync-empty">{onlyAccount ? `Semua draft ${onlyAccount.displayName} sudah diproses` : "Semua draft sudah diproses"}</p>
      ) : (
        <ul className="sync-draft-list" aria-label="Draft yang menunggu">
          {visibleWaiting.map((draft) => {
            const { accountName, category, complete } = readDraft(draft);
            const state = rowStates[draft.id];
            return (
              <SyncDraftRow
                key={draft.id}
                draft={draft}
                accountName={accountName}
                categoryName={category?.displayName}
                categoryRootId={category && (category.parentId ?? category.id)}
                complete={complete}
                state={state}
                recorded={recorded[draft.id] !== undefined}
                busy={pending && activeId === draft.id}
                disabled={pending || refreshing || state !== undefined}
                onOpen={() => { setError(""); setEditingDraft(draft); }}
                onRecord={() => void handleConfirm(draft)}
                onSkip={() => handleSkip(draft.id)}
                onUndo={() => handleUndo(draft.id)}
                onEdit={() => editRecorded(draft.id)}
              />
            );
          })}
        </ul>
      )}

      {resolvedDrafts.length > 0 && (
        <Card title="Sudah diproses" action={resolvedDrafts.length > HISTORY_COUNT && <button type="button" className="text-link" aria-expanded={allHistory} onClick={() => setAllHistory(!allHistory)}>{allHistory ? "Lihat lebih sedikit" : `Lihat semua (${resolvedDrafts.length})`}</button>}>
          <ul className="list-rows sync-history-list">
            {resolvedDrafts.slice(0, allHistory ? undefined : HISTORY_COUNT).map((row) => {
              const category = draftCategory(row, categories), done = row.status === "confirmed";
              return (
                <li className="list-row sync-history-row" key={row.id} data-skipped={!done || undefined}>
                  <DraftMark kind={row.kind} rootId={category && (category.parentId ?? category.id)} />
                  <span className="list-copy">
                    {row.confirmedActivityId
                      ? <AppLink className="sync-history-open list-cut" title={row.merchantName} href={`/transactions?detail=${row.confirmedActivityId}`}>{row.merchantName}</AppLink>
                      : <strong className="list-cut" title={row.merchantName}>{row.merchantName}</strong>}
                    <small className="list-cut">{draftDay(row.occurredAt)} · {done ? "Tercatat" : "Dilewati"} · {SYNC_PROVIDER_LABELS[row.provider]}</small>
                  </span>
                  <DraftAmount draft={row} />
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {editingDraft && (() => {
        const draft = editingDraft;
        const { form, accountId } = readDraft(draft);
        const sourceLabel = [
          SYNC_PROVIDER_LABELS[draft.provider],
          `${draftDay(draft.occurredAt)} ${formatWibTime(draft.occurredAt)} WIB`,
          draft.accountHint ? `*${draft.accountHint}` : "",
          draft.referenceCode ? `Ref ${draft.referenceCode}` : "",
          draft.enrichmentNote ? `Digabung dengan rincian Shopee: ${draft.enrichmentNote}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <TransactionEditor
            key={draft.id}
            draftId={draft.id}
            requireAccountChoice={{ currency: draft.currency, exponent: draft.exponent }}
            preset={{
              kind: form.kind,
              accountId,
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
              await postSync({ action: "link-confirmed", id: draft.id, activityId: saved.activityId, kind: saved.kind, categoryId: saved.categoryId });
              showRecorded(draft, saved.activityId);
            }}
            onSkip={() => handleSkip(draft.id)}
            onClose={() => setEditingDraft(null)}
          />
        );
      })()}
    </div>
  );
}
