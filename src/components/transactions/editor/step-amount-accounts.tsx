"use client";

import type { calculateCreditInstallmentPlan } from "@/lib/domain/credit";
import { formatMinor } from "@/lib/finance/format";
import type { AdjustmentReason, AnyActivityKind, CatalogRecord, FinanceActivity, FinanceAsset } from "@/lib/finance/types";
import { InlineCatalogSelect } from "../../shared/ui/inline-catalog-select";
import { CreditInstallmentFields } from "./credit-installment-fields";
import { formatAssetOptionLabel, type SplitBreakdown, type SplitFriendRow } from "./payload-builders";
import { SplitBillFields } from "./split-bill-fields";

type StepAmountAccountsProps = {
  kind: AnyActivityKind;
  kindLabel: string;
  currency: string;
  exponent: number;
  amount: string;
  account: FinanceAsset | undefined;
  destination: FinanceAsset | undefined;
  effectivePrimaryPool: FinanceAsset[];
  primaryPoolLength: number;
  requiresLiabilityPrimary: boolean;
  effectiveDestinationOptions: FinanceAsset[];
  /** Why a list has no accounts to choose from; null while it has some. */
  accountEmptyReason: string | null;
  destinationEmptyReason: string | null;
  categories: CatalogRecord[];
  categoryId: string;
  note: string;
  adjustmentReason: AdjustmentReason;
  adjustmentDirection: "increase" | "decrease";
  refundOfActivityId: string;
  refundExpenses: FinanceActivity[];
  refundExpensesLoading: boolean;
  selectedRefundOrigin: FinanceActivity | undefined;
  isCreditPurchase: boolean;
  isDebtScheduleApplicable: boolean;
  tenorMonths: number;
  cycleOverride: "auto" | "current" | "next";
  cutoffDay: number;
  autoAfterCutoff: boolean;
  currentDueShort: string;
  nextDueShort: string;
  targetCycle: "current" | "next";
  interestValue: string;
  interestMode: "percent" | "flat_minor";
  creditPlan: ReturnType<typeof calculateCreditInstallmentPlan> | null;
  splitEnabled: boolean;
  splitMode: "custom" | "equal";
  splitFriends: SplitFriendRow[];
  splitBreakdown: SplitBreakdown | null;
  onChangeKindStep: () => void;
  onQuickSplitBill?: () => void;
  onAmountChange: (value: string) => void;
  onAccountIdChange: (value: string) => void;
  onDestinationIdChange: (value: string) => void;
  onCategoryIdChange: (value: string) => void;
  onCategoryCreated: () => void;
  onNoteChange: (value: string) => void;
  onAdjustmentReasonChange: (value: AdjustmentReason) => void;
  onAdjustmentDirectionChange: (value: "increase" | "decrease") => void;
  onRefundOfActivityIdChange: (value: string) => void;
  onTenorChange: (value: number) => void;
  onCycleOverrideChange: (value: "auto" | "current" | "next") => void;
  onInterestValueChange: (value: string) => void;
  onInterestModeChange: (value: "percent" | "flat_minor") => void;
  onSplitModeChange: (mode: "custom" | "equal") => void;
  onSplitFriendsChange: (friends: SplitFriendRow[]) => void;
  onCancelSplit: () => void;
};

export function StepAmountAccounts({
  kind,
  kindLabel,
  currency,
  exponent,
  amount,
  account,
  destination,
  effectivePrimaryPool,
  primaryPoolLength,
  requiresLiabilityPrimary,
  effectiveDestinationOptions,
  accountEmptyReason,
  destinationEmptyReason,
  categories,
  categoryId,
  note,
  adjustmentReason,
  adjustmentDirection,
  refundOfActivityId,
  refundExpenses,
  refundExpensesLoading,
  selectedRefundOrigin,
  isCreditPurchase,
  isDebtScheduleApplicable,
  tenorMonths,
  cycleOverride,
  cutoffDay,
  autoAfterCutoff,
  currentDueShort,
  nextDueShort,
  targetCycle,
  interestValue,
  interestMode,
  creditPlan,
  splitEnabled,
  splitMode,
  splitFriends,
  splitBreakdown,
  onChangeKindStep,
  onQuickSplitBill,
  onAmountChange,
  onAccountIdChange,
  onDestinationIdChange,
  onCategoryIdChange,
  onCategoryCreated,
  onNoteChange,
  onAdjustmentReasonChange,
  onAdjustmentDirectionChange,
  onRefundOfActivityIdChange,
  onTenorChange,
  onCycleOverrideChange,
  onInterestValueChange,
  onInterestModeChange,
  onSplitModeChange,
  onSplitFriendsChange,
  onCancelSplit,
}: StepAmountAccountsProps) {
  return (
    <>
      <p className="transaction-kind-summary">
        <span>Jenis</span>
        <strong>{kindLabel}</strong>
        <button type="button" className="text-link" onClick={onChangeKindStep}>
          Ubah
        </button>
        {onQuickSplitBill && kind === "expense" && !splitEnabled && (
          <button type="button" className="text-link" onClick={onQuickSplitBill}>
            Split Bill
          </button>
        )}
      </p>
      {kind === "adjustment" && (
        <div className="field-grid">
          <label className="field">
            <span>Alasan koreksi</span>
            <select
              value={adjustmentReason}
              onChange={(event) => onAdjustmentReasonChange(event.target.value as AdjustmentReason)}
            >
              <option value="reconciliation">Rekonsiliasi saldo</option>
              <option value="opening_debt">Saldo awal utang / kewajiban</option>
            </select>
          </label>
          {adjustmentReason === "reconciliation" && (
            <label className="field">
              <span>Arah koreksi</span>
              <select
                value={adjustmentDirection}
                onChange={(event) => onAdjustmentDirectionChange(event.target.value as "increase" | "decrease")}
              >
                <option value="increase">Tambah saldo (masuk ke aset)</option>
                <option value="decrease">Kurangi saldo (keluar dari aset)</option>
              </select>
            </label>
          )}
        </div>
      )}
      <label className="field transaction-amount-field">
        <span>{isCreditPurchase ? `Harga pokok transaksi (${currency})` : `Jumlah (${currency})`}</span>
        <input required inputMode="decimal" value={amount} onChange={(event) => onAmountChange(event.target.value)} placeholder="0" />
      </label>
      <label className="field">
        <span>
          {kind === "income"
            ? "Aset penerima"
            : kind === "refund"
              ? "Aset penerima refund"
              : kind === "borrow" || (kind === "adjustment" && adjustmentReason === "opening_debt")
                ? "Akun kewajiban (sumber utang)"
                : "Aset sumber"}
        </span>
        <select required value={account?.id ?? ""} onChange={(event) => onAccountIdChange(event.target.value)}>
          <option value="">Pilih aset aktif</option>
          {effectivePrimaryPool.map((item) => (
            <option key={item.id} value={item.id}>
              {formatAssetOptionLabel(item)}
            </option>
          ))}
        </select>
      </label>
      {accountEmptyReason && <small className="finance-hint" role="status">{accountEmptyReason}</small>}
      {!accountEmptyReason && requiresLiabilityPrimary && primaryPoolLength === 0 && (
        <small className="finance-hint">Belum ada akun dengan kelas Kewajiban (liability). Buat atau pilih akun kewajiban terlebih dahulu.</small>
      )}
      {kind === "refund" && (
        <label className="field">
          <span>Pengeluaran asal yang di-refund</span>
          <select
            required
            value={refundOfActivityId}
            onChange={(event) => onRefundOfActivityIdChange(event.target.value)}
            disabled={refundExpensesLoading}
          >
            <option value="">{refundExpensesLoading ? "Memuat daftar pengeluaran…" : "Pilih pengeluaran asal"}</option>
            {refundExpenses.map((item) => (
              <option key={item.id} value={item.id}>
                {(item.note || item.categoryName || "Pengeluaran")} · {item.sourceName} · Sisa {formatMinor(item.netMinor ?? item.baseAmountMinor, item.currency, item.exponent)}
              </option>
            ))}
          </select>
          {selectedRefundOrigin && (
            <small className="finance-hint">
              Sudah di-refund: <strong>{formatMinor(selectedRefundOrigin.refundedMinor ?? "0", selectedRefundOrigin.currency, selectedRefundOrigin.exponent)}</strong>
              {" · "}Sisa dapat di-refund: <strong>{formatMinor(selectedRefundOrigin.netMinor ?? selectedRefundOrigin.baseAmountMinor, selectedRefundOrigin.currency, selectedRefundOrigin.exponent)}</strong>
            </small>
          )}
        </label>
      )}

      {(isCreditPurchase || isDebtScheduleApplicable) && (
        <CreditInstallmentFields
          tenorMonths={tenorMonths}
          cycleOverride={cycleOverride}
          cutoffDay={cutoffDay}
          autoAfterCutoff={autoAfterCutoff}
          currentDueShort={currentDueShort}
          nextDueShort={nextDueShort}
          targetCycle={targetCycle}
          isDebtScheduleApplicable={isDebtScheduleApplicable}
          interestValue={interestValue}
          interestMode={interestMode}
          currency={currency}
          exponent={exponent}
          creditPlan={creditPlan}
          onTenorChange={onTenorChange}
          onCycleOverrideChange={onCycleOverrideChange}
          onInterestValueChange={onInterestValueChange}
          onInterestModeChange={onInterestModeChange}
        />
      )}

      {(kind === "transfer" || kind === "borrow" || kind === "repay") && (
        <label className="field">
          <span>{kind === "repay" ? "Aset tujuan (akun kewajiban)" : kind === "borrow" ? "Aset tujuan (penerima dana)" : "Aset tujuan"}</span>
          <select
            required
            value={destination?.id ?? ""}
            onChange={(event) => onDestinationIdChange(event.target.value)}
          >
            <option value="">Pilih aset tujuan</option>
            {effectiveDestinationOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {formatAssetOptionLabel(item)}
              </option>
            ))}
          </select>
          {destinationEmptyReason && <small className="finance-hint" role="status">{destinationEmptyReason}</small>}
        </label>
      )}

      {kind === "expense" && splitEnabled && (
        <SplitBillFields
          amount={amount}
          currency={currency}
          exponent={exponent}
          splitMode={splitMode}
          splitFriends={splitFriends}
          splitBreakdown={splitBreakdown}
          onSplitModeChange={onSplitModeChange}
          onSplitFriendsChange={onSplitFriendsChange}
          onCancelSplit={onCancelSplit}
        />
      )}

      {(kind === "expense" || kind === "income") ? (
        <div className="field-grid">
          <InlineCatalogSelect
            label="Kategori (opsional)"
            catalog="transactionCategories"
            appliesTo={kind}
            value={categoryId}
            emptyLabel="Tanpa kategori"
            items={categories}
            onCreated={onCategoryCreated}
            onChange={onCategoryIdChange}
          />
          <label className="field">
            <span>Catatan (opsional)</span>
            <input
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="Tambahkan keterangan bila perlu"
              maxLength={1000}
            />
          </label>
        </div>
      ) : (
        <label className="field">
          <span>Catatan (opsional)</span>
          <input
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder="Tambahkan keterangan bila perlu"
            maxLength={1000}
          />
        </label>
      )}
    </>
  );
}
