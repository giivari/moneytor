import { isReceivableAsset } from "@/lib/domain/credit";
import { isSettledReceivable } from "@/lib/domain/receivables";
import type { AdjustmentReason, AnyActivityKind, FinanceAsset } from "@/lib/finance/types";

/** Set for email drafts: only accounts in the draft's currency are offered, and amounts use that currency until one is chosen. */
export type RequiredAccountChoice = Readonly<{ currency: string; exponent: number }>;

/** Berapa kali tiap akun dipakai, per id. */
export type AccountUses = Readonly<Record<string, number>>;

/** Piutang bukan tempat uang keluar atau masuk pada jenis ini; pelunasannya punya form sendiri. */
export const hidesReceivables = (kind: AnyActivityKind) => kind === "expense" || kind === "income" || kind === "refund" || kind === "repay";

const byUse = (items: readonly FinanceAsset[], uses: AccountUses = {}) => [...items].sort((a, b) => (uses[b.id] ?? 0) - (uses[a.id] ?? 0));

/**
 * Account options and the current selection for the transaction editor. An empty choice stays empty until the owner
 * picks one; the first account in the list is never assumed.
 */
export function resolveEditorAccounts({
  assets,
  kind,
  adjustmentReason,
  accountId,
  destinationId,
  requireAccountChoice: required,
  savedAccountId,
  accountUses,
  destinationUses,
}: {
  assets: readonly FinanceAsset[];
  kind: AnyActivityKind;
  adjustmentReason: AdjustmentReason;
  accountId: string;
  destinationId: string;
  requireAccountChoice?: RequiredAccountChoice;
  /** Akun transaksi yang sedang diubah: tetap ditawarkan walau piutang atau sudah lunas. */
  savedAccountId?: string | null;
  accountUses?: AccountUses;
  destinationUses?: AccountUses;
}) {
  const active = required ? assets.filter((item) => item.isActive && item.currency === required.currency) : [...assets];
  // Piutang yang lunas tidak punya uang untuk dipindahkan, tetapi tetap bisa menjadi tujuan.
  const hidden = hidesReceivables(kind) ? isReceivableAsset : kind === "transfer" ? isSettledReceivable : null;
  const offered = hidden ? active.filter((item) => !hidden(item) || item.id === savedAccountId) : active;
  const requiresLiabilityPrimary = kind === "borrow" || (kind === "adjustment" && adjustmentReason === "opening_debt");
  const primaryPool = requiresLiabilityPrimary
    ? offered.filter((item) => item.assetClass === "liability")
    : kind === "repay"
      ? offered.filter((item) => item.assetClass !== "liability")
      : offered;
  const effectivePrimaryPool = byUse(required || primaryPool.length ? primaryPool : offered, accountUses);
  const account = accountId ? effectivePrimaryPool.find((item) => item.id === accountId) : undefined;
  // "Bayar tagihan" names only the destination: until the source is chosen, that account sets the currency.
  const named = !account && (kind === "transfer" || kind === "repay" || kind === "borrow") && destinationId
    ? active.find((item) => item.id === destinationId)
    : undefined;
  const currency = account?.currency ?? required?.currency ?? named?.currency ?? "IDR";
  const exponent = account?.exponent ?? required?.exponent ?? named?.exponent ?? 0;
  const rawDestinationOptions = byUse(kind === "repay" ? active.filter((item) => !isReceivableAsset(item)) : active, destinationUses).filter((item) => item.id !== account?.id && (!account || item.currency === currency));
  const destinationOptions = kind === "repay"
    ? rawDestinationOptions.filter((item) => item.assetClass === "liability")
    : kind === "borrow"
      ? rawDestinationOptions.filter((item) => item.assetClass !== "liability")
      : rawDestinationOptions;
  const effectiveDestinationOptions = required || destinationOptions.length ? destinationOptions : rawDestinationOptions;
  const destination = destinationId ? effectiveDestinationOptions.find((item) => item.id === destinationId) : undefined;
  return {
    active,
    requiresLiabilityPrimary,
    primaryPool,
    effectivePrimaryPool,
    account,
    currency,
    exponent,
    effectiveDestinationOptions,
    destination,
    accountEmptyReason: required && !effectivePrimaryPool.length
      ? `Belum ada akun aktif bermata uang ${currency} untuk jenis ini. Tambahkan dulu di halaman Aset.`
      : null,
    destinationEmptyReason: required && !effectiveDestinationOptions.length
      ? kind === "repay"
        ? `Belum ada akun kredit atau pinjaman bermata uang ${currency}.`
        : `Belum ada akun lain bermata uang ${currency}. Tambahkan dulu di halaman Aset.`
      : null,
  };
}

/** The expense a refund belongs to: the current choice while it is still listed, else empty. It is never guessed. */
export function resolveRefundOrigin(current: string, expenseIds: readonly string[]): string {
  return expenseIds.includes(current) ? current : "";
}

/** Whether the main account keeps its role after a kind change; money in and money out use it on opposite sides. */
export function keepsAccountRole(from: AnyActivityKind, to: AnyActivityKind): boolean {
  const receives = (kind: AnyActivityKind) => kind === "income" || kind === "refund";
  return receives(from) === receives(to);
}
