import type { ActivityDraft, AdjustmentReason, AnyActivityKind, FinanceAsset } from "@/lib/finance/types";
import { isCreditAsset, isReceivableAsset } from "./credit.ts";

/** Parses datetime-local / ISO string safely without throwing RangeError on partial manual typing. */
export function safeOccurredAtIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed)) return null;
  const date = new Date(trimmed);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    return date.toISOString();
  } catch {
    return null;
  }
}

/** Values the transaction editor opens with. Amounts are plain input text (not minor units), e.g. "1500000". */
export type TransactionPreset = Readonly<{
  kind?: AnyActivityKind;
  accountId?: string;
  destinationId?: string;
  /** Uang masuk ke atau keluar dari `accountId`: menentukan sisi akun itu pada setiap jenis yang dipilih, dan arah awal penyesuaian. */
  flow?: "in" | "out";
  amount?: string;
  categoryId?: string;
  occurredAt?: string;
  fee?: string;
  note?: string;
  sourceLabel?: string;
  allowedKinds?: readonly AnyActivityKind[];
  refundOfActivityId?: string;
}>;

/** Akun awal untuk satu jenis. Dengan `flow`, akun yang menerima uang berada di sisi tujuan transfer dan pinjaman. */
export function presetAccounts(preset: TransactionPreset | undefined, kind: AnyActivityKind): { accountId: string; destinationId: string } {
  const accountId = preset?.accountId ?? "";
  if (preset?.flow && (kind === "borrow" || (kind === "transfer" && preset.flow === "in"))) return { accountId: "", destinationId: accountId };
  return { accountId, destinationId: preset?.destinationId ?? "" };
}

export type EditorDraftInput = Readonly<{
  kind: AnyActivityKind;
  amountMinor: string;
  occurredAt: string;
  note?: string;
  primaryAssetId: string;
  destinationAssetId?: string;
  categoryId?: string;
  transferFeeMinor?: string;
  expenseCharges?: { typeId: string; amountMinor: string }[];
  repayInterestMinor?: string;
  loanInterestChargeTypeId?: string;
  refundOfActivityId?: string;
  adjustmentReason?: AdjustmentReason;
  adjustmentDirection?: "increase" | "decrease";
  /** Pengeluaran dan pemasukan saja; kosong berarti tidak dikirim. */ nonRoutine?: boolean;
}>;

/** Builds the ActivityDraft sent by TransactionEditor to POST /api/finance/post or replace (docs/CONTRACT.md). */
export function buildEditorDraft(input: EditorDraftInput): ActivityDraft {
  const { kind, amountMinor, occurredAt, note, primaryAssetId } = input;
  const usesDestinationAsPrimary =
    kind === "income" ||
    kind === "refund" ||
    (kind === "adjustment" && input.adjustmentReason === "reconciliation" && input.adjustmentDirection === "increase");
  const repayCharges =
    kind === "repay" && input.repayInterestMinor && BigInt(input.repayInterestMinor) > 0n && input.loanInterestChargeTypeId
      ? [{ typeId: input.loanInterestChargeTypeId, amountMinor: input.repayInterestMinor }]
      : undefined;
  return {
    kind,
    amountMinor,
    occurredAt,
    note,
    ...(usesDestinationAsPrimary ? { destinationAssetId: primaryAssetId } : { sourceAssetId: primaryAssetId }),
    ...(kind === "transfer"
      ? {
          destinationAssetId: input.destinationAssetId!,
          transferFeeMinor: input.transferFeeMinor,
        }
      : {}),
    ...(kind === "borrow" || kind === "repay"
      ? {
          destinationAssetId: input.destinationAssetId!,
        }
      : {}),
    ...(kind === "refund"
      ? {
          refundOfActivityId: input.refundOfActivityId,
        }
      : {}),
    ...(kind === "adjustment"
      ? {
          adjustmentReason: input.adjustmentReason ?? "reconciliation",
        }
      : {}),
    ...(kind === "expense" || kind === "income" ? { categoryId: input.categoryId || undefined, ...(input.nonRoutine !== undefined && { nonRoutine: input.nonRoutine }) } : {}),
    ...(kind === "expense" ? { charges: input.expenseCharges ?? [] } : {}),
    ...(kind === "repay" && repayCharges ? { charges: repayCharges } : {}),
  };
}

/**
 * The account a transfer into `destinationId` most likely comes from: an active, spendable, non-credit,
 * non-receivable account in the same currency, else any such account. Never the destination itself.
 */
export function pickTransferSource(assets: readonly FinanceAsset[], destinationId: string): FinanceAsset | undefined {
  const destination = assets.find((asset) => asset.id === destinationId);
  if (!destination) return undefined;
  const candidates = assets.filter((asset) => asset.id !== destinationId && asset.currency === destination.currency
    && asset.isActive && !isCreditAsset(asset) && !isReceivableAsset(asset));
  return candidates.find((asset) => asset.normallySpendable) ?? candidates[0];
}
