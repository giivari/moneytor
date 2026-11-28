"use client";

import { useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import {
  jakartaTodayDateString,
  nabDateToIso,
  resolveSellSettleCalculation,
  resolveSettleCalculation,
} from "@/lib/investments/trade-form";
import type { InvestmentPendingOrder } from "@/lib/investments/types";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { investmentRequest as request, type Workspace } from "./investment-shared";

export interface SettlePendingOrderDialogProps {
  workspace: Workspace;
  order: InvestmentPendingOrder;
  onClose: () => void;
}

export function SettlePendingOrderDialog({
  workspace,
  order,
  onClose,
}: SettlePendingOrderDialogProps) {
  const { snapshot, assets } = workspace;
  const { refresh, notify } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const { pending, begin, finish } = useMutationPending();
  const replay = useRef<{ payload: string; key: string } | null>(null);

  const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
  const portfolio = snapshot.portfolios.find((p) => p.id === order.portfolioId);
  const cashAsset = assets.find((a) => a.id === order.cashAssetId);
  const exponent = instrument?.exponent ?? 0;
  const currencyLabel = order.currency === "IDR" ? "Rp" : order.currency;
  const todayJakarta = jakartaTodayDateString();
  const isSell = order.kind === "sell";

  const [quantity, setQuantity] = useState("");
  const [grossInput, setGrossInput] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [feeInput, setFeeInput] = useState(() => minorToInput(order.feeMinor, exponent));
  const [settledDate, setSettledDate] = useState(todayJakarta);
  const [updateMarketPrice, setUpdateMarketPrice] = useState(true);
  const [error, setError] = useState("");

  let buyCalc: ReturnType<typeof resolveSettleCalculation> | null = null;
  let sellCalc: ReturnType<typeof resolveSellSettleCalculation> | null = null;
  let calcError = "";

  if (!isSell && order.grossMinor !== null && (quantity.trim() !== "" || unitPrice.trim() !== "")) {
    try {
      buyCalc = resolveSettleCalculation({
        grossMinor: order.grossMinor,
        feeMinor: order.feeMinor,
        exponent,
        quantityRaw: quantity,
        unitPriceRaw: unitPrice,
      });
    } catch (cause) {
      calcError = cause instanceof Error ? cause.message : "Periksa jumlah unit dan NAB.";
    }
  } else if (isSell && order.quantity !== null && (grossInput.trim() !== "" || unitPrice.trim() !== "")) {
    try {
      const grossMinor = grossInput.trim() !== "" ? inputToMinor(grossInput, exponent) : undefined;
      const feeMinor = inputToMinor(feeInput || "0", exponent);
      sellCalc = resolveSellSettleCalculation({
        quantity: order.quantity,
        feeMinor,
        exponent,
        grossMinor,
        unitPriceRaw: unitPrice,
      });
    } catch (cause) {
      calcError = cause instanceof Error ? cause.message : "Periksa nominal cair, NAB, dan biaya.";
    }
  }

  const canSubmit = isSell ? Boolean(sellCalc) : Boolean(buyCalc);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      const settledAt = nabDateToIso(settledDate);
      let body: Record<string, unknown>;
      if (isSell) {
        if (order.quantity === null) throw new Error("Jumlah unit order jual tidak tersedia.");
        const grossMinor = grossInput.trim() !== "" ? inputToMinor(grossInput, exponent) : undefined;
        const resolved = resolveSellSettleCalculation({
          quantity: order.quantity,
          feeMinor: inputToMinor(feeInput || "0", exponent),
          exponent,
          grossMinor,
          unitPriceRaw: unitPrice,
        });
        body = { orderId: order.id, settledAt, ...resolved.payload, updateMarketPrice };
      } else {
        if (order.grossMinor === null) throw new Error("Nominal pokok order tidak tersedia.");
        const resolved = resolveSettleCalculation({
          grossMinor: order.grossMinor,
          feeMinor: order.feeMinor,
          exponent,
          quantityRaw: quantity,
          unitPriceRaw: unitPrice,
        });
        body = { orderId: order.id, settledAt, ...resolved.payload, updateMarketPrice };
      }
      const payload = JSON.stringify(body);
      if (replay.current?.payload !== payload) {
        replay.current = { payload, key: crypto.randomUUID() };
      }
      await request("pending-order-settle", { ...body, idempotencyKey: replay.current.key });
      refresh();
      notify(
        isSell
          ? "Order jual berhasil diselesaikan dan dana cair masuk ke rekening tujuan."
          : "Order beli berhasil diselesaikan dan masuk ke kepemilikan."
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order belum dapat diselesaikan.");
    } finally {
      finish();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="finance-dialog investment-dialog"
      aria-labelledby="settle-pending-title"
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
    >
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">
            {isSell ? "FINALISASI ORDER JUAL (REDEMPTION)" : "FINALISASI ORDER BELI"}
          </span>
          <h2 id="settle-pending-title">{isSell ? "Selesaikan Pencairan Jual" : "Selesaikan Order"}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={pending}
          aria-label="Tutup"
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </div>

      <form onSubmit={submit} aria-busy={pending}>
        <fieldset className="finance-fieldset" disabled={pending}>
          <dl className="investment-preview">
            <div>
              <dt>Instrumen</dt>
              <dd>{instrument?.displayName ?? "—"}</dd>
            </div>
            <div>
              <dt>Portofolio</dt>
              <dd>{portfolio?.displayName ?? "—"}</dd>
            </div>
            <div>
              <dt>Waktu order</dt>
              <dd>{formatDateTimeWib(order.orderedAt)}</dd>
            </div>
            {isSell ? (
              <>
                <div>
                  <dt>Rekening tujuan</dt>
                  <dd>{cashAsset?.displayName ?? "Aset kas tujuan"}</dd>
                </div>
                <div>
                  <dt>Unit terkunci</dt>
                  <dd>{order.quantity !== null ? `${formatQuantity(order.quantity)} unit` : "—"}</dd>
                </div>
              </>
            ) : (
              <>
                {BigInt(order.feeMinor) > 0n && (
                  <div>
                    <dt>Biaya transaksi</dt>
                    <dd>{formatMinor(order.feeMinor, order.currency, exponent)}</dd>
                  </div>
                )}
                <div>
                  <dt>Nominal pokok terkunci</dt>
                  <dd>
                    {order.grossMinor !== null
                      ? formatMinor(order.grossMinor, order.currency, exponent)
                      : "—"}
                  </dd>
                </div>
              </>
            )}
          </dl>

          {isSell ? (
            <>
              <label className="field">
                <span>Nominal cair final ({currencyLabel})</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  value={grossInput}
                  onChange={(e) => setGrossInput(e.target.value)}
                  placeholder={
                    sellCalc?.derivedField === "grossMinor"
                      ? `Otomatis: ${formatMinor(sellCalc.grossMinor, order.currency, exponent)}`
                      : "0"
                  }
                />
              </label>

              <label className="field">
                <span>NAB / Harga eksekusi final per unit ({order.currency}, opsional)</span>
                <input
                  inputMode="decimal"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder={
                    sellCalc?.derivedField === "unitPrice"
                      ? `Otomatis: ${formatInvestmentPrice(sellCalc.unitPrice, order.currency, exponent)}`
                      : "Kosongkan untuk hitung otomatis dari Nominal ÷ Unit"
                  }
                />
              </label>

              <label className="field">
                <span>Biaya pencairan ({order.currency})</span>
                <input
                  inputMode="decimal"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  placeholder="0"
                />
              </label>

              <p className="finance-hint">
                Isi nominal cair final dan/atau NAB final. Saldo kas rekening tujuan baru bertambah sebesar Nominal cair dikurangi biaya saat tombol Selesaikan ditekan.
              </p>
            </>
          ) : (
            <>
              <label className="field">
                <span>Jumlah unit (dari bukti transaksi)</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder={
                    buyCalc?.derivedField === "quantity"
                      ? `Otomatis: ${formatQuantity(buyCalc.quantity)}`
                      : "mis. 663,3499"
                  }
                />
              </label>

              <label className="field">
                <span>NAB / Harga eksekusi per unit ({order.currency}, opsional)</span>
                <input
                  inputMode="decimal"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder={
                    buyCalc?.derivedField === "unitPrice"
                      ? `Otomatis: ${formatInvestmentPrice(buyCalc.unitPrice, order.currency, exponent)}`
                      : "Kosongkan untuk hitung otomatis dari Nominal ÷ Unit"
                  }
                />
              </label>
              <p className="finance-hint">
                Isi salah satu untuk menghitung sisi lainnya otomatis, atau isi keduanya persis sesuai bukti transaksi (nominal pokok tetap terkunci eksak tanpa memotong kas lagi).
              </p>
            </>
          )}

          <label className="field">
            <span>Tanggal NAB</span>
            <input
              type="date"
              required
              max={todayJakarta}
              value={settledDate}
              onChange={(e) => setSettledDate(e.target.value)}
            />
          </label>

          <label className="inv-settle-checkbox">
            <input
              type="checkbox"
              checked={updateMarketPrice}
              onChange={(e) => setUpdateMarketPrice(e.target.checked)}
            />
            <span>Perbarui harga pasar jika tanggal NAB ini lebih baru</span>
          </label>

          {calcError && <p className="finance-error" role="status">{calcError}</p>}

          {!isSell && buyCalc && (
            <dl className="investment-preview">
              <div>
                <dt>Unit yang dicatat</dt>
                <dd>{formatQuantity(buyCalc.quantity)} unit</dd>
              </div>
              <div>
                <dt>NAB / harga eksekusi</dt>
                <dd>{formatInvestmentPrice(buyCalc.unitPrice, order.currency, exponent)}</dd>
              </div>
              <div>
                <dt>Dampak saldo kas</dt>
                <dd>Rp0 (sudah dipotong saat order)</dd>
              </div>
            </dl>
          )}

          {isSell && sellCalc && (
            <dl className="investment-preview">
              <div>
                <dt>NAB / harga eksekusi</dt>
                <dd>{formatInvestmentPrice(sellCalc.unitPrice, order.currency, exponent)}</dd>
              </div>
              <div>
                <dt>Nominal pencairan</dt>
                <dd>{formatMinor(sellCalc.grossMinor, order.currency, exponent)}</dd>
              </div>
              {BigInt(sellCalc.feeMinor) > 0n && (
                <div>
                  <dt>Biaya pencairan</dt>
                  <dd>{formatMinor(sellCalc.feeMinor, order.currency, exponent)}</dd>
                </div>
              )}
              <div>
                <dt>Kas masuk ke {cashAsset?.displayName ?? "rekening tujuan"}</dt>
                <dd>{formatMinor(sellCalc.netCashMinor, order.currency, exponent)}</dd>
              </div>
            </dl>
          )}

          {error && <p className="finance-error" role="alert">{error}</p>}

          <div className="finance-actions">
            <button
              type="button"
              className="finance-secondary"
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              Batal
            </button>
            <button
              type="submit"
              className="button-primary"
              disabled={pending || !canSubmit}
              aria-busy={pending}
            >
              {pending ? (
                <LoadingIndicator>Menyelesaikan order...</LoadingIndicator>
              ) : isSell ? (
                "Selesaikan & terima kas"
              ) : (
                "Selesaikan order"
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
