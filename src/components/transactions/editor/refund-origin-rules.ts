import type { FinanceActivity } from "@/lib/finance/types";

const LIKELY = 5;

/** Refund yang sedang diubah: nominal lamanya sudah mengurangi sisa asalnya, jadi boleh dipakai lagi. */
export type OwnRefund = Readonly<{ originId: string; amountMinor: string }> | null;
type Origin = Pick<FinanceActivity, "id" | "kind" | "status" | "currency" | "baseAmountMinor" | "netMinor" | "sourceAssetId" | "occurredAt">;

/** Berapa yang masih bisa di-refund dari pengeluaran ini, termasuk biayanya. */
export function refundableMinor(item: Pick<Origin, "id" | "baseAmountMinor" | "netMinor">, own: OwnRefund = null): bigint {
  return BigInt(item.netMinor ?? item.baseAmountMinor) + (own?.originId === item.id ? BigInt(own.amountMinor) : 0n);
}

/** Nominal kosong (`needMinor` null) cukup sisa lebih dari nol. */
export function canCover(item: Origin, currency: string, needMinor: bigint | null, own: OwnRefund = null): boolean {
  const left = refundableMinor(item, own);
  return item.kind === "expense" && item.status === "posted" && item.currency === currency && left > 0n && (needMinor === null || left >= needMinor);
}

/** "Kemungkinan besar": sisanya cukup, diurutkan dari nominal terdekat, lalu akun yang sama, lalu terbaru. Kosong bila nominal belum diisi. */
export function likelyOrigins<Item extends Origin>(items: readonly Item[], { currency, needMinor, accountId, own = null }: { currency: string; needMinor: bigint | null; accountId?: string; own?: OwnRefund }): Item[] {
  if (needMinor === null) return [];
  const unique = [...new Map(items.map((item) => [item.id, item])).values()].filter((item) => canCover(item, currency, needMinor, own));
  const order = (left: bigint, right: bigint) => (left < right ? -1 : left > right ? 1 : 0);
  return unique.sort((a, b) => order(refundableMinor(a, own), refundableMinor(b, own))
    || Number(b.sourceAssetId === accountId) - Number(a.sourceAssetId === accountId)
    || Date.parse(b.occurredAt) - Date.parse(a.occurredAt)).slice(0, LIKELY);
}

/** Kenapa asal yang sudah dipilih tidak bisa dipakai untuk isian sekarang; null bila bisa. Pilihannya sendiri tidak pernah diganti. */
export function originProblem(item: Origin, currency: string, needMinor: bigint | null, own: OwnRefund, money: (minor: string) => string): string | null {
  if (item.currency !== currency) return `Pengeluaran ini memakai ${item.currency}, akunnya ${currency}.`;
  const left = refundableMinor(item, own);
  if (left <= 0n) return "Sudah di-refund seluruhnya.";
  return needMinor !== null && needMinor > left ? `Nominal melebihi sisanya, ${money(left.toString())}.` : null;
}
