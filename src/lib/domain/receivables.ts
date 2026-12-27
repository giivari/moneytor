import type { FinanceAsset } from "../finance/types";
import { isReceivableAsset } from "./credit.ts";
import { fallbackMonogram } from "./provider-marks.ts";

/**
 * Piutang bersaldo nol: disembunyikan dari daftar, tetapi akunnya tetap aktif. Split bill mencari akun piutang aktif
 * menurut nama; akun yang diarsipkan akan dibuatkan kembarannya.
 */
export const isSettledReceivable = (asset: Pick<FinanceAsset, "assetClass" | "balanceMinor">) => isReceivableAsset(asset) && BigInt(asset.balanceMinor) === 0n;

/** "Piutang · kak villi" menjadi "kak villi": untuk daftar yang sudah berjudul Piutang. */
export const receivablePerson = (asset: Pick<FinanceAsset, "displayName">) => asset.displayName.replace(/^\s*piutang\s*·\s*/i, "").trim() || asset.displayName;

/** Inisial orangnya; namanya tidak dicocokkan dengan merek ("Dana" di sini orang, bukan dompet digital). */
export const receivableMark = (asset: Pick<FinanceAsset, "displayName">) => ({ monogram: fallbackMonogram(receivablePerson(asset)), tone: "teal", matchedKey: null }) as const;

/** Jenis akun untuk dibaca. Akun piutang meniru jenis akun pembayarnya ("Rekening bank"), dan itu bukan jenis piutangnya. */
export const accountTypeText = (asset: Pick<FinanceAsset, "assetClass" | "assetTypeName">) => (isReceivableAsset(asset) ? "Piutang" : asset.assetTypeName);
