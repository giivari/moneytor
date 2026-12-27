import { inputToMinor } from "@/lib/finance/format";
import type { FinanceActivity, FinanceAsset } from "@/lib/finance/types";
import { activityGrossTotalMinor } from "@/lib/domain/activity-totals";
import { planWalletRecap } from "@/lib/sync/merge";
import type { WalletRecapPlan } from "@/lib/sync/types";

/** Pekerjaan mencocokkan satu akun: saldo yang diketik dan transaksi yang ditambahkan dari sini (id saat pertama dicatat). */
export type BalanceEntry = Readonly<{ amount: string; added: readonly string[]; at: number }>;
export type BalanceEntries = Readonly<Record<string, BalanceEntry>>;
export const EMPTY_ENTRY: BalanceEntry = { amount: "", added: [], at: 0 };

/** Isian tetap ada selama aplikasi terbuka, misalnya saat membuka draft lalu kembali. Setelah satu jam dianggap sudah lama. */
const KEPT_MS = 60 * 60 * 1000;
let saved: BalanceEntries = {};
let reopen = "";
/** Kunci anti-ganda penyesuaian per akun; ikut bertahan supaya kiriman yang diulang nanti tetap dikenali. */
export const adjustmentKeys = new Map<string, { physicalMinor: string; key: string }>();

export const savedBalances = (now = Date.now()): BalanceEntries => Object.fromEntries(Object.entries(saved).filter(([, entry]) => now - entry.at < KEPT_MS));
export const saveBalances = (entries: BalanceEntries) => { saved = entries; };
/** Halaman akun (ponsel) yang dibuka lagi saat kembali dari draftnya. */
export const accountToReopen = () => reopen;
export const reopenAccount = (id: string) => { reopen = id; };

/** Sisa selisih selalu dari saldo tercatat terbaru; null bila saldonya belum diisi atau belum berupa angka. */
export function readBalance(asset: FinanceAsset, amount: string): WalletRecapPlan | null {
  try {
    return amount.trim() ? planWalletRecap(BigInt(asset.balanceMinor), BigInt(inputToMinor(amount, asset.exponent))) : null;
  } catch { return null; }
}

/** Pengaruh sebuah transaksi pada saldo satu akun, untuk ditampilkan; null bila akunnya tidak terlibat. */
export function effectOnAccount(item: Pick<FinanceActivity, "sourceAssetId" | "destinationAssetId" | "baseAmountMinor" | "charges">, assetId: string): bigint | null {
  if (item.sourceAssetId === assetId) return -activityGrossTotalMinor(item);
  return item.destinationAssetId === assetId ? BigInt(item.baseAmountMinor) : null;
}
