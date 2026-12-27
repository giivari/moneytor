"use client";

import { useRef, useState } from "react";
import { isReceivableAsset } from "@/lib/domain/credit";
import { financeRequest } from "@/lib/finance/client";
import { formatMinor } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { useMutationPending } from "../shared/ui/finance-feedback";
import { useFinanceOptions } from "../shared/ui/finance-form-hooks";
import { useInspector } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { BusyLabel } from "../shared/ui/busy-label";
import { Amount, Chip } from "../shared/ui/ui";
import {
  ACTIVITY_KIND_TONES,
  ACTIVITY_LABELS,
  isFlowKind,
  shortRefCode,
  totalMinor,
} from "./activity-meta";

/**
 * Inspector body for one activity rendered in Figma Make's 3-card layout.
 * Correction opens the editor (a replacement); cancellation posts a void (reversal movements).
 */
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

  const money = (value: string) => formatMinor(value, item.currency, item.exponent);
  const refundableMinor = item.netMinor ?? item.baseAmountMinor;
  const canRefund =
    item.kind === "expense" && item.status === "posted" && BigInt(refundableMinor) > 0n;
  const settleTarget = item.kind === "transfer" && item.status === "posted" && item.destinationAssetId
    ? options?.assets.find((asset) => asset.id === item.destinationAssetId && asset.isActive && isReceivableAsset(asset) && BigInt(asset.balanceMinor) > 0n)
    : undefined;
  const sign = item.kind === "expense" ? "−" : item.kind === "income" ? "+" : "";
  const amountTone = item.kind === "expense" ? "negative" : item.kind === "income" ? "positive" : "";
  const routeText =
    item.sourceName && item.destinationName
      ? `${item.sourceName} → ${item.destinationName}`
      : item.sourceName || item.destinationName || "—";
  const occurredText = new Date(item.occurredAt).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
  const createdText = item.createdAt
    ? new Date(item.createdAt).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      })
    : null;
  const statusText =
    item.status === "posted"
      ? "Aktif"
      : item.status === "voided"
      ? "Dibatalkan"
      : "Diganti oleh koreksi";

  return (
    <div className="inspector-cards" aria-busy={pending}>
      {item.status === "voided" && <p className="ui-notice" data-tone="warning">Transaksi ini sudah dibatalkan.</p>}
      {/* Kartu 1: Ringkasan Hero */}
      <section className="inspector-card inspector-card--hero">
        <div className="inspector-card-top">
          <span className="inspector-ref-badge">{shortRefCode(item.id)}</span>
          <Chip tone={ACTIVITY_KIND_TONES[item.kind]}>{ACTIVITY_LABELS[item.kind]}</Chip>
        </div>
        <div className="inspector-hero-metric">
          <span className="inspector-hero-caption">
            {isFlowKind(item.kind) ? "Total Arus Kas Dipindahkan" : "Total Transaksi"}
          </span>
          <div className="inspector-hero-amount">
            <Amount value={`${sign}${money(totalMinor(item))}`} level="summary" tone={amountTone} />
          </div>
        </div>
        {(item.note?.trim() || item.recurringRuleName?.trim()) && (
          <p className="inspector-hero-title">{item.note?.trim() || item.recurringRuleName?.trim()}</p>
        )}
        <div className="inspector-meta-grid">
          <div>
            <span className="inspector-meta-label">Waktu transaksi</span>
            <strong className="inspector-meta-value">{occurredText}</strong>
          </div>
          <div>
            <span className="inspector-meta-label">Kategori</span>
            <strong className="inspector-meta-value">{item.categoryName || ACTIVITY_LABELS[item.kind]}</strong>
          </div>
        </div>
        <div className="inspector-flow-box">
          <span className="inspector-meta-label">Alur Rekening (Sumber → Tujuan)</span>
          <strong className="inspector-flow-route">{routeText}</strong>
        </div>
      </section>

      {/* Kartu 2: Bedah Komponen Akuntansi */}
      <section className="inspector-card inspector-card--breakdown">
        <h3 className="inspector-card-heading">Bedah Komponen Akuntansi</h3>
        <InspectorFacts
          items={[
            { label: "Status", value: statusText },
            ...(createdText ? [{ label: "Dicatat pada", value: createdText }] : []),
            { label: "Jenis", value: ACTIVITY_LABELS[item.kind] },
            ...(item.adjustmentReason
              ? [
                  {
                    label: "Alasan koreksi",
                    value:
                      item.adjustmentReason === "opening_debt"
                        ? "Saldo awal utang"
                        : "Rekonsiliasi saldo",
                  },
                ]
              : []),
            ...(item.refundOfActivityId
              ? [{ label: "Refund atas", value: item.refundOfActivityId }]
              : []),
            ...(item.recurringRuleName
              ? [{ label: "Asal", value: `Otomatisasi: ${item.recurringRuleName}` }]
              : []),
            ...(item.eventSourceIncomeId || item.automationSourceActivityId
              ? [
                  {
                    label: "Dipicu oleh",
                    value: `${ACTIVITY_LABELS[item.automationSourceKind ?? "income"]} ${
                      item.eventSourceAmountMinor
                        ? formatMinor(
                            item.eventSourceAmountMinor,
                            item.eventSourceCurrency ?? item.currency,
                            item.eventSourceExponent ?? item.exponent
                          )
                        : ""
                    }`,
                  },
                ]
              : []),
            { label: "Nominal pokok", value: <Amount value={money(item.baseAmountMinor)} /> },
            ...item.charges.map((charge) => ({
              label: charge.typeName,
              value: <Amount value={money(charge.amountMinor)} />,
            })),
            {
              label: isFlowKind(item.kind) ? "Pokok + biaya" : "Total arus kas riil",
              value: <Amount value={`${sign}${money(totalMinor(item))}`} tone={amountTone} />,
            },
            ...(item.refundedMinor && BigInt(item.refundedMinor) > 0n
              ? [
                  {
                    label: "Di-refund",
                    value: <Amount value={money(item.refundedMinor)} tone="positive" />,
                  },
                  {
                    label: "Pengeluaran bersih",
                    value: <Amount value={money(refundableMinor)} />,
                  },
                ]
              : []),
          ]}
        />
        {item.kind === "expense" && (
          <div className="inspector-highlight-box">
            <span>Porsi Konsumsi Murni Pribadi</span>
            <strong>{money(refundableMinor)}</strong>
          </div>
        )}
        {item.allocationAdjustmentId && (
          <p className="inspector-note">
            Penyesuaian alokasi: transaksi tambahan dari peninjauan pemasukan.
          </p>
        )}
        {isFlowKind(item.kind) && (
          <p className="inspector-note ui-muted">
            Pokok berpindah antar akun tanpa mengubah kekayaan bersih; hanya biaya admin yang mengurangi saldo.
          </p>
        )}
      </section>

      {/* Kartu 3: Tindakan Koreksi / Refund / Void */}
      {item.status === "posted" && !confirmVoid && (
        <section className="inspector-card inspector-card--actions">
          <div className="mutasi-inspector-actions">
            <button
              type="button"
              className="finance-secondary"
              disabled={pending}
              onClick={() => {
                close();
                onEdit(item);
              }}
            >
              Ubah
            </button>
            {canRefund && (
              <button
                type="button"
                className="finance-secondary"
                disabled={pending}
                onClick={() => {
                  close();
                  onRefund(item);
                }}
              >
                Catat refund
              </button>
            )}
            {settleTarget && (
              <button
                type="button"
                className="finance-secondary"
                disabled={pending}
                aria-label={`Terima pelunasan ${settleTarget.displayName}`}
                onClick={() => {
                  close();
                  onSettle(settleTarget.id);
                }}
              >
                Terima Pelunasan
              </button>
            )}
            <button
              type="button"
              className="finance-danger"
              disabled={pending}
              onClick={() => setConfirmVoid(true)}
            >
              Void / Batalkan
            </button>
          </div>
        </section>
      )}

      {confirmVoid && (
        <section className="inspector-card inspector-card--actions">
          <div className="finance-confirm">
            <p>
              Batalkan transaksi ini? Semua pergerakannya akan dibalik dan catatan asli tetap tersimpan di jejak audit.
            </p>
            <div className="mutasi-inspector-actions">
              <button
                type="button"
                className="finance-danger"
                onClick={remove}
                disabled={pending}
                aria-busy={pending}
              >
                <BusyLabel busy={pending} busyText="Membatalkan…">Ya, batalkan</BusyLabel>
              </button>
              <button
                type="button"
                className="finance-secondary"
                onClick={() => setConfirmVoid(false)}
                disabled={pending}
              >
                Kembali
              </button>
            </div>
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="finance-error">
          {error}
        </p>
      )}
    </div>
  );
}
