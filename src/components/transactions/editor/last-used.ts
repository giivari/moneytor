import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { requestJson } from "@/lib/finance/client";
import type { AnyActivityKind, FinanceActivity, FinanceAsset } from "@/lib/finance/types";

/** Satu pemakaian kategori: bahan "Sering dipakai" dan pencarian lewat catatan lama. */
export type CategoryUse = Readonly<{ categoryId: string; note: string | null }>;
/** Pilihan terakhir untuk satu jenis transaksi. `categoryUses` urut dari yang terbaru. */
export type LastUsed = Readonly<{ accountId: string; destinationId: string; categoryUses: readonly CategoryUse[] }>;

const KEPT_USES = 200;
export const NOTHING_USED: LastUsed = { accountId: "", destinationId: "", categoryUses: [] };

const isAutomatic = (item: FinanceActivity) =>
  Boolean(item.recurringRuleName || item.automationInstanceId || item.eventInstanceId || item.allocationAssessmentId || item.allocationAdjustmentId);

/** Dari transaksi terbaru (menurut waktu dicatat). Yang dibuat otomatisasi dan talangan split bill bukan pilihan pengguna. */
export function lastUsedFrom(kind: AnyActivityKind, newestFirst: readonly FinanceActivity[], assets: readonly FinanceAsset[]): LastUsed {
  const receivables = new Set(assets.filter(isReceivableAsset).map((item) => item.id));
  const ofKind = newestFirst.filter((item) => item.kind === kind);
  const chosen = ofKind.filter((item) => !isAutomatic(item)
    && !(kind === "transfer" && item.destinationAssetId && receivables.has(item.destinationAssetId)));
  const usesOf = (list: readonly FinanceActivity[]) => list.flatMap((item) => (item.categoryId ? [{ categoryId: item.categoryId, note: item.note }] : [])).slice(0, KEPT_USES);
  const latest = chosen[0];
  // Akun tidak ditebak dari hasil otomatisasi, tetapi kategorinya tetap petunjuk yang berguna bila hanya itu riwayatnya.
  const categoryUses = usesOf(chosen.some((item) => item.categoryId) ? chosen : ofKind);
  if (!latest) return { ...NOTHING_USED, categoryUses };
  return {
    accountId: latest.sourceAssetId ?? latest.destinationAssetId ?? "",
    destinationId: latest.sourceAssetId ? latest.destinationAssetId ?? "" : "",
    categoryUses,
  };
}

export function withLatest(previous: LastUsed, saved: { accountId: string; destinationId: string; categoryId: string; note: string }): LastUsed {
  return {
    accountId: saved.accountId,
    destinationId: saved.destinationId,
    categoryUses: saved.categoryId
      ? [{ categoryId: saved.categoryId, note: saved.note.trim() || null }, ...previous.categoryUses].slice(0, KEPT_USES)
      : previous.categoryUses,
  };
}

/**
 * Akun awal form. Kosong bila akunnya sudah tidak aktif. Dengan tujuan yang sudah ditentukan (Bayar tagihan, Isi saldo)
 * akun asal harus semata uang, bukan tujuan itu sendiri, dan bukan akun kredit atau piutang.
 */
export function lastUsedAccounts(last: LastUsed, assets: readonly FinanceAsset[], fixedDestinationId?: string) {
  const account = assets.find((item) => item.id === last.accountId);
  if (!fixedDestinationId) return { accountId: account?.id ?? "", destinationId: last.destinationId };
  const target = assets.find((item) => item.id === fixedDestinationId);
  const fits = account && account.id !== fixedDestinationId && account.currency === target?.currency
    && !isCreditAsset(account) && !isReceivableAsset(account);
  return { accountId: fits ? account.id : "", destinationId: fixedDestinationId };
}

const cache = new Map<AnyActivityKind, LastUsed>();
export const cachedLastUsed = (kind: AnyActivityKind) => cache.get(kind);
export const rememberLastUsed = (kind: AnyActivityKind, value: LastUsed) => { cache.set(kind, value); };

export async function loadLastUsed(kind: AnyActivityKind, assets: readonly FinanceAsset[]): Promise<LastUsed> {
  const { items } = await requestJson<{ items: FinanceActivity[] }>(`/api/finance/activities?kind=${kind}&orderBy=created`, { cache: "no-store" });
  return lastUsedFrom(kind, items, assets);
}
