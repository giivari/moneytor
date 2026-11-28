"use client";

import { OptionalFormSection } from "../../shared/ui/optional-form-section";
import type { TransferFeeMode } from "./payload-builders";

type TransferFeeFieldsProps = {
  currency: string;
  feeEnabled: boolean;
  feeMode: TransferFeeMode;
  fee: string;
  deductedFee: string;
  transferFeeSummaryHint: string | null;
  onFeeEnabledChange: (enabled: boolean) => void;
  onFeeModeChange: (mode: TransferFeeMode) => void;
  onFeeChange: (value: string) => void;
  onDeductedFeeChange: (value: string) => void;
};

export function TransferFeeFields({
  currency,
  feeEnabled,
  feeMode,
  fee,
  deductedFee,
  transferFeeSummaryHint,
  onFeeEnabledChange,
  onFeeModeChange,
  onFeeChange,
  onDeductedFeeChange,
}: TransferFeeFieldsProps) {
  return (
    <OptionalFormSection label="Ada biaya transfer" enabled={feeEnabled} onChange={onFeeEnabledChange}>
      <label className="field">
        <span>Skema potongan biaya</span>
        <select
          value={feeMode}
          onChange={(event) => onFeeModeChange(event.target.value as TransferFeeMode)}
        >
          <option value="addon">
            Tambah di luar nominal (Potong dari akun sumber)
          </option>
          <option value="deducted">
            Potong di dalam / di jalan (Mengurangi saldo masuk di tujuan)
          </option>
          <option value="both">
            Biaya ganda (Kena admin di akun sumber + dipotong lagi di tujuan)
          </option>
        </select>
      </label>
      {feeMode === "both" ? (
        <div className="field-grid">
          <label className="field">
            <span>Biaya di akun sumber ({currency})</span>
            <input
              inputMode="decimal"
              value={fee}
              onChange={(event) => onFeeChange(event.target.value)}
              placeholder="0"
            />
          </label>
          <label className="field">
            <span>Potongan di akun tujuan ({currency})</span>
            <input
              inputMode="decimal"
              value={deductedFee}
              onChange={(event) => onDeductedFeeChange(event.target.value)}
              placeholder="0"
            />
          </label>
        </div>
      ) : (
        <label className="field">
          <span>
            {feeMode === "deducted"
              ? `Biaya potong di tujuan (${currency})`
              : `Biaya di akun sumber (${currency})`}
          </span>
          <input
            inputMode="decimal"
            value={fee}
            onChange={(event) => onFeeChange(event.target.value)}
            placeholder="0"
          />
        </label>
      )}
      {transferFeeSummaryHint && (
        <small className="finance-hint">{transferFeeSummaryHint}</small>
      )}
    </OptionalFormSection>
  );
}
