import { isReceivableAsset } from "@/lib/domain/credit";
import { pickTransferSource } from "@/lib/domain/transaction-preset";
import type { AdjustmentReason, AnyActivityKind, FinanceAsset } from "@/lib/finance/types";

/** Set for email drafts: accounts are never prefilled by a guess, and amounts use the draft's currency until one is chosen. */
export type RequiredAccountChoice = Readonly<{ currency: string; exponent: number }>;

/**
 * Account options and the current selection for the transaction editor. By default an empty choice falls back to a
 * sensible account; with `requireAccountChoice` it stays empty until the owner picks one.
 */
export function resolveEditorAccounts({
  assets,
  kind,
  adjustmentReason,
  accountId,
  destinationId,
  requireAccountChoice: required,
}: {
  assets: readonly FinanceAsset[];
  kind: AnyActivityKind;
  adjustmentReason: AdjustmentReason;
  accountId: string;
  destinationId: string;
  requireAccountChoice?: RequiredAccountChoice;
}) {
  const active = required ? assets.filter((item) => item.isActive && item.currency === required.currency) : [...assets];
  const requiresLiabilityPrimary = kind === "borrow" || (kind === "adjustment" && adjustmentReason === "opening_debt");
  const primaryPool = requiresLiabilityPrimary
    ? active.filter((item) => item.assetClass === "liability")
    : kind === "repay"
      ? active.filter((item) => item.assetClass !== "liability")
      : active;
  const effectivePrimaryPool = required || primaryPool.length ? primaryPool : active;
  const chosenAccount = accountId ? effectivePrimaryPool.find((item) => item.id === accountId) : undefined;
  // A transfer preset names only the destination (a credit account to pay): the source defaults to a spendable account, not to that credit account.
  const account = chosenAccount ?? (required
    ? undefined
    : ((kind === "transfer" || kind === "repay") && destinationId ? pickTransferSource(active, destinationId) : undefined)
      ?? effectivePrimaryPool[0]);
  const currency = account?.currency ?? required?.currency ?? "IDR";
  const exponent = account?.exponent ?? required?.exponent ?? 0;
  const rawDestinationOptions = active.filter((item) => item.id !== account?.id && item.currency === currency);
  const destinationOptions = kind === "repay"
    ? rawDestinationOptions.filter((item) => item.assetClass === "liability")
    : kind === "borrow"
      ? rawDestinationOptions.filter((item) => item.assetClass !== "liability")
      : rawDestinationOptions;
  const effectiveDestinationOptions = required || destinationOptions.length ? destinationOptions : rawDestinationOptions;
  const chosenDestination = destinationId ? effectiveDestinationOptions.find((item) => item.id === destinationId) : undefined;
  const destination = chosenDestination ?? (required
    ? undefined
    : (kind === "transfer" && account && isReceivableAsset(account) ? pickTransferSource(active, account.id) : undefined)
      ?? effectiveDestinationOptions[0]);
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

/** The expense a refund belongs to: the current choice while it is still listed, else the first one unless a choice is required. */
export function resolveRefundOrigin(current: string, expenseIds: readonly string[], choiceRequired: boolean): string {
  if (current && expenseIds.includes(current)) return current;
  return choiceRequired ? "" : expenseIds[0] ?? "";
}

/** Whether the main account keeps its role after a kind change; money in and money out use it on opposite sides. */
export function keepsAccountRole(from: AnyActivityKind, to: AnyActivityKind): boolean {
  const receives = (kind: AnyActivityKind) => kind === "income" || kind === "refund";
  return receives(from) === receives(to);
}
