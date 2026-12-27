"use client";

import { useRef, useState } from "react";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";
import { investmentRequest as request, type Confirmation } from "./investment-shared";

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
          : "Data diarsipkan.")
      );
      onClose();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan gagal."); } finally { finish(); }
  }
  const pendingLabel = action.operation === "pending-order-cancel" || action.operation === "void" ? "Membatalkan..." : action.operation === "delete" ? "Menghapus..." : "Mengarsipkan...";
  const confirmLabel = action.operation === "pending-order-cancel" ? "Batalkan order" : action.operation === "void" ? "Batalkan transaksi" : action.operation === "delete" ? "Hapus permanen" : "Arsipkan";
  return <dialog ref={dialog} className="security-confirm" aria-labelledby="investment-confirm-title" aria-describedby="investment-confirm-copy" onCancel={(e) => { if (pending) e.preventDefault(); }}><h2 id="investment-confirm-title">{action.title}</h2><p id="investment-confirm-copy">{action.description}</p>{error && <p role="alert" className="finance-error">{error}</p>}<div className="security-confirm-actions"><button autoFocus type="button" className="finance-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button><button type="button" className="finance-danger" disabled={pending} aria-busy={pending} onClick={() => void confirm()}><BusyLabel busy={pending} busyText={pendingLabel}>{confirmLabel}</BusyLabel></button></div></dialog>;
}
