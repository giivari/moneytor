import { computeCreditBills, isCreditAsset } from "@/lib/domain/credit";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { AdjustmentReason, AnyActivityKind, FinanceAsset } from "@/lib/finance/types";

export type SplitFriendRow = { id: string; name: string; amount: string };

export type SplitBreakdown = {
  totalBayar: string;
  talangan: string;
  porsiPribadi: string;
  perFriends: { name: string; amount: string }[];
  warning?: string;
};

export type TransferFeeMode = "addon" | "deducted" | "both";

export { safeOccurredAtIso } from "@/lib/domain/transaction-preset";

export function localDate(iso?: string) {
  const date = iso ? new Date(iso) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function formatAssetOptionLabel(item: FinanceAsset) {
  if (isCreditAsset(item)) {
    const bills = computeCreditBills(item);
    if (bills.availableLimitMinor !== null) {
      return `${item.displayName} (Kredit · Sisa limit ${formatMinor(bills.availableLimitMinor.toString(), item.currency, item.exponent)})`;
    }
    return `${item.displayName} (Kredit · Tagihan ${formatMinor(bills.totalUnpaidMinor.toString(), item.currency, item.exponent)})`;
  }
  return `${item.displayName} · ${formatMinor(item.balanceMinor, item.currency, item.exponent)}`;
}

/** Baris kecil di bawah nama akun. */
export function formatAssetBalance(item: FinanceAsset) {
  if (!isCreditAsset(item)) return `Saldo ${formatMinor(item.balanceMinor, item.currency, item.exponent)}`;
  const bills = computeCreditBills(item);
  return bills.availableLimitMinor !== null
    ? `Sisa limit ${formatMinor(bills.availableLimitMinor.toString(), item.currency, item.exponent)}`
    : `Tagihan ${formatMinor(bills.totalUnpaidMinor.toString(), item.currency, item.exponent)}`;
}

/**
 * Perkiraan saldo setelah disimpan, hanya untuk ditampilkan; yang tercatat tetap dihitung server.
 * null bila belum bisa dihitung, atau akunnya utang (di sana yang berlaku tagihan, bukan saldo).
 */
export function computeBalanceAfter({ kind, account, destination, adjustmentReason, adjustmentDirection, amount, extras }: {
  kind: AnyActivityKind;
  account: FinanceAsset | undefined;
  destination: FinanceAsset | undefined;
  adjustmentReason: AdjustmentReason;
  adjustmentDirection: "increase" | "decrease";
  amount: string;
  /** Biaya yang ikut keluar dari akun ini, sebagai teks isian. */
  extras: readonly string[];
}): { name: string; amount: string } | null {
  const shown = kind === "borrow" ? destination : account;
  if (!shown || !amount.trim() || isCreditAsset(shown) || shown.assetClass === "liability") return null;
  if (kind === "adjustment" && adjustmentReason === "opening_debt") return null;
  const adds = kind === "income" || kind === "refund" || kind === "borrow" || (kind === "adjustment" && adjustmentDirection === "increase");
  try {
    const moved = [amount, ...extras].filter((text) => text.trim()).reduce((sum, text) => sum + BigInt(inputToMinor(text, shown.exponent)), 0n);
    const after = BigInt(shown.balanceMinor) + (adds ? moved : -moved);
    return { name: shown.displayName, amount: formatMinor(after, shown.currency, shown.exponent) };
  } catch {
    return null;
  }
}

export function computeTransferFeeAmounts({
  feeEnabled,
  feeMode,
  fee,
  deductedFee,
  exponent,
}: {
  feeEnabled: boolean;
  feeMode: TransferFeeMode;
  fee: string;
  deductedFee: string;
  exponent: number;
}) {
  const addonFeeBig =
    (feeMode === "addon" || feeMode === "both") && feeEnabled && fee.trim()
      ? BigInt(inputToMinor(fee.trim(), exponent))
      : 0n;
  const deductedFeeBig = feeEnabled
    ? feeMode === "deducted"
      ? (fee.trim() ? BigInt(inputToMinor(fee.trim(), exponent)) : 0n)
      : feeMode === "both"
        ? (deductedFee.trim() ? BigInt(inputToMinor(deductedFee.trim(), exponent)) : 0n)
        : 0n
    : 0n;
  return { addonFeeBig, deductedFeeBig, totalFeeBig: addonFeeBig + deductedFeeBig };
}

export function computeTransferFeeSummaryHint({
  kind,
  feeEnabled,
  feeMode,
  fee,
  deductedFee,
  amount,
  currency,
  exponent,
}: {
  kind: AnyActivityKind;
  feeEnabled: boolean;
  feeMode: TransferFeeMode;
  fee: string;
  deductedFee: string;
  amount: string;
  currency: string;
  exponent: number;
}): string | null {
  if (kind !== "transfer" || !feeEnabled || !(fee.trim() || (feeMode === "both" && deductedFee.trim()))) {
    return null;
  }
  try {
    const { addonFeeBig, deductedFeeBig, totalFeeBig } = computeTransferFeeAmounts({
      feeEnabled,
      feeMode,
      fee,
      deductedFee,
      exponent,
    });

    if (amount.trim()) {
      const rawAmtMinor = inputToMinor(amount.trim(), exponent);
      const amtBig = BigInt(rawAmtMinor);
      const totalSource = amtBig + addonFeeBig;
      if (amtBig > deductedFeeBig) {
        const netDest = amtBig - deductedFeeBig;
        return `Keluar dari sumber: ${formatMinor(totalSource.toString(), currency, exponent)} · Masuk bersih ke tujuan: ${formatMinor(netDest.toString(), currency, exponent)} · Total biaya admin: ${formatMinor(totalFeeBig.toString(), currency, exponent)}`;
      }
      return `Total biaya admin: ${formatMinor(totalFeeBig.toString(), currency, exponent)} (Perhatian: Potongan di tujuan melebihi atau sama dengan nominal)`;
    }
    return `Biaya sumber: ${formatMinor(addonFeeBig.toString(), currency, exponent)} · Potongan tujuan: ${formatMinor(deductedFeeBig.toString(), currency, exponent)} · Total biaya: ${formatMinor(totalFeeBig.toString(), currency, exponent)}`;
  } catch {
    return null;
  }
}

export function applyEqualSplit(baseAmount: string, friends: SplitFriendRow[], exponent: number): SplitFriendRow[] {
  if (!baseAmount.trim()) return friends;
  try {
    const totalMinor = BigInt(inputToMinor(baseAmount.trim(), exponent));
    const count = 1 + friends.length;
    const shareMinor = totalMinor / BigInt(count);
    const shareInput = minorToInput(shareMinor.toString(), exponent);
    return friends.map((f) => ({ ...f, amount: shareInput }));
  } catch {
    return friends;
  }
}

export function computeSplitBreakdown({
  kind,
  splitEnabled,
  amount,
  splitFriends,
  currency,
  exponent,
}: {
  kind: AnyActivityKind;
  splitEnabled: boolean;
  amount: string;
  splitFriends: SplitFriendRow[];
  currency: string;
  exponent: number;
}): SplitBreakdown | null {
  if (kind !== "expense" || !splitEnabled || !amount.trim()) return null;
  try {
    const totalBayarBig = BigInt(inputToMinor(amount.trim(), exponent));
    let talanganTotalBig = 0n;
    const perFriends: { name: string; amount: string }[] = [];
    for (const f of splitFriends) {
      if (f.amount.trim()) {
        const m = BigInt(inputToMinor(f.amount.trim(), exponent));
        talanganTotalBig += m;
        perFriends.push({
          name: f.name.trim() || `Teman ${perFriends.length + 1}`,
          amount: formatMinor(m.toString(), currency, exponent),
        });
      }
    }
    if (talanganTotalBig > totalBayarBig) {
      return {
        totalBayar: formatMinor(totalBayarBig.toString(), currency, exponent),
        talangan: formatMinor(talanganTotalBig.toString(), currency, exponent),
        porsiPribadi: formatMinor("0", currency, exponent),
        perFriends,
        warning: "Perhatian: Total nominal talangan melebihi total nominal pembayaran.",
      };
    }
    const porsiPribadiBig = totalBayarBig - talanganTotalBig;
    return {
      totalBayar: formatMinor(totalBayarBig.toString(), currency, exponent),
      talangan: formatMinor(talanganTotalBig.toString(), currency, exponent),
      porsiPribadi: formatMinor(porsiPribadiBig.toString(), currency, exponent),
      perFriends,
    };
  } catch {
    return null;
  }
}
