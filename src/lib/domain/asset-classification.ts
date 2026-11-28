import type { FinanceAsset } from "../finance/types";
import { parseAssetTerms } from "./asset-terms.ts";

export type RegularAssetGroup = "emoney" | "tabungan" | "kas_bank";

type ClassifiableAsset = Pick<FinanceAsset, "assetTypeName" | "displayName" | "providerName" | "assetGroupName" | "note">;

/** Kartu uang elektronik (Flazz, Brizzi, TapCash, JakCard, e-Money). */
export function isEmoneyAccount(asset: ClassifiableAsset): boolean {
  const t = (asset.assetTypeName || "").toLowerCase();
  const d = (asset.displayName || "").toLowerCase();
  return (
    t.includes("e-money") ||
    d.includes("flazz") ||
    d.includes("brizzi") ||
    d.includes("tapcash") ||
    d.includes("jakcard") ||
    d.includes("e-money")
  );
}

/** Akun yang mendukung aksi cepat Top Up (kartu e-money & dompet digital / e-wallet). */
export function isTopUpAccount(asset: ClassifiableAsset): boolean {
  if (isEmoneyAccount(asset)) return true;
  const text = `${asset.assetTypeName} ${asset.providerName ?? ""} ${asset.assetGroupName ?? ""} ${asset.displayName}`.toLowerCase();
  return /emoney|uang elektronik|dompet digital|e-wallet|ewallet|gopay|shopeepay|ovo|dana|linkaja/i.test(text);
}

/** Akun tabungan atau deposito (berdasarkan jenis/nama atau memiliki suku bunga). */
export function isSavingsOrDepositAccount(asset: ClassifiableAsset): boolean {
  if (isEmoneyAccount(asset)) return false;
  const t = (asset.assetTypeName || "").toLowerCase();
  const d = (asset.displayName || "").toLowerCase();
  const terms = parseAssetTerms(asset.note);
  return (
    t.includes("deposito") ||
    d.includes("deposito") ||
    t.includes("tabungan") ||
    d.includes("tabungan") ||
    terms.interestRateBps > 0
  );
}

/** Pengelompokan tunggal untuk akun aset reguler pada halaman Aset. */
export function classifyRegularAssetGroup(asset: ClassifiableAsset): RegularAssetGroup {
  if (isEmoneyAccount(asset)) return "emoney";
  if (isSavingsOrDepositAccount(asset)) return "tabungan";
  return "kas_bank";
}
