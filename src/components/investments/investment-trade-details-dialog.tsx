"use client";

import { useRef, useState } from "react";
import { PencilSimple, Trash, X } from "@phosphor-icons/react";
import { investmentCashMinor } from "@/lib/record-values";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import type { InvestmentTrade } from "@/lib/investments/types";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { investmentRequest as request, Pnl, type Confirmation, type Workspace } from "./investment-shared";

export function InvestmentConfirmation({ action, onClose }: { action: Confirmation; onClose: () => void }) {
  const dialog = useFinanceDialog(onClose);
  const { pending, begin, finish } = useMutationPending();
  const { refresh, notify } = useFinanceFeedback();
  const [error, setError] = useState("");
  const key = useRef<string | null>(null);
  async function confirm() {
    if (!begin()) return; setError(""); key.current ??= crypto.randomUUID();
    try {
      const payload = action.operation === "pending-order-cancel"
        ? { orderId: action.id, idempotencyKey: key.current }
        : { id: action.id, kind: action.kind, idempotencyKey: key.current };
      await request(action.operation, payload);
      refresh();
      notify(
        action.successMessage ??
        (action.operation === "pending-order-cancel"
          ? "Order dalam proses dibatalkan."
          : action.operation === "void"
          ? "Transaksi investasi dibatalkan."
          : action.operation === "delete"
          ? "Data investasi dihapus permanen."
          : "Data diarsipkan; dapat dipulihkan nanti.")
      );
      onClose();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan gagal."); } finally { finish(); }
  }
  const pendingLabel = action.operation === "pending-order-cancel" || action.operation === "void" ? "Membatalkan..." : action.operation === "delete" ? "Menghapus..." : "Mengarsipkan...";
  const confirmLabel = action.operation === "pending-order-cancel" ? "Batalkan order" : action.operation === "void" ? "Batalkan transaksi" : action.operation === "delete" ? "Hapus permanen" : "Arsipkan";
  return <dialog ref={dialog} className="security-confirm" aria-labelledby="investment-confirm-title" aria-describedby="investment-confirm-copy" onCancel={(e) => { if (pending) e.preventDefault(); }}><h2 id="investment-confirm-title">{action.title}</h2><p id="investment-confirm-copy">{action.description}</p>{error && <p role="alert" className="finance-error">{error}</p>}<div className="security-confirm-actions"><button autoFocus type="button" className="finance-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button><button type="button" className="finance-danger" disabled={pending} aria-busy={pending} onClick={() => void confirm()}>{pending ? <LoadingIndicator>{pendingLabel}</LoadingIndicator> : confirmLabel}</button></div></dialog>;
}
export function InvestmentTradeDetails({ workspace, trade, refreshing, onClose, onCorrect, onVoid }: {
  workspace: Workspace; trade: InvestmentTrade; refreshing: boolean;
  onClose: () => void; onCorrect: () => void; onVoid: () => void;
}) {
  const dialog = useFinanceDialog(onClose);
  const instrument = workspace.snapshot.instruments.find(item => item.id === trade.instrumentId)!;
  const money = (value: string) => formatMinor(value, trade.currency, instrument.exponent);
  return <dialog ref={dialog} className="finance-dialog detail-dialog finance-detail" aria-labelledby="investment-detail-title"
    onClick={event => { if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current?.close();
    } }}>
    <div className="dialog-heading"><div><span className="eyebrow">RINCIAN TRANSAKSI</span><h2 id="investment-detail-title">{trade.kind === "buy" ? "Beli" : "Jual"} · {instrument.displayName}</h2></div>
      <button autoFocus type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label="Tutup rincian"><X size={20} /></button></div>
    <dl className="detail-list">
      <div><dt>Status</dt><dd>{trade.status === "posted" ? "Aktif" : trade.status === "voided" ? "Dibatalkan" : "Dikoreksi"}</dd></div>
      <div><dt>Tanggal</dt><dd>{new Date(trade.occurredAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</dd></div>
      <div><dt>Portofolio</dt><dd>{workspace.snapshot.portfolios.find(item => item.id === trade.portfolioId)?.displayName}</dd></div>
      <div><dt>Aset kas</dt><dd>{workspace.assets.find(asset => asset.id === trade.cashAssetId)?.displayName ?? "Aset kas tersimpan"}</dd></div>
      <div><dt>Unit</dt><dd>{formatQuantity(trade.quantity)}</dd></div>
      <div><dt>Harga / unit</dt><dd>{formatInvestmentPrice(trade.unitPrice, trade.currency, instrument.exponent)}</dd></div>
      <div><dt>Pokok</dt><dd>{money(trade.grossMinor)}</dd></div>
      <div><dt>Biaya</dt><dd>{money(trade.feeMinor)}</dd></div>
      <div className="detail-total"><dt>Kas {trade.kind === "buy" ? "keluar" : "masuk"}</dt><dd>{money(investmentCashMinor(trade))}</dd></div>
      {trade.realizedMinor !== null && <div><dt>Hasil terealisasi</dt><dd><Pnl value={trade.realizedMinor} currency={trade.currency} exponent={instrument.exponent} /></dd></div>}
      {trade.removedMinor !== null && <div><dt>Biaya perolehan dilepas</dt><dd>{money(trade.removedMinor)}</dd></div>}
      {trade.note && <div><dt>Catatan</dt><dd>{trade.note}</dd></div>}
    </dl>
    {trade.replacesId && <p className="finance-hint">Koreksi catatan sebelumnya; riwayat lama tetap tersimpan.</p>}
    {trade.status === "posted" && <div className="investment-row-actions">
      <button type="button" className="row-action" disabled={refreshing} onClick={onCorrect}><PencilSimple size={14} /> Koreksi</button>
      <button type="button" className="row-action" data-tone="danger" disabled={refreshing} onClick={onVoid}><Trash size={14} /> Batalkan</button>
    </div>}
  </dialog>;
}
