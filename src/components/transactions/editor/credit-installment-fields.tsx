"use client";

import type { calculateCreditInstallmentPlan } from "@/lib/domain/credit";
import { formatMinor } from "@/lib/finance/format";

type CreditInstallmentFieldsProps = {
  tenorMonths: number;
  cycleOverride: "auto" | "current" | "next";
  cutoffDay: number;
  autoAfterCutoff: boolean;
  currentDueShort: string;
  nextDueShort: string;
  targetCycle: "current" | "next";
  isDebtScheduleApplicable: boolean;
  interestValue: string;
  interestMode: "percent" | "flat_minor";
  currency: string;
  exponent: number;
  creditPlan: ReturnType<typeof calculateCreditInstallmentPlan> | null;
  onTenorChange: (value: number) => void;
  onCycleOverrideChange: (value: "auto" | "current" | "next") => void;
  onInterestValueChange: (value: string) => void;
  onInterestModeChange: (value: "percent" | "flat_minor") => void;
};

export function CreditInstallmentFields({
  tenorMonths,
  cycleOverride,
  cutoffDay,
  autoAfterCutoff,
  currentDueShort,
  nextDueShort,
  targetCycle,
  isDebtScheduleApplicable,
  interestValue,
  interestMode,
  currency,
  exponent,
  creditPlan,
  onTenorChange,
  onCycleOverrideChange,
  onInterestValueChange,
  onInterestModeChange,
}: CreditInstallmentFieldsProps) {
  return (
    <div className="credit-payment-scheme">
      <div className="field-grid">
        <label className="field">
          <span>Tenor / Skema pembayaran</span>
          <select
            value={tenorMonths}
            onChange={(event) => onTenorChange(Number(event.target.value))}
          >
            <option value={1}>Bayar penuh 1x (Beli Sekarang Bayar Nanti)</option>
            <option value={2}>Cicilan 2 bulan (2x)</option>
            <option value={3}>Cicilan 3 bulan (3x)</option>
            <option value={6}>Cicilan 6 bulan (6x)</option>
            <option value={12}>Cicilan 12 bulan (12x)</option>
            <option value={24}>Cicilan 24 bulan (24x)</option>
          </select>
        </label>
        <label className="field">
          <span>Masuk ke periode tagihan</span>
          <select
            value={cycleOverride}
            onChange={(event) => onCycleOverrideChange(event.target.value as "auto" | "current" | "next")}
          >
            <option value="auto">
              Otomatis sesuai cutoff tgl {cutoffDay} ({autoAfterCutoff ? `Jatuh tempo ${nextDueShort}` : `Jatuh tempo ${currentDueShort}`})
            </option>
            <option value="current">Tagihan terdekat (Jatuh tempo {currentDueShort})</option>
            <option value="next">Tagihan bulan depan (Jatuh tempo {nextDueShort})</option>
          </select>
        </label>
      </div>

      {!isDebtScheduleApplicable && (
        <div className="field-grid">
          <label className="field">
            <span>Bunga / biaya kredit per bulan</span>
            <input
              inputMode="decimal"
              value={interestValue}
              onChange={(event) => onInterestValueChange(event.target.value)}
              placeholder={interestMode === "percent" ? "Mis. 2.95 atau 0" : "0"}
            />
          </label>
          <label className="field">
            <span>Satuan bunga</span>
            <select
              value={interestMode}
              onChange={(event) => onInterestModeChange(event.target.value as "percent" | "flat_minor")}
            >
              <option value="percent">Persen (% per bulan, mis. 2.95%)</option>
              <option value="flat_minor">Nominal tetap ({currency} per bulan)</option>
            </select>
          </label>
        </div>
      )}

      {creditPlan && (
        <small className="finance-hint">
          {tenorMonths === 1 ? (
            <span>
              Total tagihan: <strong>{formatMinor(creditPlan.firstMonthTotalMinor, currency, exponent)}</strong>{" "}
              (pokok {formatMinor(creditPlan.monthlyPrincipalMinor, currency, exponent)} + bunga/biaya {formatMinor(creditPlan.monthlyInterestMinor, currency, exponent)}) → Masuk ke tagihan jatuh tempo <strong>{targetCycle === "next" ? nextDueShort : currentDueShort}</strong>.
            </span>
          ) : (
            <span>
              Cicilan per bulan: <strong>{formatMinor(creditPlan.firstMonthTotalMinor, currency, exponent)}</strong>{" "}
              (pokok {formatMinor(creditPlan.monthlyPrincipalMinor, currency, exponent)} + bunga {formatMinor(creditPlan.monthlyInterestMinor, currency, exponent)} / bln · Total {tenorMonths}x = {formatMinor(creditPlan.grandTotalMinor, currency, exponent)}). Cicilan 1/{tenorMonths} masuk ke tagihan <strong>{targetCycle === "next" ? nextDueShort : currentDueShort}</strong>.
            </span>
          )}
        </small>
      )}
    </div>
  );
}
