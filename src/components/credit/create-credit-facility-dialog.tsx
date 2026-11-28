"use client";

import { useRef, useState } from "react";
import { inputToMinor } from "@/lib/finance/format";
import { financeRequest } from "@/lib/finance/client";
import {
  creditStateForDesiredBills,
  encodeCreditNote,
  formatShortDueIso,
  nextMonthlyDueDayIso,
} from "@/lib/domain/credit";
import { FinanceOptionsStatus, useFinanceOptions } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { ModalDialog } from "../shared/ui/modal-dialog";

export function CreateCreditFacilityDialog({ onClose }: { onClose: () => void }) {
  const { refresh, notify } = useFinanceFeedback();
  const { options, optionsError, retry } = useFinanceOptions();
  const { pending, begin, finish } = useMutationPending();
  const [error, setError] = useState("");
  const createReplay = useRef<{ payload: string; key: string; at: string } | null>(null);

  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("IDR");
  const [creditLimit, setCreditLimit] = useState("");
  const [cutoffDay, setCutoffDay] = useState("20");
  const [dueDay, setDueDay] = useState("1");
  const [currentBillInput, setCurrentBillInput] = useState("");
  const [nextBillInput, setNextBillInput] = useState("");
  const [suffix, setSuffix] = useState("");
  const [note, setNote] = useState("");

  const exponent = options?.currencies.find((item) => item.code === currency)?.exponent ?? 0;
  const parsedDueNum = Number(dueDay) >= 1 && Number(dueDay) <= 31 ? Number(dueDay) : 1;
  const previewCurrentDue = formatShortDueIso(nextMonthlyDueDayIso(parsedDueNum, 0));
  const previewNextDue = formatShortDueIso(nextMonthlyDueDayIso(parsedDueNum, 1));

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      const parsedDue = dueDay.trim() ? Number(dueDay.trim()) : 1;
      const parsedCutoff = cutoffDay.trim() ? Number(cutoffDay.trim()) : 20;
      const limitMinor = creditLimit.trim()
        ? BigInt(inputToMinor(creditLimit.trim(), exponent))
        : 0n;
      const desiredCurrentMinor = currentBillInput.trim()
        ? BigInt(inputToMinor(currentBillInput.trim(), exponent))
        : 0n;
      const desiredNextMinor = nextBillInput.trim()
        ? BigInt(inputToMinor(nextBillInput.trim(), exponent))
        : 0n;

      const encodedNote = encodeCreditNote(
        note,
        true,
        creditStateForDesiredBills({
          balanceMinor: 0n,
          desiredCurrentMinor,
          desiredNextMinor,
          dueDay: parsedDue,
          cutoffDay: parsedCutoff,
          limitMinor,
        })
      );

      const facility = {
        displayName: name,
        currency,
        openingAmountMinor: "0",
        assetTypeId: options?.catalogs.assetTypes[0]?.id,
        normallyLiquid: false,
        normallySpendable: false,
        safeSuffix: suffix || undefined,
        note: encodedNote,
        assetClass: "liability",
      };
      const facilityPayload = JSON.stringify(facility);
      if (createReplay.current?.payload !== facilityPayload) {
        createReplay.current = { payload: facilityPayload, key: crypto.randomUUID(), at: new Date().toISOString() };
      }
      await financeRequest("asset-create", { ...facility, openingEffectiveAt: createReplay.current.at, idempotencyKey: createReplay.current.key });

      refresh();
      notify("Fasilitas Kredit / PayLater berhasil ditambahkan.");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menyimpan fasilitas kredit.");
    } finally {
      finish();
    }
  }

  return (
    <ModalDialog
      title="Tambah Kredit / PayLater"
      eyebrow="FASILITAS KREDIT & PAYLATER"
      titleId="create-credit-title"
      pending={pending}
      onClose={onClose}
    >
      {(close) =>
        !options ? (
          <FinanceOptionsStatus error={optionsError} retry={retry} />
        ) : (
          <form onSubmit={save} aria-busy={pending}>
            <fieldset className="finance-fieldset" disabled={pending}>
              <label className="field">
                <span>Nama fasilitas kredit / PayLater</span>
                <input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mis. BCA Everyday Card, SPayLater, Kredivo"
                />
              </label>
              <div className="field-grid">
                <label className="field">
                  <span>Mata uang</span>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {options.currencies.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Limit kredit ({currency})</span>
                  <input
                    inputMode="decimal"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="0"
                  />
                </label>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>Tanggal cetak / Cutoff (1–31)</span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={cutoffDay}
                    onChange={(e) => setCutoffDay(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Tanggal jatuh tempo (1–31)</span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                  />
                </label>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>Tagihan berjalan ({previewCurrentDue})</span>
                  <input
                    inputMode="decimal"
                    value={currentBillInput}
                    onChange={(e) => setCurrentBillInput(e.target.value)}
                    placeholder="0"
                  />
                </label>
                <label className="field">
                  <span>Tagihan bulan depan ({previewNextDue})</span>
                  <input
                    inputMode="decimal"
                    value={nextBillInput}
                    onChange={(e) => setNextBillInput(e.target.value)}
                    placeholder="0"
                  />
                </label>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>4 digit akhir kartu (opsional)</span>
                  <input
                    maxLength={4}
                    value={suffix}
                    onChange={(e) => setSuffix(e.target.value)}
                    placeholder="8812"
                  />
                </label>
                <label className="field">
                  <span>Catatan (opsional)</span>
                  <input
                    maxLength={240}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Opsional"
                  />
                </label>
              </div>
              {error && (
                <p role="alert" className="finance-error">
                  {error}
                </p>
              )}
              <div className="finance-actions">
                <button
                  type="button"
                  className="finance-secondary"
                  onClick={close}
                >
                  Batal
                </button>
                <button type="submit" className="button-primary" disabled={pending} aria-busy={pending}>
                  {pending ? <LoadingIndicator>Menyimpan…</LoadingIndicator> : "Simpan Kredit / PayLater"}
                </button>
              </div>
            </fieldset>
          </form>
        )
      }
    </ModalDialog>
  );
}
