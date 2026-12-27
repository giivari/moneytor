"use client";

import { useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { computeCreditBills, formatShortDueIso } from "@/lib/domain/credit";
import { financeRequest } from "@/lib/finance/client";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { ActivityDraft, FinanceAsset } from "@/lib/finance/types";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";

export function PayCreditBillDialog({
  creditAsset,
  regularAssets,
  onClose,
}: {
  creditAsset: FinanceAsset;
  regularAssets: FinanceAsset[];
  onClose: () => void;
}) {
  const dialog = useFinanceDialog(onClose);
  const { refresh, reportActivity } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const replay = useRef<{ payload: string; key: string } | null>(null);
  const eligibleSources = regularAssets.filter(
    (item) => item.isActive && item.currency === creditAsset.currency,
  );
  const bills = computeCreditBills(creditAsset);
  const defaultPayMinor =
    bills.currentBillMinor > 0n ? bills.currentBillMinor : bills.totalUnpaidMinor;
  const [sourceId, setSourceId] = useState(eligibleSources[0]?.id ?? "");
  const [amount, setAmount] = useState(
    defaultPayMinor > 0n ? minorToInput(defaultPayMinor.toString(), creditAsset.exponent) : "",
  );
  const [fee, setFee] = useState("");
  const [note, setNote] = useState(
    `Pelunasan tagihan ${creditAsset.displayName} (${formatShortDueIso(bills.currentDueIso)})`,
  );
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      if (!sourceId) throw new Error("Pilih rekening sumber pembayaran.");
      const draft: ActivityDraft = {
        kind: "transfer",
        amountMinor: inputToMinor(amount, creditAsset.exponent),
        sourceAssetId: sourceId,
        destinationAssetId: creditAsset.id,
        transferFeeMinor: fee.trim() ? inputToMinor(fee, creditAsset.exponent) : undefined,
        occurredAt: new Date().toISOString(),
        note: note.trim() || `Pelunasan tagihan ${creditAsset.displayName}`,
      };
      const payload = JSON.stringify({ draft });
      if (replay.current?.payload !== payload) {
        replay.current = { payload, key: crypto.randomUUID() };
      }
      const { id } = await financeRequest<{ id: string }>("post", { draft, idempotencyKey: replay.current.key });
      refresh();
      reportActivity({ id, title: `Tagihan ${creditAsset.displayName}`, amount: formatMinor(draft.amountMinor, creditAsset.currency, creditAsset.exponent), result: "dibayar" });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pembayaran tagihan gagal disimpan.");
    } finally {
      finish();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="finance-dialog"
      aria-labelledby="pay-credit-bill-title"
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id="pay-credit-bill-title">Bayar tagihan {creditAsset.displayName}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Tutup"
          disabled={pending}
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </div>
      <p className="finance-hint">
        Pelunasan dicatat sebagai transfer dari rekening pembayar ke <strong>{creditAsset.displayName}</strong> agar saldo tagihan berkurang tanpa menghitung pengeluaran dua kali.
      </p>
      {!eligibleSources.length ? (
        <p className="finance-error" role="alert">
          Belum ada rekening/aset aktif dalam mata uang {creditAsset.currency} untuk membayar tagihan ini.
        </p>
      ) : (
        <form onSubmit={submit} aria-busy={pending}>
          <fieldset className="finance-fieldset" disabled={pending}>
            <dl className="investment-preview">
              <div>
                <dt>Jatuh tempo terdekat ({formatShortDueIso(bills.currentDueIso)})</dt>
                <dd className="pnl-negative">
                  {formatMinor(bills.currentBillMinor.toString(), creditAsset.currency, creditAsset.exponent)}
                </dd>
              </div>
              {bills.nextBillMinor > 0n && (
                <div>
                  <dt>Periode berikutnya ({formatShortDueIso(bills.nextDueIso)})</dt>
                  <dd>
                    {formatMinor(bills.nextBillMinor.toString(), creditAsset.currency, creditAsset.exponent)}
                  </dd>
                </div>
              )}
            </dl>
            <label className="field">
              <span>Bayar dari rekening ({creditAsset.currency})</span>
              <select
                required
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
              >
                {eligibleSources.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.displayName} · {formatMinor(item.balanceMinor, item.currency, item.exponent)}
                  </option>
                ))}
              </select>
            </label>
            <div className="field-grid">
              <label className="field">
                <span>Jumlah bayar ({creditAsset.currency})</span>
                <input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0"
                />
              </label>
              <label className="field">
                <span>Biaya admin / bunga tambahan (opsional)</span>
                <input
                  inputMode="decimal"
                  value={fee}
                  onChange={(event) => setFee(event.target.value)}
                  placeholder="0"
                />
              </label>
            </div>
            <label className="field">
              <span>Catatan</span>
              <input
                maxLength={240}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="finance-error">
                {error}
              </p>
            )}
            <div className="finance-actions">
              <button
                type="button"
                className="finance-secondary"
                onClick={() => dialog.current?.close()}
              >
                Batal
              </button>
              <button type="submit" className="button-primary" disabled={pending} aria-busy={pending}>
                <BusyLabel busy={pending} busyText="Memproses pembayaran…">Bayar tagihan</BusyLabel>
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </dialog>
  );
}
