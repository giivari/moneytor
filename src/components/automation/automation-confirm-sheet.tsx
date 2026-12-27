"use client";

import { useState, type ReactNode } from "react";
import type { WorkspaceInstance } from "@/lib/automation/composable-facade";
import { formatMinor } from "@/lib/finance/format";
import { BusyLabel } from "../shared/ui/busy-label";
import { FormSheet } from "../shared/ui/form-sheet";
import { PanelQuestion } from "./automation-rule-panel";

/** Ponsel: halaman kecil satu kejadian yang menunggu. Isinya nominal, "Konfirmasi & catat", dan "Lewati". */
export function AutomationConfirmSheet({ item, about, amountField, pending, error, onPost, onSkip, onClose }: {
  item: WorkspaceInstance; about: string; /** Isian nominal; kosong bila nominalnya sudah tetap. */ amountField: ReactNode; pending: boolean; error: string;
  onPost: () => void; onSkip: () => void; onClose: () => void;
}) {
  const [skipping, setSkipping] = useState(false);
  return <FormSheet title={item.title} onClose={() => { if (!pending) onClose(); }}>
    <div className="automation-sheet">
      <p>{about}</p>
      {amountField ?? <strong className="automation-sheet-amount">{item.amount === null ? "—" : formatMinor(item.amount, item.currency, item.exponent)}</strong>}
      {error && <p id={`${item.id}-amount-error`} className="finance-error" role="alert">{error}</p>}
    </div>
    <div className="form-sheet-foot automation-sheet-foot">{skipping
      ? <PanelQuestion label="Lewati aktivitas" text="Dilewati tanpa mencatat transaksi." yes="Ya, lewati" busyText="Menyimpan…" pending={pending} onYes={onSkip} onNo={() => setSkipping(false)} />
      : <>
        <button type="button" className="button-primary" disabled={pending} onClick={onPost}><BusyLabel busy={pending} busyText="Mencatat…">Konfirmasi &amp; catat</BusyLabel></button>
        {item.canSkip && <button type="button" className="finance-secondary" disabled={pending} onClick={() => setSkipping(true)}>Lewati</button>}
      </>}</div>
  </FormSheet>;
}
