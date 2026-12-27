"use client";

import { PencilSimple, WarningCircle } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { budgetAlertState } from "@/lib/domain/planning";
import { periodEndToLastDay } from "@/lib/planning/period";
import type { PlanningItem } from "@/lib/planning/repository";
import { Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { fmtDay, kinds, percent, purposeNames, safeDailyAllowance } from "./planning-shared";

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
      ? "Melebihi plafon"
      : "Lewat jatuh tempo"
    : state === "near"
    ? "Hampir penuh"
    : null;

  const dailySafe = safeDailyAllowance(item, today);
  const money = (v: string) => formatMinor(v, item.currency, item.exponent);
  const KindIcon = kinds.find((row) => row.kind === item.kind)!.icon;
  const closed = archived || (item.kind === "obligation" && item.status !== "open");
  const left = item.kind === "budget" ? (BigInt(item.limitMinor) - BigInt(item.spentMinor)).toString() : "0";
  /** Keterangan di bawah nama. */
  const context: (string | false | null | undefined)[] =
    item.kind === "reserve"
      ? [archived && "Dilepaskan", item.sourceAssetName, item.obligationName ? `Untuk ${item.obligationName}` : item.goalName ? `Untuk ${item.goalName}` : purposeNames[item.purpose]]
      : item.kind === "budget"
      ? [item.categoryName || "Semua pengeluaran", `${fmtDay(item.periodStart)} – ${fmtDay(periodEndToLastDay(item.periodEnd))}`]
      : item.kind === "goal"
      ? [archived && "Diarsipkan", item.labelName, item.targetOn && `Target ${fmtDay(item.targetOn)}`]
      : [`Jatuh tempo ${fmtDay(item.dueOn)}`, item.labelName];
  /** Kemajuan rencana dalam satu kalimat pendek. */
  const result =
    item.kind === "budget"
      ? BigInt(left) < 0n ? `Lebih ${money((-BigInt(left)).toString())}` : `Sisa ${money(left)}`
      : item.kind === "goal"
      ? `Terkumpul ${money(item.progressMinor)}`
      : item.kind === "obligation" && item.status === "open"
      ? BigInt(item.uncoveredMinor) > 0n ? `Belum tercakup ${money(item.uncoveredMinor)}` : "Sudah tercakup"
      : "";
  const status = statusLabel && (
    <span className={state === "normal" ? "planning-status" : "list-warn"} data-tone={state === "over" ? "negative" : undefined}>
      {state !== "normal" && <WarningCircle size={ICON_SM} aria-hidden="true" />}
      {statusLabel}
    </span>
  );

  return (
    <article className="list-row planning-row" data-row data-closed={closed || undefined}>
      <Mark><KindIcon size={ICON_SM} aria-hidden="true" /></Mark>
      <span className="list-copy">
        <span className="list-line">
          <button
            type="button"
            className="planning-row-trigger list-cut"
            title={item.title}
            aria-label={`Buka rincian rencana: ${item.title}`}
            onClick={(event) => onSelect(item, event.currentTarget)}
          >
            {item.title}
          </button>
          <span className="phone-only"><FinancialAmount value={money(amount)} /></span>
        </span>
        <span className="list-line wide-only"><small title={context.filter(Boolean).join(" · ")}>{context.filter(Boolean).join(" · ")}</small></span>
        <span className="list-line phone-only">
          <small>{[progress && `${progress.text}%`, result || context.filter(Boolean).at(-1)].filter(Boolean).join(" · ")}</small>
          {status && <small>{status}</small>}
        </span>
      </span>
      <span className="planning-progress wide-only">
        {progress && (
          <span
            className="ui-meter"
            data-tone={state === "over" ? "negative" : state === "near" ? "warning" : undefined}
            aria-label={`${progress.text}% tercapai`}
            role="img"
          >
            <span style={{ width: `${Math.min(100, progress.width)}%` }} />
          </span>
        )}
        <small className="list-cut" title={dailySafe ? `Batas aman per hari ${dailySafe}` : undefined}>{[progress && `${progress.text}%`, result].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="planning-state wide-only"><small>{status}</small></span>
      <span className="wide-only"><FinancialAmount value={money(amount)} /></span>
      <button type="button" className="finance-secondary wide-only" onClick={() => onEdit(item)}>
        <PencilSimple size={ICON_SM} aria-hidden="true" /> Ubah
      </button>
    </article>
  );
}
