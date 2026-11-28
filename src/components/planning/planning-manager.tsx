"use client";

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { sortTemporal, sortNamed } from "@/lib/list-order";
import { orderPlanning, planningSortOptions } from "@/lib/planning/list-order";
import { formatMinor } from "@/lib/finance/format";
import {
  horizonDay,
  planningPosition,
  planningToday,
  summarizeBudgets,
  type PlanKind,
} from "@/lib/domain/planning";
import type { PlanningData, PlanningItem } from "@/lib/planning/repository";
import { ListToolbar } from "../shared/list/list-toolbar";
import { useListPreference, useListSort } from "../shared/list/use-list-sort";
import { ListOrderControl, ListSortControl } from "../shared/list/list-sort-control";
import { ExportMenuButton } from "../shared/ui/export-menu-button";
import { SectionHeading } from "../shared/ui/section-heading";
import { PageHeading } from "../shared/ui/ui";
import { PageTabs } from "../shared/layout/page-tabs";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { errorMessage, kinds, usePlanningRequest, type Position, type Source } from "./planning-shared";
import { ConfirmAction, PlanningForm } from "./planning-form-dialog";
import { LabelManager } from "./planning-label-manager";
import { PlanRow } from "./planning-row";
import { openPlanInspectorEntry } from "./planning-inspector";

export function PlanningManager({
  data,
  positions,
  sources,
  throughDay,
  creditDebt,
}: {
  data: PlanningData;
  positions: Position[];
  sources: Source[];
  throughDay: string;
  /** Credit bills due inside each horizon (7/30/90 days) per currency, minor units as strings. */
  creditDebt: Record<string, Record<number, string>>;
}) {
  const { open, close } = useInspector();
  useInspectorSync("plan:", data, (id) => [...data.budgets, ...data.goals, ...data.reserves, ...data.obligations]
    .find((item) => `plan:${item.kind}:${item.id}` === id), (item, update) => openPlanInspector(item, null, update));
  const [horizon, setHorizon] = useState<7 | 30 | 90>(30);
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ kind: PlanKind; item?: PlanningItem } | null>(null);
  const [confirm, setConfirm] = useState<{
    item: PlanningItem;
    action: "archive" | "settle" | "cancel" | "delete";
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const send = usePlanningRequest();
  const { notify, refresh } = useFinanceFeedback();
  const today = planningToday(throughDay);
  const end = horizonDay(today, horizon);

  const budgetSort = useListPreference(
    "planning.budgets.contextual",
    planningSortOptions.budget.map((option) => option.value),
    planningSortOptions.budget[0].value
  );
  const goalSort = useListPreference(
    "planning.goals.contextual",
    planningSortOptions.goal.map((option) => option.value),
    planningSortOptions.goal[0].value
  );
  const reserveSort = useListPreference(
    "planning.reserves.contextual",
    planningSortOptions.reserve.map((option) => option.value),
    planningSortOptions.reserve[0].value
  );
  const obligationSort = useListPreference(
    "planning.obligations.contextual",
    planningSortOptions.obligation.map((option) => option.value),
    planningSortOptions.obligation[0].value
  );
  const obligationHistorySort = useListSort("planning.obligations.history");
  const sorts = {
    budget: budgetSort,
    goal: goalSort,
    reserve: reserveSort,
    obligation: obligationSort,
  };

  const all: PlanningItem[] = [
    ...data.budgets,
    ...data.goals,
    ...data.reserves,
    ...data.obligations,
  ];

  async function reactivate(item: PlanningItem) {
    if (busy) return;
    setBusy(item.id);
    setError("");
    try {
      await send({
        action: item.kind === "obligation" ? "reopen" : "restore",
        kind: item.kind,
        id: item.id,
        version: item.version,
      });
      notify(
        item.kind === "obligation" ? "Kewajiban dibuka kembali." : "Rencana dipulihkan."
      );
      refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  function openPlanInspector(
    item: PlanningItem,
    trigger: HTMLElement | null,
    emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void = open,
  ) {
    openPlanInspectorEntry(
      item,
      { today, busy, close, reactivate, setForm, setConfirm },
      trigger,
      emit,
    );
  }

  function renderSection({ kind, name, description, icon: Icon }: (typeof kinds)[number]) {
    const filteredRows: PlanningItem[] = (
      kind === "budget"
        ? data.budgets
        : kind === "goal"
        ? data.goals
        : kind === "reserve"
        ? data.reserves
        : data.obligations
    ).filter((item) => item.kind === "obligation" || showArchived || item.isActive);
    const sort = sorts[kind];
    const closed = showArchived ? data.obligations.filter((item) => item.status !== "open") : [];
    const rows: PlanningItem[] =
      kind === "obligation"
        ? [
            ...orderPlanning(
              data.obligations.filter((item) => item.status === "open"),
              sort.value,
              today
            ),
            ...sortTemporal(
              closed,
              obligationHistorySort.direction,
              (item) => item.settledAt ?? item.cancelledAt ?? item.updatedAt,
              (item) => item.id
            ),
          ]
        : orderPlanning(filteredRows, sort.value, today);

    return (
      <section className="surface planning-section" data-kind={kind} key={kind}>
        <SectionHeading
          title={name}
          helper={description}
          icon={<Icon size={20} aria-hidden="true" />}
          action={
            <button
              type="button"
              className="button-primary planning-add-btn"
              onClick={() => setForm({ kind })}
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>Tambah</span>
            </button>
          }
        />
        <ListToolbar label={`Urutan ${name}`}>
          <ListOrderControl {...sort} options={planningSortOptions[kind]} />
          {kind === "obligation" && closed.length > 0 && (
            <ListSortControl {...obligationHistorySort} label="Riwayat" />
          )}
        </ListToolbar>
        {!rows.length ? (
          <p className="planning-empty">Belum ada {name.toLowerCase()} aktif.</p>
        ) : (
          <div className="planning-rows">
            {rows.map((item) => (
              <PlanRow
                key={item.id}
                item={item}
                today={today}
                onSelect={openPlanInspector}
                onEdit={(row) => setForm({ kind: row.kind, item: row })}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  const primaryPos = positions[0];
  const primaryTotal = primaryPos
    ? planningPosition(
        primaryPos.eligibleMinor,
        primaryPos.currency,
        data.reserves
          .filter((row) => row.currency === primaryPos.currency)
          .map((row) => ({
            currency: row.currency,
            amountMinor: row.amountMinor,
            isActive: row.isActive,
            goalId: row.goalId,
            obligationId: row.obligationId,
          })),
        data.obligations
          .filter((row) => row.currency === primaryPos.currency)
          .map((row) => ({
            id: row.id,
            currency: row.currency,
            amountMinor: row.amountMinor,
            dueOn: row.dueOn,
            status: row.status,
            note: row.note,
          })),
        end,
        creditDebt[primaryPos.currency]?.[horizon] ?? "0"
      )
    : null;

  const pCurr = primaryPos?.currency ?? "IDR";
  const pExp = primaryPos?.exponent ?? 0;
  const { limitMinor: totalBudgetLimitBig, remainingMinor: totalBudgetRemainingBig } = summarizeBudgets(
    data.budgets,
    pCurr,
  );

  const heading = (
    <PageHeading
      title="Perencanaan"
      summary={
        <>
          <span>
            Plafon Anggaran:{" "}
            <strong>{formatMinor(totalBudgetLimitBig.toString(), pCurr, pExp)}</strong>
          </span>
          <span aria-hidden="true">|</span>
          <span>
            Sisa Plafon:{" "}
            <strong>{formatMinor(totalBudgetRemainingBig.toString(), pCurr, pExp)}</strong>
          </span>
        </>
      }
      actions={
        <>
          <label className="planning-horizon-inline">
            <span>Horizon:</span>
            <select
              value={horizon}
              onChange={(event) => setHorizon(Number(event.target.value) as 7 | 30 | 90)}
              aria-label="Jangka kewajiban"
            >
              <option value={7}>7 Hari</option>
              <option value={30}>30 Hari</option>
              <option value={90}>90 Hari</option>
            </select>
          </label>
          <ExportMenuButton dataset="planning" label="Ekspor Rencana" />
        </>
      }
    />
  );

  const sharedSummaryStrip = (
    <div className="planning-position-grid">
      {sortNamed(
        positions,
        (entry) => entry.currency,
        (entry) => entry.currency
      ).map((entry) => {
        const total = planningPosition(
          entry.eligibleMinor,
          entry.currency,
          data.reserves
            .filter((row) => row.currency === entry.currency)
            .map((row) => ({
              currency: row.currency,
              amountMinor: row.amountMinor,
              isActive: row.isActive,
              goalId: row.goalId,
              obligationId: row.obligationId,
            })),
          data.obligations
            .filter((row) => row.currency === entry.currency)
            .map((row) => ({
              id: row.id,
              currency: row.currency,
              amountMinor: row.amountMinor,
              dueOn: row.dueOn,
              status: row.status,
              note: row.note,
            })),
          end,
          creditDebt[entry.currency]?.[horizon] ?? "0"
        );
        const money = (value: string) => formatMinor(value, entry.currency, entry.exponent);
        const hasWarning =
          BigInt(total.spendableMinor) < 0n || BigInt(total.availableMinor) < 0n;
        return (
          <div className="planning-position" key={entry.currency} data-warning={hasWarning}>
            <section
              className="planning-summary-strip"
              aria-label={`Ringkasan rencana ${entry.currency}`}
            >
              <div className="planning-summary-cell">
                <span className="planning-summary-label">Dapat digunakan</span>
                <strong
                  className={`planning-summary-val ${
                    BigInt(total.spendableMinor) < 0n ? "pnl-negative" : ""
                  }`}
                >
                  {money(total.spendableMinor)}
                </strong>
                <small className="planning-summary-sub">
                  Saldo dipakai {money(entry.eligibleMinor)} − cadangan
                </small>
              </div>
              <div className="planning-summary-cell">
                <span className="planning-summary-label">
                  Setelah kewajiban {horizon} hari
                </span>
                <strong
                  className={`planning-summary-val ${
                    BigInt(total.availableMinor) < 0n ? "pnl-negative" : ""
                  }`}
                >
                  {money(total.availableMinor)}
                </strong>
                <small className="planning-summary-sub">
                  {horizon === 30
                    ? "Sama dengan Dana siap pakai Beranda"
                    : "Termasuk tagihan kredit"}
                </small>
              </div>
              <div className="planning-summary-cell">
                <span className="planning-summary-label">Cadangan aktif</span>
                <strong className="planning-summary-val pnl-positive">
                  {money(total.reservedMinor)}
                </strong>
                <small className="planning-summary-sub">
                  Likuid {money(entry.liquidMinor)} · {entry.currency}
                </small>
              </div>
              <div className="planning-summary-cell">
                <span className="planning-summary-label">Kewajiban belum tercakup</span>
                <strong
                  className={`planning-summary-val ${
                    BigInt(total.uncoveredMinor) > 0n ? "pnl-negative" : ""
                  }`}
                >
                  {money(total.uncoveredMinor)}
                </strong>
                <small className="planning-summary-sub">
                  Jatuh tempo {money(total.dueMinor)} · tercakup {money(total.coveredMinor)}
                </small>
              </div>
            </section>
            {hasWarning && (
              <p className="ui-notice" data-tone="negative">
                Komitmen melebihi dana yang dapat digunakan.
              </p>
            )}
          </div>
        );
      })}
      <div className="planning-controls-row">
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => setShowArchived(event.target.checked)}
          />{" "}
          Tampilkan rencana yang diarsipkan atau dilepaskan
        </label>
      </div>
    </div>
  );

  // 3 Functional Tabs (No Redundant "Semua" Tab!)
  const tabs = [
    {
      id: "budgets",
      label: "Anggaran Belanja",
      panel: (
        <div className="planning-sections planning-sections--single">
          <div className="planning-column">
            {kinds.filter(({ kind }) => kind === "budget").map(renderSection)}
          </div>
        </div>
      ),
    },
    {
      id: "reserves",
      label: "Dana Cadangan & Target",
      panel: (
        <div className="planning-sections">
          <div className="planning-column">
            {kinds.filter(({ kind }) => kind === "reserve").map(renderSection)}
          </div>
          <div className="planning-column">
            {kinds.filter(({ kind }) => kind === "goal").map(renderSection)}
          </div>
        </div>
      ),
    },
    {
      id: "obligations",
      label: "Tagihan & Kewajiban Rutin",
      panel: (
        <div className="planning-sections planning-sections--single">
          <div className="planning-column">
            {kinds.filter(({ kind }) => kind === "obligation").map(renderSection)}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="page planning-page">
      <PageTabs
        label="Lembar Kerja Perencanaan"
        heading={heading}
        shared={sharedSummaryStrip}
        tabs={tabs}
      />

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      <LabelManager data={data} />

      <ExcelStatusBar
        rowCount={
          all.filter((item) =>
            item.kind === "obligation" ? item.status === "open" : item.isActive
          ).length
        }
        totalIn={
          primaryTotal && primaryPos
            ? formatMinor(primaryTotal.reservedMinor, primaryPos.currency, primaryPos.exponent)
            : undefined
        }
        totalOut={
          primaryTotal && primaryPos
            ? formatMinor(primaryTotal.dueMinor, primaryPos.currency, primaryPos.exponent)
            : undefined
        }
        customNetLabel="Dana Siap Pakai"
        customNetValue={
          primaryTotal && primaryPos
            ? formatMinor(primaryTotal.availableMinor, primaryPos.currency, primaryPos.exponent)
            : undefined
        }
        isNetNegative={primaryTotal ? BigInt(primaryTotal.availableMinor) < 0n : false}
      />

      {form && (
        <PlanningForm
          key={form.item?.id ?? form.kind}
          kind={form.kind}
          initial={form.item}
          data={data}
          sources={sources}
          positions={positions}
          today={today}
          onClose={() => setForm(null)}
        />
      )}

      {confirm && (
        <ConfirmAction
          key={confirm.item.id + confirm.action}
          item={confirm.item}
          action={confirm.action}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
