"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { CaretRight } from "@phosphor-icons/react";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { BALANCE_NOTE } from "@/lib/finance/activity-title";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { SyncBankAdminFeeItem, SyncDraftRecord, SyncWorkspaceData } from "@/lib/sync/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_SM } from "../shared/ui/icon-size";
import { ActivityEditor, TransactionEditor } from "../transaction-editor";
import { AdminFeeSection } from "./admin-fee-section";
import { AccountName, BalancePage, BalanceRow, type BalanceWork } from "./balance-row";
import { accountToReopen, adjustmentKeys, EMPTY_ENTRY, readBalance, reopenAccount, saveBalances, savedBalances, type BalanceEntries, type BalanceEntry } from "./balance-session";

const ADMIN_FEES = "biaya-admin";

export function WalletRecapPanel({ assets, bankAdminFees = [], drafts = [], onSyncUpdate }: {
  assets: FinanceAsset[];
  bankAdminFees?: SyncBankAdminFeeItem[];
  drafts?: readonly SyncDraftRecord[];
  onSyncUpdate?: Dispatch<SetStateAction<SyncWorkspaceData>>;
}) {
  const { highlight, refresh, refreshing } = useFinanceFeedback();
  const mutation = useMutationPending();
  const [entries, setEntries] = useState<BalanceEntries>(() => savedBalances());
  useEffect(() => saveBalances(entries), [entries]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  /** Ponsel: halaman yang terbuka, id akun atau biaya admin. */
  const [page, setPage] = useState(accountToReopen);
  useEffect(() => reopenAccount(""), []);
  // Melanjutkan isian tadi: transaksi yang ditambahkan bisa sudah diubah atau dibatalkan di halaman lain.
  const latestRefresh = useRef(refresh);
  useEffect(() => { latestRefresh.current = refresh; });
  useEffect(() => { if (Object.keys(savedBalances()).length) latestRefresh.current(); }, []);
  const [adding, setAdding] = useState<{ assetId: string; preset: TransactionPreset } | null>(null);
  const [editingId, setEditingId] = useState("");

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
  const update = (id: string, change: (entry: BalanceEntry) => Partial<BalanceEntry>) =>
    setEntries((previous) => { const entry = previous[id] ?? EMPTY_ENTRY; return { ...previous, [id]: { ...entry, ...change(entry), at: Date.now() } }; });
  const rowsOf = (id: string) => [`balance-${id}`, `balance-phone-${id}`];

  /** Form Catat dengan akun dan sisa selisih terisi; semuanya masih bisa diganti. */
  function add(asset: FinanceAsset) {
    const plan = readBalance(asset, entries[asset.id]?.amount ?? "");
    if (!plan || plan.status === "balanced" || refreshing || mutation.pending) return;
    const flow = plan.suggestedKind === "income" ? "in" : "out";
    setAdding({ assetId: asset.id, preset: { kind: flow === "in" ? "income" : "expense", accountId: asset.id, flow, amount: minorToInput(plan.absDifferenceMinor, asset.exponent) } });
  }

  /** Server menghitung ulang sisanya dari saldo tercatat; kunci yang sama membuat kiriman ulang tetap satu penyesuaian. */
  async function adjust(asset: FinanceAsset) {
    const amount = entries[asset.id]?.amount ?? "";
    const plan = readBalance(asset, amount);
    if (!plan || plan.status === "balanced" || refreshing || !mutation.begin()) return;
    setError(asset.id, "");
    setBusyId(asset.id);
    try {
      const physicalMinor = inputToMinor(amount, asset.exponent);
      if (adjustmentKeys.get(asset.id)?.physicalMinor !== physicalMinor) adjustmentKeys.set(asset.id, { physicalMinor, key: crypto.randomUUID() });
      const result = await requestJson<{ balanced: boolean; activityId?: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "wallet-recap", assetId: asset.id, physicalMinor, mode: "adjustment", note: BALANCE_NOTE, idempotencyKey: adjustmentKeys.get(asset.id)?.key }),
        cache: "no-store",
      });
      adjustmentKeys.delete(asset.id);
      const { activityId } = result;
      if (activityId) update(asset.id, (entry) => ({ added: [...entry.added, activityId] }));
      highlight(rowsOf(asset.id), result.balanced ? `Saldo ${asset.displayName} sudah cocok.` : `Penyesuaian ${asset.displayName} tercatat. Saldonya sekarang cocok.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Penyesuaian gagal dicatat. Coba lagi.";
      if (message.startsWith("Kunci permintaan")) {
        // Kiriman sebelumnya ternyata berhasil dan saldonya sudah berubah lagi.
        adjustmentKeys.delete(asset.id);
        setError(asset.id, "Penyesuaian sebelumnya ternyata sudah tercatat. Periksa sisanya sebelum mencatat lagi.");
      } else setError(asset.id, message);
    } finally {
      // Juga setelah gagal: kirimannya bisa saja sudah tercatat, dan sisanya harus mengikuti saldo terbaru.
      refresh();
      mutation.finish();
      setBusyId("");
    }
  }

  const workOf = (asset: FinanceAsset): BalanceWork => ({
    asset,
    entry: entries[asset.id] ?? EMPTY_ENTRY,
    draftCount: waiting.get(asset.id) ?? 0,
    error: errors[asset.id],
    busy: mutation.pending && busyId === asset.id,
    disabled: mutation.pending || refreshing,
    onChange: (amount) => { update(asset.id, () => ({ amount })); setError(asset.id, ""); },
    onAdd: () => add(asset),
    onAdjust: () => void adjust(asset),
    onEdit: setEditingId,
    onOpenDrafts: () => { if (page) reopenAccount(asset.id); },
  });
  const opened = eligibleAssets.find((asset) => asset.id === page);
  const adminFees = (titled: boolean) => <AdminFeeSection titled={titled} items={bankAdminFees} assets={assets} mutation={mutation} onSyncUpdate={onSyncUpdate} />;
  const unrecorded = bankAdminFees.filter((item) => !item.recordedThisMonth).length;

  return (
    <div className="sync-workspace">
      {!eligibleAssets.length ? <p className="sync-empty">Belum ada akun aktif untuk dicocokkan.</p> : <>
        <div className="balance-list wide-only">
          <div className="balance-head" aria-hidden="true"><span>Akun</span><span>Saldo tercatat</span><span>Saldo sebenarnya</span><span>Hasil</span></div>
          <ul aria-label="Akun yang bisa dicocokkan">
            {eligibleAssets.map((asset) => <BalanceRow key={asset.id} {...workOf(asset)} />)}
          </ul>
        </div>
        <ul className="balance-list phone-only" aria-label="Akun yang bisa dicocokkan">
          {eligibleAssets.map((asset) => (
            <li key={asset.id} id={`balance-phone-${asset.id}`} className="balance-item">
              <button type="button" className="balance-account" aria-haspopup="dialog" onClick={() => setPage(asset.id)}>
                <AccountName name={asset.displayName} asset={asset} />
                <FinancialAmount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} className={BigInt(asset.balanceMinor) < 0n ? "pnl-negative" : ""} />
                <CaretRight size={ICON_SM} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </>}
      {page !== ADMIN_FEES && <div className="wide-only">{adminFees(true)}</div>}
      <div className="balance-list phone-only">
        <button type="button" className="balance-account" aria-haspopup="dialog" onClick={() => setPage(ADMIN_FEES)}>
          <strong>Biaya admin bulanan</strong><span>{unrecorded ? `${unrecorded} belum dicatat` : bankAdminFees.length ? "Sudah dicatat" : "Belum ada"}</span><CaretRight size={ICON_SM} aria-hidden="true" />
        </button>
      </div>
      {opened && <BalancePage key={opened.id} {...workOf(opened)} onClose={() => setPage("")} />}
      {page === ADMIN_FEES && <FormSheet title="Biaya admin bulanan" full onClose={() => setPage("")}><div className="balance-page">{adminFees(false)}</div></FormSheet>}
      {adding && (
        <TransactionEditor layered preset={adding.preset} onClose={() => setAdding(null)}
          onSaved={({ activityId }) => {
            update(adding.assetId, (entry) => ({ added: [...entry.added, activityId] }));
            highlight(rowsOf(adding.assetId), "Transaksi tercatat. Sisa selisih dihitung ulang.");
          }} />
      )}
      {editingId && <ActivityEditor layered activityId={editingId} onClose={() => setEditingId("")} />}
    </div>
  );
}
