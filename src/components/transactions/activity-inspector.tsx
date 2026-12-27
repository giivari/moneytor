"use client";

import { useRef, useState } from "react";
import { isReceivableAsset } from "@/lib/domain/credit";
import { financeRequest } from "@/lib/finance/client";
import { dayKey, dayText, nearDay, timeText } from "@/lib/finance/day-label";
import { activityNote } from "@/lib/finance/activity-title";
import { formatMinor } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { BusyLabel } from "../shared/ui/busy-label";
import { DetailPanel } from "../shared/ui/detail-panel";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { useFinanceOptions } from "../shared/ui/finance-form-hooks";
import { useInspector } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { NON_ROUTINE_HINT, NON_ROUTINE_LABEL, SwitchRow } from "../shared/ui/switch-row";
import { Amount } from "../shared/ui/ui";
import { ACTIVITY_LABELS, activityAmount, activityRoute, isFlowKind, shortRefCode } from "./activity-meta";

const TONES: Record<string, "" | "positive" | "negative"> = { "pnl-positive": "positive", "pnl-negative": "negative" };

/** Rincian yang jarang dibaca: status, asal, dan susunan nominalnya. */
function AccountingDetails({ item }: { item: FinanceActivity }) {
  const money = (value: string) => formatMinor(value, item.currency, item.exponent);
  const bareMinor = item.netMinor ?? item.baseAmountMinor;
  const amount = activityAmount(item);
  const createdText = item.createdAt && new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
  const refunded = item.refundedMinor && BigInt(item.refundedMinor) > 0n;
  return (
    <>
      <InspectorFacts
        items={[
          { label: "Nomor", value: shortRefCode(item.id) },
          { label: "Status", value: item.status === "posted" ? "Aktif" : item.status === "voided" ? "Dibatalkan" : "Diganti oleh koreksi" },
          ...(createdText ? [{ label: "Dicatat pada", value: createdText }] : []),
          ...(item.adjustmentReason ? [{ label: "Alasan penyesuaian", value: item.adjustmentReason === "opening_debt" ? "Saldo awal utang" : "Rekonsiliasi saldo" }] : []),
          ...(item.refundOfActivityId ? [{ label: "Refund atas", value: item.refundOfActivityId }] : []),
          ...(item.recurringRuleName ? [{ label: "Asal", value: `Otomatisasi: ${item.recurringRuleName}` }] : []),
          ...(item.eventSourceIncomeId || item.automationSourceActivityId
            ? [{
                label: "Dipicu oleh",
                value: `${ACTIVITY_LABELS[item.automationSourceKind ?? "income"]} ${item.eventSourceAmountMinor
                  ? formatMinor(item.eventSourceAmountMinor, item.eventSourceCurrency ?? item.currency, item.eventSourceExponent ?? item.exponent) : ""}`,
              }]
            : []),
          { label: "Nominal pokok", value: <Amount value={money(item.baseAmountMinor)} /> },
          ...item.charges.map((charge) => ({ label: charge.typeName, value: <Amount value={money(charge.amountMinor)} /> })),
          { label: isFlowKind(item.kind) ? "Pokok + biaya" : "Total", value: <Amount value={amount.text} tone={TONES[amount.tone]} /> },
          ...(refunded ? [{ label: "Sudah di-refund", value: <Amount value={money(item.refundedMinor!)} tone="positive" /> }] : []),
          ...(item.kind === "expense" ? [{ label: "Pengeluaran bersih", value: <Amount value={money(bareMinor)} /> }] : []),
        ]}
      />
      {item.allocationAdjustmentId && <p className="inspector-note">Penyesuaian alokasi: transaksi tambahan dari peninjauan pemasukan.</p>}
      {isFlowKind(item.kind) && <p className="inspector-note">Pokok berpindah antar akun tanpa mengubah kekayaan bersih; hanya biayanya yang mengurangi saldo.</p>}
    </>
  );
}

/** Isi panel rincian satu transaksi. "Ubah" membuka form (penggantian); "Batalkan transaksi" mencatat pembalikan. */
export function ActivityInspector({
  item,
  onEdit,
  onRefund,
  onSettle,
  onVoided,
}: {
  item: FinanceActivity;
  onEdit: (item: FinanceActivity) => void;
  onRefund: (item: FinanceActivity) => void;
  onSettle: (receivableAssetId: string) => void;
  /** Setelah dibatalkan: halaman memuat ulang datanya dan menunjukkan hasilnya. */
  onVoided: (item: FinanceActivity) => void;
}) {
  const { options } = useFinanceOptions();
  const { close } = useInspector();
  const { pending, begin, finish } = useMutationPending();
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [error, setError] = useState("");
  const replay = useRef<string | null>(null);
  const { refresh } = useFinanceFeedback();
  // Yang baru dipilih tampil langsung; bila gagal disimpan, kembali ke yang tercatat.
  const [marked, setMarked] = useState(item.nonRoutine === true);

  async function mark(nonRoutine: boolean) {
    if (!begin()) return;
    setError("");
    setMarked(nonRoutine);
    try {
      await financeRequest("activity-routine", { id: item.id, nonRoutine });
      refresh();
    } catch (cause) {
      setMarked(!nonRoutine);
      setError(cause instanceof Error ? cause.message : "Tanda belum tersimpan.");
    } finally {
      finish();
    }
  }

  async function remove() {
    if (!begin()) return;
    setError("");
    try {
      replay.current ??= crypto.randomUUID();
      await financeRequest("void", { id: item.id, idempotencyKey: replay.current });
      close();
      onVoided(item);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pembatalan gagal.");
    } finally {
      finish();
    }
  }

  const posted = item.status === "posted";
  const canMark = posted && (item.kind === "expense" || item.kind === "income");
  const canRefund = item.kind === "expense" && posted && BigInt(item.netMinor ?? item.baseAmountMinor) > 0n;
  const settleTarget = item.kind === "transfer" && posted && item.destinationAssetId
    ? options?.assets.find((asset) => asset.id === item.destinationAssetId && asset.isActive && isReceivableAsset(asset) && BigInt(asset.balanceMinor) > 0n)
    : undefined;
  const amount = activityAmount(item);
  const note = activityNote(item.note) || item.recurringRuleName?.trim();
  const today = dayKey(new Date()), day = dayKey(item.occurredAt);
  const leave = (next: () => void) => () => { close(); next(); };

  return (
    <DetailPanel
      amount={amount.text}
      tone={amount.tone}
      notice={!posted && <p className="ui-notice" data-tone="warning">{item.status === "voided" ? "Transaksi ini sudah dibatalkan." : "Ini versi lama; transaksinya sudah diubah."}</p>}
      facts={[
        { label: "Akun", value: activityRoute(item) },
        ...(item.categoryName ? [{ label: "Kategori", value: item.categoryName }] : []),
        { label: "Waktu", value: `${[nearDay(day, today), dayText(day, today, true)].filter(Boolean).join(", ")} · ${timeText(item.occurredAt)}` },
        ...(note ? [{ label: "Catatan", value: note }] : []),
        ...(item.nonRoutine && !canMark ? [{ label: NON_ROUTINE_LABEL, value: item.kind === "refund" ? "Ya, mengikuti pengeluarannya" : "Ya" }] : []),
      ]}
      option={canMark && <SwitchRow label={NON_ROUTINE_LABEL} hint={NON_ROUTINE_HINT} checked={marked} disabled={pending} onChange={mark} />}
      primary={posted ? { label: "Ubah", onClick: leave(() => onEdit(item)) } : undefined}
      secondary={[
        ...(canRefund ? [{ label: "Catat refund", onClick: leave(() => onRefund(item)) }] : []),
        ...(settleTarget ? [{ label: "Terima pelunasan", name: `Terima pelunasan ${settleTarget.displayName}`, onClick: leave(() => onSettle(settleTarget.id)) }] : []),
      ]}
      quiet={posted ? [{ label: "Batalkan transaksi", onClick: () => setConfirmVoid(true) }] : []}
      fold={{ label: "Rincian akuntansi", content: <AccountingDetails item={item} /> }}
      disabled={pending}
      error={error}
      confirm={confirmVoid ? (
        <div className="finance-confirm" role="alertdialog" aria-label="Batalkan transaksi">
          <p>Batalkan transaksi ini? Semua pergerakannya akan dibalik dan catatan asli tetap tersimpan di jejak audit.</p>
          <div className="detail-actions">
            <button type="button" className="finance-danger" onClick={remove} disabled={pending} aria-busy={pending}>
              <BusyLabel busy={pending} busyText="Membatalkan…">Ya, batalkan</BusyLabel>
            </button>
            <button type="button" className="finance-secondary" autoFocus onClick={() => setConfirmVoid(false)} disabled={pending}>Kembali</button>
          </div>
        </div>
      ) : undefined}
    />
  );
}
