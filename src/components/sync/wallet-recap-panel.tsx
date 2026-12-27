"use client";

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { requestJson } from "@/lib/finance/client";
import { inputToMinor } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { SyncBankAdminFeeItem, SyncDraftRecord, SyncWorkspaceData } from "@/lib/sync/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { AdminFeeSection } from "./admin-fee-section";
import { BalanceRow, EMPTY_ENTRY, readBalance, type BalanceEntry } from "./balance-row";

/** Tombol "Buka" berubah menjadi "Catat" di tempat yang sama: ketukan kedua yang terlalu cepat tidak boleh mencatat. */
const OPEN_GUARD_MS = 500;

export function WalletRecapPanel({ assets, categories, bankAdminFees = [], drafts = [], onSyncUpdate }: {
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  bankAdminFees?: SyncBankAdminFeeItem[];
  drafts?: readonly SyncDraftRecord[];
  onSyncUpdate?: Dispatch<SetStateAction<SyncWorkspaceData>>;
}) {
  const { highlight, refresh, refreshing } = useFinanceFeedback();
  const mutation = useMutationPending();
  // Isian, pesan, dan kunci anti-ganda milik masing-masing akun.
  const [entries, setEntries] = useState<Record<string, BalanceEntry>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const replays = useRef<Record<string, { sig: string; key: string }>>({});
  const [openId, setOpenId] = useState("");
  const openedAt = useRef(0);
  // Akun yang baru saja dicocokkan: barisnya menunjukkan "Cocok" sampai saldonya diisi lagi.
  const [matched, setMatched] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState("");

  const eligibleAssets = useMemo(() => {
    const active = assets.filter((a) => a.isActive && a.assetClass !== "liability" && a.assetClass !== "receivable");
    // Akun berjenis Tunai di atas, karena paling sering dicocokkan.
    const rank = (a: FinanceAsset) => (/^tunai$/i.test(a.assetTypeName.trim()) ? 0 : 1);
    return [...active].sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName));
  }, [assets]);

  // Draft menyimpan satu akun saran; pada transfer itu bisa akun asal atau tujuannya.
  const waiting = useMemo(() => {
    const counts = new Map<string, number>();
    for (const draft of drafts) if (draft.status === "pending" && draft.suggestedAssetId) counts.set(draft.suggestedAssetId, (counts.get(draft.suggestedAssetId) ?? 0) + 1);
    return counts;
  }, [drafts]);

  const setError = (id: string, message: string) => setErrors((previous) => ({ ...previous, [id]: message }));

  function change(id: string, patch: Partial<BalanceEntry>) {
    setEntries((previous) => ({ ...previous, [id]: { ...(previous[id] ?? EMPTY_ENTRY), ...patch } }));
    setError(id, "");
    setMatched((previous) => { if (!previous.has(id)) return previous; const next = new Set(previous); next.delete(id); return next; });
    if (openId !== id) setOpenId(id);
  }

  async function submit(asset: FinanceAsset) {
    if (openId !== asset.id) {
      setOpenId(asset.id);
      openedAt.current = performance.now();
      requestAnimationFrame(() => document.getElementById(`balance-first-${asset.id}`)?.focus({ preventScroll: true }));
      return;
    }
    if (performance.now() - openedAt.current < OPEN_GUARD_MS) return;
    const entry = entries[asset.id] ?? EMPTY_ENTRY;
    const { plan, mode, categoryId } = readBalance(asset, entry);
    if (!plan || plan.status === "balanced" || refreshing || !mutation.begin()) return;
    setError(asset.id, "");
    setBusyId(asset.id);
    try {
      const physicalMinor = inputToMinor(entry.amount, asset.exponent);
      const note = entry.note.trim();
      const sig = JSON.stringify([physicalMinor, mode, categoryId, note]);
      if (replays.current[asset.id]?.sig !== sig) replays.current[asset.id] = { sig, key: crypto.randomUUID() };
      const result = await requestJson<{ balanced: boolean; activityId?: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "wallet-recap",
          assetId: asset.id,
          physicalMinor,
          mode,
          categoryId: categoryId || undefined,
          note: note || undefined,
          idempotencyKey: replays.current[asset.id].key,
        }),
        cache: "no-store",
      });
      delete replays.current[asset.id];
      setEntries((previous) => {
        const next = { ...previous };
        delete next[asset.id];
        return next;
      });
      setMatched((previous) => new Set(previous).add(asset.id));
      refresh();
      highlight([`balance-${asset.id}`], result.balanced ? `Saldo ${asset.displayName} sudah cocok.` : `Selisih ${asset.displayName} tercatat. Saldonya sekarang cocok.`);
      requestAnimationFrame(() => document.getElementById(`balance-input-${asset.id}`)?.focus({ preventScroll: true }));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Selisih gagal dicatat. Coba lagi.";
      if (message.startsWith("Kunci permintaan")) {
        // Kiriman sebelumnya ternyata berhasil dan saldonya sudah berubah lagi: hitung ulang dari saldo terbaru.
        delete replays.current[asset.id];
        refresh();
        setError(asset.id, "Selisih ini sudah pernah tercatat. Saldo dimuat ulang; periksa selisihnya sebelum mencatat lagi.");
      } else setError(asset.id, message);
    } finally {
      mutation.finish();
      setBusyId("");
    }
  }

  return (
    <div className="sync-workspace">
      {!eligibleAssets.length ? <p className="sync-empty">Belum ada akun aktif untuk dicocokkan.</p> : (
        <div className="balance-list">
          <div className="balance-head" aria-hidden="true"><span>Akun</span><span>Saldo tercatat</span><span>Saldo sebenarnya</span><span>Selisih</span></div>
          <ul aria-label="Akun yang bisa dicocokkan">
            {eligibleAssets.map((asset) => (
              <BalanceRow key={asset.id} asset={asset} assets={assets} categories={categories} entry={entries[asset.id] ?? EMPTY_ENTRY} open={openId === asset.id}
                matched={matched.has(asset.id)} draftCount={waiting.get(asset.id) ?? 0} error={errors[asset.id]} busy={mutation.pending && busyId === asset.id} disabled={mutation.pending || refreshing}
                onChange={(patch) => change(asset.id, patch)} onSubmit={() => void submit(asset)} />
            ))}
          </ul>
        </div>
      )}
      <AdminFeeSection items={bankAdminFees} assets={assets} mutation={mutation} onSyncUpdate={onSyncUpdate} />
    </div>
  );
}
