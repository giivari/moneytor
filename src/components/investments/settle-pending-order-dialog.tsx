"use client";

import { useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import {
  jakartaTodayDateString,
  nabDateToIso,
  resolveSettleCalculation,
} from "@/lib/investments/trade-form";
import type { InvestmentPendingOrder } from "@/lib/investments/types";
import { useFinanceDialog } from "../finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../finance-feedback";
import { LoadingIndicator } from "../loading-indicator";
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
  const { snapshot } = workspace;
  const { refresh, notify } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const { pending, begin, finish } = useMutationPending();
  const replay = useRef<{ payload: string; key: string } | null>(null);

  const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
  const portfolio = snapshot.portfolios.find((p) => p.id === order.portfolioId);
  const exponent = instrument?.exponent ?? 0;
  const todayJakarta = jakartaTodayDateString();

  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [settledDate, setSettledDate] = useState(todayJakarta);
  const [updateMarketPrice, setUpdateMarketPrice] = useState(true);
  const [error, setError] = useState("");

  let calculation: ReturnType<typeof resolveSettleCalculation> | null = null;
  let calcError = "";
  if (order.grossMinor !== null && (quantity.trim() !== "" || unitPrice.trim() !== "")) {
    try {
      calculation = resolveSettleCalculation({
        grossMinor: order.grossMinor,
        feeMinor: order.feeMinor,
        exponent,
        quantityRaw: quantity,
        unitPriceRaw: unitPrice,
      });
    } catch (cause) {
      calcError = cause instanceof Error ? cause.message : "Periksa jumlah unit dan NAB.";
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      if (order.grossMinor === null) throw new Error("Nominal pokok order tidak tersedia.");
      const resolved = resolveSettleCalculation({
        grossMinor: order.grossMinor,
        feeMinor: order.feeMinor,
        exponent,
        quantityRaw: quantity,
        unitPriceRaw: unitPrice,
      });
      const settledAt = nabDateToIso(settledDate);
      const body = {
        orderId: order.id,
        settledAt,
        ...resolved.payload,
        updateMarketPrice,
      };
      const payload = JSON.stringify(body);
      if (replay.current?.payload !== payload) {
        replay.current = { payload, key: crypto.randomUUID() };
      }
      await request("pending-order-settle", { ...body, idempotencyKey: replay.current.key });
      refresh();
      notify("Order beli berhasil diselesaikan dan masuk ke kepemilikan.");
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
          <span className="eyebrow">FINALISASI ORDER BELI</span>
          <h2 id="settle-pending-title">Selesaikan Order</h2>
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
          </dl>

          <label className="field">
            <span>Jumlah unit (dari bukti transaksi)</span>
            <input
              autoFocus
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder={
                calculation?.derivedField === "quantity"
                  ? `Otomatis: ${formatQuantity(calculation.quantity)}`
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
                calculation?.derivedField === "unitPrice"
                  ? `Otomatis: ${formatInvestmentPrice(calculation.unitPrice, order.currency, exponent)}`
                  : "Kosongkan untuk hitung otomatis dari Nominal ÷ Unit"
              }
            />
          </label>
          <p className="finance-hint">
            Isi salah satu untuk menghitung sisi lainnya otomatis, atau isi keduanya persis sesuai bukti transaksi (nominal pokok tetap terkunci eksak tanpa memotong kas lagi).
          </p>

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

          {calculation && (
            <dl className="investment-preview">
              <div>
                <dt>Unit yang dicatat</dt>
                <dd>{formatQuantity(calculation.quantity)} unit</dd>
              </div>
              <div>
                <dt>NAB / harga eksekusi</dt>
                <dd>{formatInvestmentPrice(calculation.unitPrice, order.currency, exponent)}</dd>
              </div>
              <div>
                <dt>Dampak saldo kas</dt>
                <dd>Rp0 (sudah dipotong saat order)</dd>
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
              disabled={pending || !calculation}
              aria-busy={pending}
            >
              {pending ? (
                <LoadingIndicator>Menyelesaikan order...</LoadingIndicator>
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
