"use client";

import { formatMinor, inputToMinor } from "@/lib/finance/format";
import { formatDateId } from "@/lib/format/date";
import { formatQuantity } from "@/lib/investments/display";
import { tradeCash } from "@/lib/investments/math";
import {
  deriveUnitsForGross,
  pendingCashPreview,
  priceSourceShortLabel,
  type TradeInputMode,
  type TradeSettlementMode,
} from "@/lib/investments/trade-form";
import type { FinanceAsset } from "@/lib/finance/types";
import type { Holding, InvestmentSnapshot, PricePoint } from "@/lib/investments/types";
import { decimalInput } from "./investment-shared";

export interface TradeFormFieldsProps {
  snapshot: InvestmentSnapshot;
  assets: FinanceAsset[];
  isCorrection: boolean;
  kind: "buy" | "sell";
  settlement: TradeSettlementMode;
  inputMode: TradeInputMode;
  portfolioId: string;
  instrumentId: string;
  cashAssetId: string;
  currency: string;
  exponent: number;
  grossInput: string;
  quantity: string;
  quantityOverridden: boolean;
  unitPrice: string;
  fee: string;
  occurredAt: string;
  note: string;
  holding?: Holding;
  latestPrice: PricePoint | null;
  onKindChange: (kind: "buy" | "sell") => void;
  onSettlementChange: (mode: TradeSettlementMode) => void;
  onInputModeChange: (mode: TradeInputMode) => void;
  onPortfolioChange: (portfolioId: string) => void;
  onInstrumentChange: (instrumentId: string) => void;
  onCashAssetChange: (assetId: string) => void;
  onGrossChange: (value: string) => void;
  onQuantityChange: (value: string) => void;
  onResetQuantityOverride: () => void;
  onUnitPriceChange: (value: string) => void;
  onFeeChange: (value: string) => void;
  onOccurredAtChange: (value: string) => void;
  onNoteChange: (value: string) => void;
}

export function TradeFormFields(props: TradeFormFieldsProps) {
  const {
    snapshot, assets, isCorrection, kind, settlement, inputMode, portfolioId, instrumentId,
    cashAssetId, currency, exponent, grossInput, quantity, quantityOverridden, unitPrice, fee,
    occurredAt, note, holding, latestPrice,
  } = props;
  const portfolio = snapshot.portfolios.find((p) => p.id === portfolioId);
  const currencyLabel = currency === "IDR" ? "Rp" : currency;
  const isPendingBuy = !isCorrection && kind === "buy" && settlement === "pending";
  const isPendingSell = !isCorrection && kind === "sell" && settlement === "pending";
  const isPending = isPendingBuy || isPendingSell;
  const availableQty = holding?.availableQuantity ?? holding?.quantity ?? "0";
  const pendingSellQty = holding?.pendingSellQuantity ?? "0";
  const hasPendingSellLock = pendingSellQty !== "0";

  let effectiveQuantity = quantity;
  if (!isPending && inputMode === "gross" && !quantityOverridden) {
    try {
      const grossMinor = inputToMinor(grossInput, exponent);
      effectiveQuantity = deriveUnitsForGross(grossMinor, unitPrice, exponent) ?? "";
    } catch {
      effectiveQuantity = "";
    }
  }

  let preview: { gross: bigint; fee: bigint; cash: bigint } | null = null;
  let previewError = "";
  if (isPendingBuy) {
    try {
      preview = pendingCashPreview(inputToMinor(grossInput, exponent), inputToMinor(fee || "0", exponent));
    } catch { /* Incomplete input while typing. */ }
  } else if (!isPendingSell) {
    try {
      const grossMinor = inputMode === "gross" ? inputToMinor(grossInput, exponent) : undefined;
      preview = tradeCash(kind, decimalInput(effectiveQuantity), decimalInput(unitPrice), inputToMinor(fee || "0", exponent), exponent, grossMinor);
    } catch (cause) {
      if (inputMode === "gross" && quantityOverridden && grossInput.trim() && unitPrice.trim() && quantity.trim()) {
        previewError = cause instanceof Error ? cause.message : "";
      }
    }
  }

  const sellAvailabilityHint = (
    <p className="finance-hint">
      Tersedia untuk dijual: {formatQuantity(availableQty)} unit
      {hasPendingSellLock ? ` (${formatQuantity(pendingSellQty)} unit sedang dikunci order jual)` : ""}.
      {!isPendingSell ? " Riwayat pada tanggal transaksi juga harus mencukupi." : ""}
    </p>
  );

  return (
    <>
      <div className="field">
        <span>Jenis transaksi</span>
        <div className="segmented investment-kind" data-kind={kind} role="group" aria-label="Beli atau jual">
          {(["buy", "sell"] as const).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={kind === k}
              className={kind === k ? "selected" : ""}
              onClick={() => props.onKindChange(k)}
            >
              {k === "buy" ? "Beli" : "Jual"}
            </button>
          ))}
        </div>
      </div>
      <p className="finance-hint">
        Beli memindahkan kas menjadi unit investasi. Jual melepas unit dan mengembalikan hasil ke aset kas.
      </p>

      <label className="field">
        <span>Portofolio</span>
        <select required value={portfolioId} onChange={(e) => props.onPortfolioChange(e.target.value)}>
          <option value="">Pilih portofolio</option>
          {snapshot.portfolios.filter((p) => p.isActive).map((p) => (
            <option key={p.id} value={p.id}>{p.displayName} · {p.currency}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>Instrumen</span>
        <select required value={instrumentId} onChange={(e) => props.onInstrumentChange(e.target.value)}>
          <option value="">Pilih instrumen</option>
          {snapshot.instruments
            .filter((i) => i.isActive && i.currency === portfolio?.currency)
            .map((i) => (
              <option key={i.id} value={i.id}>{i.displayName} · {i.currency}</option>
            ))}
        </select>
      </label>

      {!isCorrection && (
        <div className="field">
          <span>Penyelesaian</span>
          <div className="segmented" role="group" aria-label="Penyelesaian transaksi">
            <button
              type="button"
              aria-pressed={settlement === "settled"}
              className={settlement === "settled" ? "selected" : ""}
              onClick={() => props.onSettlementChange("settled")}
            >
              Langsung selesai
            </button>
            <button
              type="button"
              aria-pressed={settlement === "pending"}
              className={settlement === "pending" ? "selected" : ""}
              onClick={() => props.onSettlementChange("pending")}
            >
              Menunggu konfirmasi (Pending)
            </button>
          </div>
        </div>
      )}

      {!isPending && (
        <div className="field">
          <span>Cara input</span>
          <div className="segmented" role="group" aria-label="Cara input nominal atau unit">
            <button
              type="button"
              aria-pressed={inputMode === "gross"}
              className={inputMode === "gross" ? "selected" : ""}
              onClick={() => props.onInputModeChange("gross")}
            >
              Nominal ({currencyLabel})
            </button>
            <button
              type="button"
              aria-pressed={inputMode === "unit"}
              className={inputMode === "unit" ? "selected" : ""}
              onClick={() => props.onInputModeChange("unit")}
            >
              Unit
            </button>
          </div>
        </div>
      )}

      {isPendingSell && (
        <>
          <label className="field">
            <span className="inv-field-label-row">
              <span>Jumlah unit yang dijual</span>
              {availableQty !== "0" && (
                <button
                  type="button"
                  className="text-link inv-inline-reset"
                  onClick={() => props.onQuantityChange(availableQty)}
                >
                  Jual semua ({formatQuantity(availableQty)})
                </button>
              )}
            </span>
            <input
              inputMode="decimal"
              required
              value={quantity}
              onChange={(e) => props.onQuantityChange(e.target.value)}
              placeholder="0"
            />
          </label>
          {sellAvailabilityHint}
        </>
      )}

      {(isPendingBuy || (!isPending && inputMode === "gross")) && (
        <label className="field">
          <span>Nominal pokok ({currencyLabel})</span>
          <input
            inputMode="decimal"
            required
            value={grossInput}
            onChange={(e) => props.onGrossChange(e.target.value)}
            placeholder="0"
          />
        </label>
      )}

      {!isPending && inputMode === "gross" && (
        <>
          <label className="field">
            <span>Harga / NAB per unit ({currency})</span>
            <input
              inputMode="decimal"
              required
              value={unitPrice}
              onChange={(e) => props.onUnitPriceChange(e.target.value)}
              placeholder="0"
            />
          </label>
          {latestPrice && (
            <p className="finance-hint">
              Harga pasar terakhir: {formatDateId(latestPrice.asOf)} ({priceSourceShortLabel(latestPrice)}). Dapat diubah sesuai bukti transaksi.
            </p>
          )}
          <label className="field">
            <span className="inv-field-label-row">
              <span>Jumlah unit</span>
              {quantityOverridden && (
                <button
                  type="button"
                  className="text-link inv-inline-reset"
                  onClick={props.onResetQuantityOverride}
                >
                  Hitung ulang dari Nominal ÷ NAB
                </button>
              )}
            </span>
            <input
              inputMode="decimal"
              required
              value={effectiveQuantity}
              onChange={(e) => props.onQuantityChange(e.target.value)}
              placeholder="Otomatis dari Nominal ÷ NAB"
            />
          </label>
          <p className="finance-hint">
            {quantityOverridden
              ? "Jumlah unit disesuaikan manual; nominal pokok eksak tetap dipertahankan agar kas tidak meleset."
              : "Dihitung otomatis dari Nominal ÷ NAB (tetap dapat disesuaikan persis seperti bukti transaksi)."}
          </p>
          {kind === "sell" && sellAvailabilityHint}
        </>
      )}

      {!isPending && inputMode === "unit" && (
        <>
          <label className="field">
            <span>Jumlah unit</span>
            <input
              inputMode="decimal"
              required
              value={quantity}
              onChange={(e) => props.onQuantityChange(e.target.value)}
              placeholder="0"
            />
          </label>
          {kind === "sell" && sellAvailabilityHint}
          <label className="field">
            <span>Harga eksekusi per unit ({currency})</span>
            <input
              inputMode="decimal"
              required
              value={unitPrice}
              onChange={(e) => props.onUnitPriceChange(e.target.value)}
              placeholder="0"
            />
          </label>
        </>
      )}

      <label className="field">
        <span>{kind === "buy" ? "Aset kas pembayar" : "Aset kas penerima"}</span>
        <select required value={cashAssetId} onChange={(e) => props.onCashAssetChange(e.target.value)}>
          <option value="">Pilih aset kas</option>
          {assets.filter((a) => a.currency === currency).map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} · {formatMinor(a.balanceMinor, a.currency, a.exponent)}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>{isPendingSell ? `Estimasi biaya pencairan (${currency}, opsional)` : `Biaya transaksi (${currency})`}</span>
        <input
          inputMode="decimal"
          required={!isPendingSell}
          value={fee}
          onChange={(e) => props.onFeeChange(e.target.value)}
          placeholder="0"
        />
      </label>

      {previewError && <p className="finance-error" role="status">{previewError}</p>}

      {preview && (
        <dl className="investment-preview">
          <div>
            <dt>{kind === "buy" ? "Nilai pembelian" : "Nilai penjualan"}</dt>
            <dd>{formatMinor(preview.gross, currency, exponent)}</dd>
          </div>
          <div>
            <dt>Biaya</dt>
            <dd>{formatMinor(preview.fee, currency, exponent)}</dd>
          </div>
          <div>
            <dt>
              {isPendingBuy ? "Total kas langsung terpotong" : kind === "buy" ? "Total kas keluar" : "Kas diterima"}
            </dt>
            <dd>{formatMinor(preview.cash, currency, exponent)}</dd>
          </div>
        </dl>
      )}

      <p className="finance-hint">
        {isPendingBuy
          ? "Kas langsung terpotong sekarang agar saldo rekening tetap akurat; jumlah unit dan NAB diisi saat konfirmasi transaksi keluar."
          : isPendingSell
          ? "Unit akan dikunci agar tidak terjual ganda. Saldo kas rekening tujuan belum bertambah sampai pencairan selesai."
          : `Pokok ${kind === "buy" ? "pembelian" : "penjualan"} bukan ${kind === "buy" ? "pengeluaran" : "pemasukan"} biasa. Harga eksekusi tidak otomatis menjadi harga pasar.`}
      </p>

      <details className="investment-optional" open={isCorrection}>
        <summary>Waktu &amp; catatan <span>opsional</span></summary>
        <label className="field">
          <span>{isPending ? "Waktu order" : "Waktu transaksi"}</span>
          <input required type="datetime-local" value={occurredAt} onChange={(e) => props.onOccurredAtChange(e.target.value)} />
        </label>
        <label className="field">
          <span>Catatan (opsional)</span>
          <textarea rows={2} maxLength={1000} value={note} onChange={(e) => props.onNoteChange(e.target.value)} />
        </label>
      </details>
    </>
  );
}
