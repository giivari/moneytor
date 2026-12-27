"use client";

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { RequestError, requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { SyncAdminFeeConfirmation, SyncBankAdminFeeItem, SyncWorkspaceData } from "@/lib/sync/types";
import { AmountInput } from "../entry-fields";
import { AppLink as Link } from "../shared/layout/app-link";
import { useFinanceFeedback, type useMutationPending } from "../shared/ui/finance-feedback";
import { ModalDialog } from "../shared/ui/modal-dialog";
import { BusyLabel } from "../shared/ui/busy-label";
import { Card, Chip } from "../shared/ui/ui";
import { AccountName, MoneyBox } from "./balance-row";
import { draftDay } from "./sync-draft-row";

function todayJakartaInput(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const calendar = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("id-ID", { ...options, timeZone: "UTC" });
const fullDate = (day: string) => calendar(day, { day: "numeric", month: "long", year: "numeric" });

type PendingConfirmation = { item: SyncBankAdminFeeItem; amountMinor: string; details: SyncAdminFeeConfirmation };

/** Penjelasan server sebelum biaya admin dicatat lagi. Hanya menyebut tanggal jadwal yang benar-benar ada. */
function AdminFeeConfirmation({ request, pending, error, onConfirm, onClose }: {
  request: PendingConfirmation; pending: boolean; error: string; onConfirm: () => void; onClose: () => void;
}) {
  const { item, amountMinor, details } = request;
  const { recorded, schedule } = details;
  const money = (value: string) => formatMinor(value, item.currency, item.exponent);
  const month = calendar(`${details.month}-01`, { month: "long", year: "numeric" });
  return (
    <ModalDialog title={recorded ? "Catat biaya admin lagi?" : "Catat di luar jadwal?"} pending={pending} onClose={onClose}>
      {(close) => (
        <div className="sync-admin-confirm">
          {recorded && (
            <p>
              Biaya admin {item.assetName} bulan {month} sudah dicatat{recorded.count > 1 ? ` ${recorded.count} kali, terakhir` : ""}{" "}
              {fullDate(recorded.on)} sebesar {money(recorded.amountMinor)}. Mencatat lagi akan mengurangi saldo sekali lagi.
            </p>
          )}
          {schedule && (
            <p>
              {item.assetName} punya jadwal otomatis biaya admin yang aktif
              {schedule.nextOn ? `, berikutnya ${fullDate(schedule.nextOn)}` : ""}. Jadwal itu tetap berjalan walau Anda mencatat sekarang.
            </p>
          )}
          <p>Yang akan dicatat: <strong>{money(amountMinor)}</strong> untuk {month}.</p>
          {error && <p className="finance-error" role="alert">{error}</p>}
          <div className="security-confirm-actions">
            <button type="button" className="finance-secondary" disabled={pending} onClick={close}>Batal</button>
            <button type="button" className="button-primary" disabled={pending} onClick={onConfirm}>
              <BusyLabel busy={pending} busyText="Mencatat…">Tetap catat</BusyLabel>
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}

/** Potongan admin bulanan, satu baris per rekening; yang belum dicatat bulan ini di atas. */
export function AdminFeeSection({ items, assets, mutation, titled = true, onSyncUpdate }: {
  items: readonly SyncBankAdminFeeItem[];
  assets: readonly FinanceAsset[];
  mutation: ReturnType<typeof useMutationPending>;
  /** Halaman ponselnya sudah punya judul sendiri. */
  titled?: boolean;
  onSyncUpdate?: Dispatch<SetStateAction<SyncWorkspaceData>>;
}) {
  const { highlight, refresh, refreshing } = useFinanceFeedback();
  const { pending } = mutation;
  const [adminDates, setAdminDates] = useState<Record<string, string>>({});
  const [adminAmounts, setAdminAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [adminError, setAdminError] = useState("");
  const [errorId, setErrorId] = useState("");
  const [confirming, setConfirming] = useState<PendingConfirmation | null>(null);
  const closeConfirmation = useCallback(() => { setConfirming(null); setAdminError(""); }, []);
  const replays = useRef<Record<string, { sig: string; key: string }>>({});
  const [defaultAdminDate] = useState(todayJakartaInput);
  // Biaya untuk bulan lain tidak mengubah status "bulan ini", jadi hasilnya disebut sendiri di barisnya.
  const [recordedMonths, setRecordedMonths] = useState<Record<string, string>>({});

  async function handleRecordBankAdmin(item: SyncBankAdminFeeItem, confirmation?: string) {
    if (refreshing || !mutation.begin()) return;
    setAdminError("");
    setBusyId(item.assetId);
    setErrorId(item.assetId);
    try {
      const occurredOn = adminDates[item.assetId] ?? defaultAdminDate;
      const amountText = adminAmounts[item.assetId] ?? minorToInput(item.adminFeeMinor, item.exponent);
      const amountMinor = inputToMinor(amountText, item.exponent);
      const sig = `${item.assetId}:${amountMinor}:${occurredOn}`;
      const idempotencyKey =
        replays.current[item.assetId]?.sig === sig
          ? replays.current[item.assetId].key
          : (replays.current[item.assetId] = { sig, key: crypto.randomUUID() }).key;

      await requestJson<{ activityId: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record-bank-admin",
          assetId: item.assetId,
          amountMinor,
          occurredOn,
          idempotencyKey,
          confirmation,
        }),
        cache: "no-store",
      });
      delete replays.current[item.assetId];
      setConfirming(null);
      if (onSyncUpdate) {
        const fresh = await requestJson<SyncWorkspaceData>("/api/sync", { cache: "no-store" });
        onSyncUpdate(fresh);
      }
      const month = occurredOn.slice(0, 7);
      setRecordedMonths((previous) => ({ ...previous, [item.assetId]: month === defaultAdminDate.slice(0, 7) ? "" : calendar(`${month}-01`, { month: "long", year: "numeric" }) }));
      refresh();
      highlight([`admin-fee-${item.assetId}`, `balance-${item.assetId}`], `Biaya admin ${item.assetName} tercatat.`);
    } catch (cause) {
      const details = cause instanceof RequestError && cause.status === 409 ? (cause.body as { confirmation?: SyncAdminFeeConfirmation }).confirmation : undefined;
      if (details) {
        // Keadaan bisa berubah selama dialog terbuka; rincian baru harus dibaca sebelum dikonfirmasi lagi.
        setConfirming({ item, amountMinor: inputToMinor(adminAmounts[item.assetId] ?? minorToInput(item.adminFeeMinor, item.exponent), item.exponent), details });
        if (confirmation) setAdminError("Catatannya baru saja berubah. Baca lagi rinciannya sebelum mencatat.");
        return;
      }
      setAdminError(cause instanceof Error ? cause.message : "Gagal mencatat biaya admin bulanan.");
    } finally {
      mutation.finish();
      setBusyId("");
    }
  }

  const ordered = [...items].sort((a, b) => Number(a.recordedThisMonth) - Number(b.recordedThisMonth));
  const content = (
    <>
      {!ordered.length ? (
        <p className="balance-empty">Belum ada rekening dengan biaya admin bulanan. <Link href="/assets" className="text-link">Atur di Aset</Link></p>
      ) : (
        <ul className="balance-admin-list">
          {ordered.map((item) => {
            const isBusy = pending && busyId === item.assetId;
            const dateVal = adminDates[item.assetId] ?? defaultAdminDate;
            // Bulan lain tetap bisa dicatat; server memeriksa bulan dari tanggal yang dipilih.
            const alreadyRecorded = item.recordedOn !== null && dateVal.slice(0, 7) === item.recordedOn.slice(0, 7);
            return (
              <li id={`admin-fee-${item.assetId}`} className="balance-item" key={item.assetId}>
                <div className="balance-admin-row">
                  <AccountName name={item.assetName} asset={assets.find((asset) => asset.id === item.assetId)} />
                  <span className="balance-status">
                    <Chip tone={item.recordedThisMonth ? "positive" : "warning"}>
                      {item.recordedThisMonth ? `Tercatat${item.recordedOccurredAt ? ` ${draftDay(item.recordedOccurredAt)}` : ""}` : "Belum dicatat"}
                    </Chip>
                    {recordedMonths[item.assetId] && <span className="balance-schedule">{recordedMonths[item.assetId]} tercatat</span>}
                    {item.schedule && <span className="balance-schedule">Jadwal otomatis aktif{item.schedule.nextOn ? `, berikutnya ${fullDate(item.schedule.nextOn)}` : ""}</span>}
                  </span>
                  <span className="balance-line">
                    <input type="date" className="balance-date" aria-label={`Tanggal potong admin ${item.assetName}`} value={dateVal} disabled={isBusy}
                      onChange={(event) => setAdminDates((previous) => ({ ...previous, [item.assetId]: event.target.value }))} />
                    <MoneyBox currency={item.currency}>
                      <AmountInput aria-label={`Nominal biaya admin ${item.assetName}`} exponent={item.exponent} value={adminAmounts[item.assetId] ?? minorToInput(item.adminFeeMinor, item.exponent)} disabled={isBusy}
                        onChange={(value) => setAdminAmounts((previous) => ({ ...previous, [item.assetId]: value }))} />
                    </MoneyBox>
                    <button type="button" className={alreadyRecorded ? "text-link balance-again" : "finance-secondary"} aria-label={`${alreadyRecorded ? "Catat lagi" : "Catat"} biaya admin ${item.assetName}`}
                      disabled={pending || refreshing} onClick={() => void handleRecordBankAdmin(item)}>
                      <BusyLabel busy={isBusy} busyText="Mencatat…">{alreadyRecorded ? "Catat lagi" : "Catat"}</BusyLabel>
                    </button>
                  </span>
                </div>
                {adminError && !confirming && errorId === item.assetId && <p className="finance-error balance-error" role="alert">{adminError}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {confirming && (
        <AdminFeeConfirmation
          request={confirming}
          pending={pending}
          error={adminError}
          onConfirm={() => void handleRecordBankAdmin(confirming.item, confirming.details.token)}
          onClose={closeConfirmation}
        />
      )}
    </>
  );
  return titled ? <Card title="Biaya admin bulanan">{content}</Card> : <div className="ui-card">{content}</div>;
}
