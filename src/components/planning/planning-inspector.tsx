"use client";

import { Archive, ArrowCounterClockwise, PencilSimple } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import type { PlanKind } from "@/lib/domain/planning";
import { periodEndToLastDay } from "@/lib/planning/period";
import type { PlanningItem } from "@/lib/planning/repository";
import type { InspectorEntry } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount, Chip } from "../shared/ui/ui";
import { fmtDay, kinds, purposeNames, safeDailyAllowance } from "./planning-shared";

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

    emit(
      {
        id: `plan:${item.kind}:${item.id}`,
        title: "Rincian Perencanaan",
        subtitle: `${kindMeta.name} · ${item.labelName}`,
        body: (
          <div className="inspector-cards">
            {/* Kartu 1: Ringkasan Hero Rencana */}
            <section className="inspector-card inspector-card--hero">
              <div className="inspector-card-top">
                <span className="inspector-ref-badge">{item.kind.toUpperCase()}</span>
                <Chip tone={archived ? "neutral" : "info"}>{kindMeta.name}</Chip>
              </div>
              <div className="inspector-hero-metric">
                <span className="inspector-hero-caption">
                  {item.kind === "budget"
                    ? "Plafon Anggaran Bulanan"
                    : item.kind === "goal"
                    ? "Target Tabungan"
                    : item.kind === "reserve"
                    ? "Dana Cadangan Terkunci"
                    : "Nominal Kewajiban"}
                </span>
                <div className="inspector-hero-amount">
                  <Amount value={money(amount)} level="summary" />
                </div>
              </div>
              <p className="inspector-hero-title">{item.title}</p>
              <div className="inspector-meta-grid">
                <div>
                  <span className="inspector-meta-label">Kelompok / Jenis</span>
                  <strong className="inspector-meta-value">{item.labelName}</strong>
                </div>
                <div>
                  <span className="inspector-meta-label">Status</span>
                  <strong className="inspector-meta-value">
                    {archived
                      ? "Diarsipkan / Dilepaskan"
                      : item.kind === "obligation"
                      ? item.status === "open"
                        ? "Terbuka"
                        : item.status === "settled"
                        ? "Selesai"
                        : "Dibatalkan"
                      : "Aktif"}
                  </strong>
                </div>
              </div>
            </section>

            {/* Kartu 2: Bedah Realisasi & Alokasi */}
            <section className="inspector-card inspector-card--breakdown">
              <h3 className="inspector-card-heading">Bedah Realisasi &amp; Ketentuan</h3>
              <InspectorFacts
                items={[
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
              />
              {dailySafe && (
                <div className="inspector-highlight-box">
                  <span>Batas Aman Belanja Harian</span>
                  <strong>{dailySafe} / hari</strong>
                </div>
              )}
            </section>

            {/* Kartu 3: Tindakan Rencana */}
            <section className="inspector-card inspector-card--actions">
              <div className="planning-inspector-actions">
                {archived ? (
                  <>
                    <button
                      type="button"
                      className="button-primary"
                      disabled={busy !== null}
                      onClick={() => {
                        close();
                        void reactivate(item);
                      }}
                    >
                      <ArrowCounterClockwise size={14} /> Pulihkan
                    </button>
                    <button
                      type="button"
                      className="finance-danger"
                      onClick={() => {
                        close();
                        setConfirm({ item, action: "delete" });
                      }}
                    >
                      Hapus Permanen
                    </button>
                  </>
                ) : item.kind === "obligation" ? (
                  item.status === "open" ? (
                    <>
                      <button
                        type="button"
                        className="button-primary"
                        onClick={() => {
                          close();
                          setConfirm({ item, action: "settle" });
                        }}
                      >
                        Tandai Selesai
                      </button>
                      <button
                        type="button"
                        className="finance-secondary"
                        onClick={() => {
                          close();
                          setForm({ kind: item.kind, item });
                        }}
                      >
                        <PencilSimple size={14} /> Ubah
                      </button>
                      <button
                        type="button"
                        className="finance-secondary"
                        onClick={() => {
                          close();
                          setConfirm({ item, action: "cancel" });
                        }}
                      >
                        Batalkan
                      </button>
                      <button
                        type="button"
                        className="finance-danger"
                        onClick={() => {
                          close();
                          setConfirm({ item, action: "delete" });
                        }}
                      >
                        Hapus
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="button-primary"
                        disabled={busy !== null}
                        onClick={() => {
                          close();
                          void reactivate(item);
                        }}
                      >
                        <ArrowCounterClockwise size={14} /> Buka Kembali
                      </button>
                      <button
                        type="button"
                        className="finance-danger"
                        onClick={() => {
                          close();
                          setConfirm({ item, action: "delete" });
                        }}
                      >
                        Hapus
                      </button>
                    </>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      className="button-primary"
                      onClick={() => {
                        close();
                        setForm({ kind: item.kind, item });
                      }}
                    >
                      <PencilSimple size={14} /> Ubah Rencana
                    </button>
                    <button
                      type="button"
                      className="finance-secondary"
                      onClick={() => {
                        close();
                        setConfirm({ item, action: "archive" });
                      }}
                    >
                      <Archive size={14} /> {item.kind === "reserve" ? "Lepaskan Cadangan" : "Arsipkan"}
                    </button>
                    <button
                      type="button"
                      className="finance-danger"
                      onClick={() => {
                        close();
                        setConfirm({ item, action: "delete" });
                      }}
                    >
                      Hapus
                    </button>
                  </>
                )}
              </div>
            </section>
          </div>
        ),
      },
      trigger
    );
  }
