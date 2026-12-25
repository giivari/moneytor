"use client";

import { PencilSimple } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { budgetAlertState } from "@/lib/domain/planning";
import { periodEndToLastDay } from "@/lib/planning/period";
import type { PlanningItem } from "@/lib/planning/repository";
import { Amount, Chip } from "../shared/ui/ui";
import { fmtDay, percent, purposeNames, safeDailyAllowance } from "./planning-shared";

export function PlanRow({
  item,
  today,
  onSelect,
  onEdit,
}: {
  item: PlanningItem;
  today: string;
  onSelect: (item: PlanningItem, trigger: HTMLElement | null) => void;
  onEdit: (item: PlanningItem) => void;
}) {
  const amount =
    item.kind === "budget"
      ? item.limitMinor
      : item.kind === "goal"
      ? item.targetMinor
      : item.amountMinor;
  const progress =
    item.kind === "budget"
      ? percent(item.spentMinor, item.limitMinor)
      : item.kind === "goal"
      ? percent(item.progressMinor, item.targetMinor)
      : null;
  const state =
    item.kind === "budget"
      ? budgetAlertState(item.spentMinor, item.limitMinor)
      : item.kind === "obligation" && item.status === "open" && item.dueOn < today
      ? "over"
      : "normal";
  const archived = item.kind !== "obligation" && !item.isActive;
  const statusLabel = archived
    ? item.kind === "reserve"
      ? "Dilepaskan"
      : "Diarsipkan"
    : item.kind === "obligation" && item.status !== "open"
    ? item.status === "settled"
      ? "Selesai"
      : "Dibatalkan"
    : state === "over"
    ? item.kind === "budget"
      ? "Melebihi Plafon"
      : "Lewat Jatuh Tempo"
    : state === "near"
    ? "Hampir Penuh"
    : null;

  const dailySafe = safeDailyAllowance(item, today);
  const money = (v: string) => formatMinor(v, item.currency, item.exponent);

  return (
    <article
      className="planning-row"
      data-state={state}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("button, a, input, select, textarea, summary")) return;
        onSelect(item, e.currentTarget);
      }}
      title="Klik untuk membuka rincian dan tindakan rencana"
    >
      <div className="planning-row-top">
        <div className="planning-row-title-col">
          <button
            type="button"
            className="planning-row-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item, e.currentTarget);
            }}
          >
            <strong>{item.title}</strong>
          </button>
          <small className="planning-row-sub">
            {item.kind === "reserve" ? (
              <>
                {item.sourceAssetName ? `Rekening: ${item.sourceAssetName} · ` : ""}
                {item.obligationName
                  ? `Untuk ${item.obligationName}`
                  : item.goalName
                  ? `Untuk ${item.goalName}`
                  : purposeNames[item.purpose]}
              </>
            ) : (
              <>
                {item.labelName}
                {item.kind === "budget"
                  ? ` · ${fmtDay(item.periodStart)} – ${fmtDay(periodEndToLastDay(item.periodEnd))}${
                      item.categoryName ? ` · ${item.categoryName}` : " · Semua pengeluaran"
                    }`
                  : item.kind === "goal"
                  ? item.targetOn
                    ? ` · Target ${fmtDay(item.targetOn)}`
                    : ""
                  : ` · Jatuh tempo ${fmtDay(item.dueOn)}`}
              </>
            )}
          </small>
        </div>
        <div className="planning-row-amount-col">
          <Amount value={money(amount)} />
          <small>
            {item.kind === "budget"
              ? "Plafon Anggaran"
              : item.kind === "goal"
              ? "Target Tabungan"
              : item.kind === "reserve"
              ? "Dana Dikunci"
              : "Nilai Tagihan"}
          </small>
        </div>
      </div>

      {progress && (
        <div className="planning-row-meter">
          <div
            className="ui-meter"
            data-tone={state === "over" ? "negative" : undefined}
            aria-label={`${progress.text}% tercapai`}
            role="img"
          >
            <span style={{ width: `${Math.min(100, progress.width)}%` }} />
          </div>
        </div>
      )}

      <div className="planning-row-bottom">
        <span className="planning-row-progress-text">
          {item.kind === "budget"
            ? `Terpakai ${money(item.spentMinor)} · Sisa ${money(
                (BigInt(item.limitMinor) - BigInt(item.spentMinor)).toString()
              )}`
            : item.kind === "goal"
            ? `Terkumpul ${money(item.progressMinor)} dari ${money(item.targetMinor)}`
            : item.kind === "obligation"
            ? item.status === "open"
              ? `Dicadangkan ${money(item.coveredMinor)} · Belum tercakup ${money(
                  item.uncoveredMinor
                )}`
              : item.status === "settled"
              ? "Selesai — tidak lagi dihitung dalam kewajiban aktif."
              : "Dibatalkan — tidak lagi dihitung dalam kewajiban aktif."
            : archived
            ? "Cadangan sudah dilepaskan."
            : "Dana disisihkan aktif."}
        </span>
        <div className="planning-row-badges">
          {dailySafe && (
            <span className="planning-daily-allowance">Aman harian {dailySafe}/hari</span>
          )}
          {progress && (
            <Chip
              tone={state === "over" ? "negative" : state === "near" ? "warning" : "info"}
            >
              {progress.text}%
            </Chip>
          )}
          {statusLabel && (
            <Chip
              tone={
                item.kind === "obligation" && item.status === "settled"
                  ? "positive"
                  : state === "over"
                  ? "negative"
                  : "warning"
              }
            >
              {statusLabel}
            </Chip>
          )}
          <div className="planning-row-desktop-actions">
            <button
              type="button"
              className="row-action"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(item);
              }}
            >
              <PencilSimple size={14} /> Ubah
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
