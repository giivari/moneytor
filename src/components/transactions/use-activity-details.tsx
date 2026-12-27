"use client";

import { useState, type ReactNode } from "react";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { formatMinor, minorToInput } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { TransactionEditor } from "../transaction-editor";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { useInspector, type InspectorEntry } from "../shared/ui/inspector";
import { ActivityInspector } from "./activity-inspector";
import { ACTIVITY_LABELS } from "./activity-meta";

type Emit = (entry: InspectorEntry, trigger?: HTMLElement | null) => void;

/** Panel rincian transaksi beserta form ubah, refund, dan pelunasan yang dibuka darinya. Dipakai halaman Transaksi dan Beranda. */
export function useActivityDetails(onVoided?: (item: FinanceActivity) => void): { openDetails: (item: FinanceActivity, trigger?: HTMLElement | null, emit?: Emit) => void; dialogs: ReactNode } {
  const { refresh, refreshing, reportActivity } = useFinanceFeedback();
  const { open } = useInspector();
  const [editing, setEditing] = useState<FinanceActivity | null>(null);
  const [refundPreset, setRefundPreset] = useState<TransactionPreset | null>(null);
  const [settlingReceivableId, setSettlingReceivableId] = useState<string | null>(null);

  function voided(item: FinanceActivity) {
    onVoided?.(item);
    refresh();
    reportActivity({ id: item.id, title: item.categoryName ?? ACTIVITY_LABELS[item.kind], amount: formatMinor(item.baseAmountMinor, item.currency, item.exponent), result: "dibatalkan", editable: false });
  }

  function openRefund(item: FinanceActivity) {
    setRefundPreset({
      kind: "refund",
      refundOfActivityId: item.id,
      accountId: item.sourceAssetId ?? undefined,
      amount: minorToInput(item.netMinor ?? item.baseAmountMinor, item.exponent),
      note: item.note ? `Refund ${item.note}` : "Refund pengeluaran",
    });
  }

  function openDetails(item: FinanceActivity, trigger?: HTMLElement | null, emit: Emit = open) {
    if (refreshing && emit === open) return;
    emit(
      {
        id: `activity:${item.id}`,
        title: "Rincian transaksi",
        subtitle: ACTIVITY_LABELS[item.kind],
        body: <ActivityInspector key={item.id} item={item} onEdit={setEditing} onRefund={openRefund} onSettle={setSettlingReceivableId} onVoided={voided} />,
      },
      trigger ?? (document.activeElement as HTMLElement | null),
    );
  }

  const dialogs = <>
    {editing && <TransactionEditor key={editing.id} initial={editing} onClose={() => setEditing(null)} />}
    {refundPreset && <TransactionEditor key={`refund:${refundPreset.refundOfActivityId}`} preset={refundPreset} onClose={() => setRefundPreset(null)} />}
    {settlingReceivableId && <SettleReceivableDialog key={`settle:${settlingReceivableId}`} receivableAssetId={settlingReceivableId} onClose={() => setSettlingReceivableId(null)} />}
  </>;
  return { openDetails, dialogs };
}
