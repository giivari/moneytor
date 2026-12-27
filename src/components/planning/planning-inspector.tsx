"use client";

import { formatMinor } from "@/lib/finance/format";
import type { PlanKind } from "@/lib/domain/planning";
import { periodEndToLastDay } from "@/lib/planning/period";
import type { PlanningItem } from "@/lib/planning/repository";
import type { InspectorEntry } from "../shared/ui/inspector";
import { DetailPanel } from "../shared/ui/detail-panel";
import { Amount } from "../shared/ui/ui";
import { PayBillButton } from "../pay-bill-button";
import { AppLink } from "../shared/layout/app-link";
import { dueState, fmtDay, kinds, purposeNames, safeDailyAllowance, type CardBill } from "./planning-shared";

export interface PlanInspectorActions {
  today: string;
  busy: string | null;
  close: () => void;
  reactivate: (item: PlanningItem) => Promise<void>;
  setForm: (form: { kind: PlanKind; item?: PlanningItem }) => void;
  setConfirm: (confirm: { item: PlanningItem; action: "archive" | "settle" | "cancel" | "delete" }) => void;
}

export function openPlanInspectorEntry(
  item: PlanningItem,
  actions: PlanInspectorActions,
  trigger: HTMLElement | null,
  emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void,
) {
  const { today, busy, close, reactivate, setForm, setConfirm } = actions;
    const money = (v: string) => formatMinor(v, item.currency, item.exponent);
    const amount =
      item.kind === "budget"
        ? item.limitMinor
        : item.kind === "goal"
        ? item.targetMinor
        : item.amountMinor;
    const archived = item.kind !== "obligation" && !item.isActive;
    const dailySafe = safeDailyAllowance(item, today);
    const kindMeta = kinds.find((k) => k.kind === item.kind)!;

    const ask = (action: "archive" | "settle" | "cancel" | "delete") => () => { close(); setConfirm({ item, action }); };
    const edit = { label: "Ubah", onClick: () => { close(); setForm({ kind: item.kind, item }); } };

    emit(
      {
        id: `plan:${item.kind}:${item.id}`,
        title: "Rincian Rencana",
        subtitle: `${kindMeta.name} · ${item.labelName}`,
        body: (
          <DetailPanel
            caption={item.kind === "budget" ? "Plafon anggaran bulanan" : item.kind === "goal" ? "Target tabungan" : item.kind === "reserve" ? "Dana cadangan terkunci" : "Nominal kewajiban"}
            amount={money(amount)}
            facts={[
              { label: "Nama", value: item.title },
              { label: "Jenis", value: item.labelName },
              { label: "Status", value: archived ? "Diarsipkan / dilepaskan" : item.kind !== "obligation" ? "Aktif" : item.status === "open" ? "Terbuka" : item.status === "settled" ? "Selesai" : "Dibatalkan" },
              ...(dailySafe ? [{ label: "Batas aman per hari", value: dailySafe }] : []),
                  ...(item.kind === "budget"
                    ? [
                        {
                          label: "Periode anggaran",
                          value: `${fmtDay(item.periodStart)} – ${fmtDay(periodEndToLastDay(item.periodEnd))}`,
                        },
                        {
                          label: "Cakupan kategori",
                          value: item.categoryName || "Semua pengeluaran",
                        },
                        { label: "Realisasi terpakai", value: <Amount value={money(item.spentMinor)} /> },
                        {
                          label: "Sisa plafon anggaran",
                          value: (
                            <Amount
                              value={money(
                                (BigInt(item.limitMinor) - BigInt(item.spentMinor)).toString()
                              )}
                              tone={
                                BigInt(item.spentMinor) > BigInt(item.limitMinor)
                                  ? "negative"
                                  : "positive"
                              }
                            />
                          ),
                        },
                      ]
                    : []),
                  ...(item.kind === "goal"
                    ? [
                        {
                          label: "Terkumpul dari cadangan",
                          value: <Amount value={money(item.progressMinor)} tone="positive" />,
                        },
                        {
                          label: "Target tanggal",
                          value: item.targetOn ? fmtDay(item.targetOn) : "Fleksibel",
                        },
                      ]
                    : []),
                  ...(item.kind === "reserve"
                    ? [
                        { label: "Tujuan cadangan", value: purposeNames[item.purpose] },
                        {
                          label: "Rekening sumber",
                          value: item.sourceAssetName || `Pool dana ${item.currency}`,
                        },
                        ...(item.goalName ? [{ label: "Target terkait", value: item.goalName }] : []),
                        ...(item.obligationName
                          ? [{ label: "Kewajiban terkait", value: item.obligationName }]
                          : []),
                      ]
                    : []),
                  ...(item.kind === "obligation"
                    ? [
                        { label: "Tanggal jatuh tempo", value: fmtDay(item.dueOn) },
                        { label: "Sudah dicadangkan", value: <Amount value={money(item.coveredMinor)} /> },
                        {
                          label: "Belum tercakup cadangan",
                          value: (
                            <Amount
                              value={money(item.uncoveredMinor)}
                              tone={BigInt(item.uncoveredMinor) > 0n ? "negative" : ""}
                            />
                          ),
                        },
                      ]
                    : []),
                  ...(item.note ? [{ label: "Catatan", value: item.note }] : []),
            ]}
            {...(archived || (item.kind === "obligation" && item.status !== "open")
              ? { primary: { label: archived ? "Pulihkan" : "Buka kembali", disabled: busy !== null, onClick: () => { close(); void reactivate(item); } } }
              : item.kind === "obligation"
                ? { primary: { label: "Tandai selesai", onClick: ask("settle") }, secondary: [edit, { label: "Batalkan", onClick: ask("cancel") }] }
                : { primary: edit, secondary: [{ label: item.kind === "reserve" ? "Lepaskan cadangan" : "Arsipkan", onClick: ask("archive") }] })}
            quiet={[{ label: "Hapus permanen", onClick: ask("delete") }]}
          />
        ),
      },
      trigger
    );
  }

/** Rincian tagihan kartu kredit di Rencana: bisa dibayar dari sini, diubahnya tetap di Kredit. */
export function openCardBillEntry(bill: CardBill, today: string, trigger: HTMLElement | null, emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void) {
  emit({
    id: `bill:${bill.id}`, title: `Tagihan ${bill.name}`, subtitle: "Dari Kredit",
    body: <DetailPanel caption="Tagihan kartu kredit" amount={formatMinor(bill.amountMinor, bill.currency, bill.exponent)}
      link={<AppLink href="/credit" className="text-link">Buka Kredit</AppLink>}
      facts={[{ label: "Jatuh tempo", value: fmtDay(bill.dueOn) }, { label: "Status", value: dueState(bill.dueOn, today).text }]}
      action={<PayBillButton assetId={bill.assetId} name={bill.name} exponent={bill.exponent} amountMinor={bill.amountMinor} dueIso={bill.dueOn} />} />,
  }, trigger);
}
