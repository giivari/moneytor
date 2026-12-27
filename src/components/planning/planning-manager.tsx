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
import { useListPreference, useListSort } from "../shared/list/use-list-sort";
import { ListOrderControl, ListSortControl } from "../shared/list/list-sort-control";
import { ICON_SM } from "../shared/ui/icon-size";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews, useFolderView } from "../shared/layout/page-views";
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
  const { selected } = useFolderView();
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

  function renderSection({ kind, name }: (typeof kinds)[number]) {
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
      <section className="surface planning-section" data-kind={kind} key={kind} aria-label={name}>
        <div className="planning-section-head">
          <h2>{name}</h2>
          <div className="wide-only">
            {kind === "obligation" && closed.length > 0 && (
              <ListSortControl {...obligationHistorySort} label="Riwayat" />
            )}
            {rows.length > 1 && <ListOrderControl {...sort} options={planningSortOptions[kind]} label={`Urutan ${name.toLowerCase()}`} className="planning-sort" />}
          </div>
        </div>
        {!rows.length ? (
          <p className="planning-empty">Belum ada {name.toLowerCase()} aktif.</p>
        ) : (
          <div className="list-rows">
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

  const activePlans = all.filter((item) => (item.kind === "obligation" ? item.status === "open" : item.isActive)).length;
  const several = positions.length > 1;
  const summaries = sortNamed(positions, (entry) => entry.currency, (entry) => entry.currency).map((entry, index) => {
    const same = <T extends { currency: string }>(rows: readonly T[]) => rows.filter((row) => row.currency === entry.currency);
    const total = planningPosition(
      entry.eligibleMinor,
      entry.currency,
      same(data.reserves).map((row) => ({
        currency: row.currency,
        amountMinor: row.amountMinor,
        isActive: row.isActive,
        goalId: row.goalId,
        obligationId: row.obligationId,
      })),
      same(data.obligations).map((row) => ({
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
    const budget = summarizeBudgets(data.budgets, entry.currency);
    const below = (value: string) => (BigInt(value) < 0n ? "negative" as const : undefined);
    const set: KpiSet = {
      id: entry.currency,
      name: `Ringkasan rencana ${entry.currency}`,
      suffix: several ? ` ${entry.currency}` : "",
      figures: [
        { label: "Dapat digunakan", value: money(total.spendableMinor), tone: below(total.spendableMinor), about: `saldo dipakai ${money(entry.eligibleMinor)} dikurangi cadangan aktif` },
        { label: `Setelah kewajiban ${horizon} hari`, value: money(total.availableMinor), tone: below(total.availableMinor),
          about: horizon === 30 ? "sama dengan Dana siap pakai di Beranda" : "termasuk tagihan kredit" },
        { label: "Cadangan aktif", value: money(total.reservedMinor), about: `disisihkan dari dana likuid ${money(entry.liquidMinor)}` },
        { label: "Kewajiban belum tercakup", value: money(total.uncoveredMinor), about: `jatuh tempo ${money(total.dueMinor)}, sudah tercakup cadangan ${money(total.coveredMinor)}` },
      ],
      more: [
        ...(budget.limitMinor > 0n ? [
          { label: "Plafon anggaran", value: money(budget.limitMinor.toString()) },
          { label: "Sisa plafon", value: money(budget.remainingMinor.toString()), tone: below(budget.remainingMinor.toString()) },
        ] : []),
        ...(index === 0 ? [{ label: "Rencana aktif", value: String(activePlans), plain: true }] : []),
      ],
    };
    return { set, over: BigInt(total.spendableMinor) < 0n || BigInt(total.availableMinor) < 0n };
  });

  const add = (kind: PlanKind, label: string) => ({ label, icon: <Plus size={ICON_SM} aria-hidden="true" />, laptop: true, onClick: () => setForm({ kind }) });
  const heading: PageHeaderProps = {
    title: "Rencana",
    summary: <Kpis tour="planning-summary" sets={summaries.map((row) => row.set)} />,
    actions: [
      [add("budget", "Tambah batas")],
      [add("reserve", "Tambah cadangan"), add("goal", "Tambah target")],
      [add("obligation", "Tambah kewajiban")],
    ][selected] ?? [],
    exports: { dataset: "planning", label: "Ekspor rencana" },
  };

  const shared = (
    <>
      {summaries.filter((row) => row.over).map(({ set }) => (
        <p className="ui-notice" data-tone="negative" key={set.id}>
          Komitmen{several ? ` ${set.id}` : ""} melebihi dana yang dapat digunakan.
        </p>
      ))}
      <div className="planning-toolbar wide-only">
        <label className="list-sort-control" htmlFor="planning-horizon">
          <span>Jangka kewajiban</span>
          <select
            id="planning-horizon"
            value={horizon}
            onChange={(event) => setHorizon(Number(event.target.value) as 7 | 30 | 90)}
          >
            <option value={7}>7 hari</option>
            <option value={30}>30 hari</option>
            <option value={90}>90 hari</option>
          </select>
        </label>
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => setShowArchived(event.target.checked)}
          />{" "}
          Tampilkan yang diarsipkan atau dilepaskan
        </label>
      </div>
    </>
  );

  const column = (kind: (typeof kinds)[number]["kind"]) => (
    <div className="planning-column">{kinds.filter((item) => item.kind === kind).map(renderSection)}</div>
  );
  const panels = [
    <div key="budgets" className="planning-sections planning-sections--single">{column("budget")}</div>,
    <div key="reserves" className="planning-sections">{column("reserve")}{column("goal")}</div>,
    <div key="obligations" className="planning-sections planning-sections--single">{column("obligation")}</div>,
  ];

  return (
    <div className="page planning-page">
      <PageViews heading={heading} shared={shared} panels={panels} />

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      <div className="wide-only"><LabelManager data={data} /></div>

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
