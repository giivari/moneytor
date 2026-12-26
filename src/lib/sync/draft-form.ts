import { isDedicatedCategory } from "../domain/catalog.ts";
import { DRAFT_ALREADY_RECORDED } from "../domain/idempotency.ts";
import { minorToInput } from "../finance/format.ts";
import type { CatalogRecord, FinanceAsset } from "../finance/types";
import type { SyncDraftKind, SyncDraftRecord } from "./types";

export type DraftEditState = {
  kind: SyncDraftKind;
  sourceAssetId: string;
  destinationAssetId: string;
  categoryId: string;
  amount: string;
  fee: string;
  note: string;
};

/** Accounts a draft may be recorded to: active and in the draft's own currency, so its amount is never read as another currency. */
export function draftAccountOptions(assets: readonly FinanceAsset[], currency: string): FinanceAsset[] {
  return assets.filter((asset) => asset.isActive && asset.currency === currency);
}

/** The suggested category, only while it can still be chosen in the form. Without one the draft is recorded through the form. */
export function draftCategory(draft: Pick<SyncDraftRecord, "kind" | "suggestedCategoryId">, categories: readonly CatalogRecord[]): CatalogRecord | undefined {
  return categories.find((item) => item.id === draft.suggestedCategoryId && item.isActive && item.appliesTo === draft.kind && !isDedicatedCategory(item));
}

/** What the owner reads when a draft could not be recorded; a key that is already used means it was recorded before. */
export function draftRecordError(cause: unknown, fallback: string): string {
  const message = cause instanceof Error ? cause.message : fallback;
  return message.startsWith("Kunci permintaan") ? DRAFT_ALREADY_RECORDED : message;
}

/** Opens a draft with the matched account only. Without a usable match the account stays empty; it is never guessed. */
export function initialDraftState(draft: SyncDraftRecord, accounts: readonly FinanceAsset[]): DraftEditState {
  const matchedId = accounts.find((account) => account.id === draft.suggestedAssetId)?.id ?? "";
  return {
    kind: draft.kind,
    sourceAssetId: draft.kind === "income" ? "" : matchedId,
    destinationAssetId: draft.kind === "income" ? matchedId : "",
    categoryId: draft.suggestedCategoryId ?? "",
    amount: minorToInput(draft.amountMinor, draft.exponent),
    fee: BigInt(draft.feeMinor) > 0n ? minorToInput(draft.feeMinor, draft.exponent) : "",
    note: draft.merchantName.slice(0, 300),
  };
}

/** Why a draft cannot be recorded yet, or null once every account it needs has been chosen. */
export function draftAccountIssue(
  form: Pick<DraftEditState, "kind" | "sourceAssetId" | "destinationAssetId">,
  accounts: readonly FinanceAsset[],
  currency: string,
): string | null {
  if (!accounts.length) return `Belum ada akun aktif bermata uang ${currency}. Tambahkan dulu di halaman Aset.`;
  const isChosen = (id: string) => accounts.some((account) => account.id === id);
  if (form.kind === "income") return isChosen(form.destinationAssetId) ? null : "Pilih akun dulu.";
  if (form.kind === "expense") return isChosen(form.sourceAssetId) ? null : "Pilih akun dulu.";
  if (accounts.length < 2) return `Transfer butuh dua akun aktif bermata uang ${currency}. Tambahkan dulu di halaman Aset.`;
  const hasSource = isChosen(form.sourceAssetId), hasDestination = isChosen(form.destinationAssetId);
  if (!hasSource && !hasDestination) return "Pilih akun asal dan tujuan dulu.";
  if (!hasSource) return "Pilih akun asal dulu.";
  if (!hasDestination) return "Pilih akun tujuan dulu.";
  return form.sourceAssetId === form.destinationAssetId ? "Akun asal dan tujuan harus berbeda." : null;
}
