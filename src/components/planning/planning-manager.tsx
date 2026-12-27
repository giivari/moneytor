"use client";

import { useState, type ReactNode } from "react";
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
import type { PlanningData, PlanningItem, PlanningObligation } from "@/lib/planning/repository";
import { isCreditReminderNote } from "@/lib/domain/credit";
import { useListPreference, useListSort } from "../shared/list/use-list-sort";
import { ListOrderControl, ListSortControl } from "../shared/list/list-sort-control";
import { ICON_SM } from "../shared/ui/icon-size";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews, useFolderView } from "../shared/layout/page-views";
import { useInspectorActions, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { errorMessage, usePlanningRequest, type CardBill, type Position, type Source } from "./planning-shared";
import { ConfirmAction, PlanningForm } from "./planning-form-dialog";
import { LabelManager } from "./planning-label-manager";
import { BudgetRow, CardBillRow, GoalRow, ObligationRow, ReserveRow } from "./planning-row";
import { openCardBillEntry, openPlanInspectorEntry } from "./planning-inspector";

export function PlanningManager({
  data,
  positions,
  sources,
  throughDay,
  creditDebt,
  cardBills,
  nonRoutine,
  categoryRoots,
}: {
  data: PlanningData;
  positions: Position[];
  sources: Source[];
  throughDay: string;
  /** Credit bills due inside each horizon (7/30/90 days) per currency, minor units as strings. */
  creditDebt: Record<string, Record<number, string>>;
  /** Tagihan kartu kredit sampai 90 hari ke depan. Hanya tampilan: angkanya sudah ada di creditDebt. */
  cardBills: CardBill[];
  /** Belanja tidak rutin per anggaran, sebagai keterangan. */
  nonRoutine: Record<string, string>;
  /** Kategori utama tiap kategori, untuk ikon. */
  categoryRoots: Record<string, string>;
}) {
  const { open, close } = useInspectorActions();
  useInspectorSync("plan:", data, (id) => [...data.budgets, ...data.goals, ...data.reserves, ...data.obligations]
    .find((item) => `plan:${item.kind}:${item.id}` === id), (item, update) => openPlanInspector(item, null, update));
  useInspectorSync("bill:", cardBills, (id) => cardBills.find((bill) => `bill:${bill.id}` === id), (bill, update) => openCardBillEntry(bill, today, null, update));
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

  const visible = <T extends PlanningItem & { isActive: boolean }>(items: readonly T[], sort: string) =>
    orderPlanning(items.filter((item) => showArchived || item.isActive), sort, today) as T[];
  const budgets = visible(data.budgets, budgetSort.value), goals = visible(data.goals, goalSort.value), reserves = visible(data.reserves, reserveSort.value);
  const openBills = data.obligations.filter((item) => item.status === "open");
  const closedBills = sortTemporal(showArchived ? data.obligations.filter((item) => item.status !== "open") : [], obligationHistorySort.direction,
    (item) => item.settledAt ?? item.cancelledAt ?? item.updatedAt, (item) => item.id);
  /** Tagihan kartu ikut urutan yang sama, sebagai baris bayangan yang tidak pernah dikirim ke server. */
  const shadows = new Map(cardBills.filter((bill) => bill.dueOn <= end).map((bill) => [bill.id, bill]));
  const bills = orderPlanning([...openBills, ...[...shadows.values()].map((bill): PlanningObligation => ({
    id: bill.id, kind: "obligation", labelId: "", labelName: "", title: bill.name, currency: bill.currency, exponent: bill.exponent, note: null, version: 0, createdAt: "", updatedAt: "",
    amountMinor: bill.amountMinor, dueOn: bill.dueOn, status: "open", settledAt: null, cancelledAt: null, coveredMinor: "0", uncoveredMinor: bill.amountMinor,
  }))], obligationSort.value, today) as PlanningObligation[];
  // Pengingat cicilan kartu sudah ada di tagihan kartunya, jadi tidak dijumlahkan lagi.
  const billTotals = new Map<string, { minor: bigint; exponent: number }>();
  const counted = bills.filter((item) => !isCreditReminderNote(item.note));
  for (const item of counted) billTotals.set(item.currency, { exponent: item.exponent, minor: (billTotals.get(item.currency)?.minor ?? 0n) + BigInt(item.amountMinor) });
  const billSummary = counted.length ? `${counted.length} tagihan · ${[...billTotals].map(([code, { minor, exponent }]) => formatMinor(minor.toString(), code, exponent)).join(" + ")}` : "";

  const openItem = (item: PlanningItem, trigger: HTMLElement | null) => openPlanInspector(item, trigger);
  const settle = (item: PlanningItem) => setConfirm({ item, action: "settle" });
  const billRow = (item: PlanningObligation) => { const card = shadows.get(item.id); return card
    ? <CardBillRow key={item.id} bill={card} today={today} onOpen={(bill, trigger) => openCardBillEntry(bill, today, trigger, open)} />
    : <ObligationRow key={item.id} item={item} today={today} onOpen={openItem} onSettle={settle} />; };
  const goalRows = goals.map((item) => <GoalRow key={item.id} item={item} today={today} onOpen={openItem} />);
  const reserveRows = reserves.map((item) => <ReserveRow key={item.id} item={item} onOpen={openItem} />);
  const order = (kind: keyof typeof sorts, count: number, name: string) => count > 1 && <ListOrderControl {...sorts[kind]} options={planningSortOptions[kind]} label={`Urutan ${name}`} className="planning-sort" />;

  /** Satu kartu berisi baris standar; kepala kolomnya hanya di laptop. */
  const section = (kind: PlanKind, title: ReactNode, name: string, columns: readonly string[], rows: readonly ReactNode[], empty: string, tools?: ReactNode, className = "") => (
    <section className={`surface planning-section ${className}`} data-kind={kind} aria-label={name}>
      <header className="card-head"><h2>{title}</h2>{tools && <div className="wide-only">{tools}</div>}</header>
      {rows.length ? <>
        <div className="list-head planning-row wide-only" data-kind={kind} aria-hidden="true">{columns.map((column) => <span key={column}>{column}</span>)}</div>
        <div className="list-rows">{rows}</div>
      </> : <p className="finance-empty-inline">{empty}</p>}
    </section>
  );
  const months = new Set(budgets.map((item) => item.periodStart.slice(0, 7)));
  const monthName = months.size === 1 ? new Date(`${[...months][0]}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", timeZone: "UTC" }) : "";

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

  const add = (kind: PlanKind, label: string, phone = false) => ({ label, phone, icon: <Plus size={ICON_SM} aria-hidden="true" />, onClick: () => setForm({ kind }) });
  const heading: PageHeaderProps = {
    title: "Rencana",
    summary: <Kpis tour="planning-summary" laptop sets={summaries.map((row) => row.set)} />,
    actions: [
      // Di ponsel semua rencana ada di tampilan pertama, jadi semua "Tambah" juga di sana.
      [add("budget", "Tambah batas"), add("obligation", "Tambah kewajiban", true), add("goal", "Tambah target", true), add("reserve", "Tambah cadangan", true)],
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

  const billColumns = ["Tagihan", "Jatuh tempo", "Nominal", ""];
  const panels = [
    <div key="budgets" className="planning-sections">
      {section("budget", <><span className="wide-only">Anggaran{monthName && ` ${monthName}`}</span><span className="phone-only">Sisa anggaran</span></>, "Anggaran", ["Rencana", "Terpakai", "Sisa", "Aman per hari", ""],
        budgets.map((item) => <BudgetRow key={item.id} item={item} today={today} nonRoutineMinor={nonRoutine[item.id]} rootId={categoryRoots[item.categoryId ?? ""]} onOpen={openItem} />),
        "Belum ada batas pengeluaran aktif.", order("budget", budgets.length, "anggaran"))}
      {bills.length > 0 && section("obligation", "Tagihan terdekat", "Tagihan terdekat", billColumns, bills.map(billRow), "", undefined, "phone-only")}
      {goals.length + reserves.length > 0 && section("goal", "Target & cadangan", "Target dan cadangan", [], [...goalRows, ...reserveRows], "", undefined, "phone-only")}
    </div>,
    <div key="reserves" className="planning-sections">
      {section("goal", "Target tabungan", "Target tabungan", ["Target", "Terkumpul", "Kurang", "Tanggal target", ""], goalRows, "Belum ada target tabungan aktif.", order("goal", goals.length, "target"))}
      {section("reserve", "Dana cadangan", "Dana cadangan", ["Cadangan", "Untuk", "Sumber dana", "Nominal", ""], reserveRows, "Belum ada dana cadangan aktif.", order("reserve", reserves.length, "cadangan"))}
    </div>,
    <div key="obligations" className="planning-sections">
      {section("obligation", "Belum dibayar", "Belum dibayar", billColumns, bills.map(billRow), "Tidak ada tagihan yang belum dibayar.", bills.length > 0 && <><span>{billSummary}</span>{order("obligation", bills.length, "tagihan")}</>)}
      {closedBills.length > 0 && section("obligation", "Selesai & dibatalkan", "Selesai dan dibatalkan", billColumns, closedBills.map(billRow), "", closedBills.length > 1 && <ListSortControl {...obligationHistorySort} />)}
    </div>,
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
