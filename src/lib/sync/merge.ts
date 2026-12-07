import type { SyncDraftKind, SyncProvider, WalletRecapPlan } from "./types";

export type MergeCandidate = {
  provider: SyncProvider;
  kind: SyncDraftKind;
  occurredAt: string;
  amountMinor: string;
  feeMinor: string;
  merchantName: string;
};

const MAX_MERGE_WINDOW_MS = 45 * 60 * 1000;
const GENERIC_GATEWAY_WINDOW_MS = 15 * 60 * 1000;

/**
 * Mencocokkan draft bank (Livin' Mandiri / BNI wondr) dengan email pesanan Shopee pada rentang ±45 menit
 * agar pembelian Shopee lewat QRIS atau Kartu Debit tidak pernah tercatat ganda.
 */
export function shouldAutoMergeShopee(a: MergeCandidate, b: MergeCandidate): boolean {
  const bank = a.provider === "shopee" ? b : a;
  const shopee = a.provider === "shopee" ? a : b;
  if (shopee.provider !== "shopee") return false;
  if (bank.provider !== "mandiri_livin" && bank.provider !== "bni_wondr") return false;
  if (bank.kind === "income") return false;

  const bankTime = Date.parse(bank.occurredAt);
  const shopeeTime = Date.parse(shopee.occurredAt);
  if (Number.isNaN(bankTime) || Number.isNaN(shopeeTime)) return false;

  const diffMs = Math.abs(bankTime - shopeeTime);
  if (diffMs > MAX_MERGE_WINDOW_MS) return false;

  const bankBase = BigInt(bank.amountMinor);
  const bankTotal = bankBase + BigInt(bank.feeMinor);
  const shopeeTotal = BigInt(shopee.amountMinor);
  if (bankBase !== shopeeTotal && bankTotal !== shopeeTotal) return false;

  const looksLikeShopeeMerchant = /shopee|airpay|shopeepay/i.test(bank.merchantName);
  return looksLikeShopeeMerchant || diffMs <= GENERIC_GATEWAY_WINDOW_MS;
}

export function buildMergedEnrichment(shopeeMerchant: string, shopeeNote: string | null): {
  merchantName: string;
  enrichmentNote: string;
} {
  const cleanTitle = shopeeMerchant.trim().slice(0, 200) || "Shopee";
  const cleanDetail = (shopeeNote ?? "").trim();
  return {
    merchantName: cleanTitle,
    enrichmentNote: (cleanDetail || cleanTitle).slice(0, 1000),
  };
}

/** Menghitung selisih saldo tercatat vs uang fisik dompet (bigint murni). */
export function planWalletRecap(recordedMinor: bigint, physicalMinor: bigint): WalletRecapPlan {
  const diff = physicalMinor - recordedMinor;
  if (diff === 0n) {
    return {
      recordedMinor: recordedMinor.toString(),
      physicalMinor: physicalMinor.toString(),
      differenceMinor: "0",
      absDifferenceMinor: "0",
      status: "balanced",
      suggestedKind: null,
    };
  }
  const abs = diff < 0n ? -diff : diff;
  return {
    recordedMinor: recordedMinor.toString(),
    physicalMinor: physicalMinor.toString(),
    differenceMinor: diff.toString(),
    absDifferenceMinor: abs.toString(),
    status: diff < 0n ? "shortage" : "surplus",
    suggestedKind: diff < 0n ? "expense" : "income",
  };
}
