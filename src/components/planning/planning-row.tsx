"use client";

import type { ReactNode } from "react";
import { CaretRight, ChartPieSlice, CreditCard, WarningCircle } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { dayText } from "@/lib/finance/day-label";
import { budgetAlertState } from "@/lib/domain/planning";
import { isCreditReminderNote } from "@/lib/domain/credit";
import { periodEndToLastDay } from "@/lib/planning/period";
import type { PlanningBudget, PlanningGoal, PlanningItem, PlanningObligation, PlanningReserve } from "@/lib/planning/repository";
import { CategoryMark, Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { PayBillButton } from "../pay-bill-button";
import { dueState, fmtDay, kinds, percent, purposeNames, rangeText, safeDailyAllowance, type CardBill } from "./planning-shared";

type Open<T> = (item: T, trigger: HTMLElement | null) => void;
type Tone = "negative" | "warning" | undefined;

const Warn = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="list-warn" data-tone={tone}><WarningCircle size={ICON_SM} aria-hidden="true" />{children}</span>;
const kindIcon = (kind: PlanningItem["kind"]) => { const Icon = kinds.find((row) => row.kind === kind)!.icon; return <Icon size={ICON_SM} />; };
/** Kolom yang hanya ada di laptop. */
const Cell = ({ children, copy = false }: { children?: ReactNode; copy?: boolean }) => <span className={`wide-only ${copy ? "list-copy" : "planning-cell"}`}>{children}</span>;
const Meter = ({ width, text, tone }: { width: number; text: string; tone: Tone }) =>
  <span className="ui-meter" data-tone={tone} role="img" aria-label={`${text}%`}><span style={{ width: `${Math.min(100, width)}%` }} /></span>;

/** Kerangka satu baris: seluruh barisnya membuka rincian. Laptop memakai kolom, ponsel dua baris teks. */
function PlanLine({ kind, title, mark, onOpen, context, value, line, closed = false, children }: {
  kind: string; title: string; mark: ReactNode; onOpen: (trigger: HTMLElement) => void;
  /** Keterangan di bawah nama (laptop). */ context: ReactNode; /** Nominal di kanan nama (ponsel). */ value: ReactNode; /** Baris kedua (ponsel). */ line: ReactNode; closed?: boolean; children: ReactNode;
}) {
  return <article className="list-row planning-row" data-row data-kind={kind} data-closed={closed || undefined}>
    {mark}
    <span className="list-copy">
      <span className="list-line">
        <button type="button" className="planning-row-trigger list-cut" title={title} aria-label={`Buka rincian: ${title}`} aria-haspopup="dialog" onClick={(event) => onOpen(event.currentTarget)}>{title}</button>
        <span className="phone-only">{value}</span>
      </span>
      <small className="list-cut wide-only" title={typeof context === "string" ? context : undefined}>{context}</small>
      <span className="planning-line phone-only">{line}</span>
    </span>
    {children}
  </article>;
}
const Caret = () => <CaretRight className="wide-only" size={ICON_SM} aria-hidden="true" />;

export function BudgetRow({ item, today, nonRoutineMinor = "0", rootId, onOpen }: {
  item: PlanningBudget; today: string; /** Bagian belanja yang ditandai "Tidak rutin". */ nonRoutineMinor?: string; /** Kategori utamanya, untuk ikon. */ rootId?: string; onOpen: Open<PlanningItem>;
}) {
  const money = (value: bigint | string) => formatMinor(value.toString(), item.currency, item.exponent);
  const used = percent(item.spentMinor, item.limitMinor), state = budgetAlertState(item.spentMinor, item.limitMinor);
  const tone: Tone = state === "over" ? "negative" : state === "near" ? "warning" : undefined;
  const left = BigInt(item.limitMinor) - BigInt(item.spentMinor), daily = safeDailyAllowance(item, today);
  const lastDay = periodEndToLastDay(item.periodEnd);
  const special = left < 0n && BigInt(nonRoutineMinor) > 0n ? `termasuk tidak rutin ${money(nonRoutineMinor)}` : "";
  const scope = [!item.isActive && "Diarsipkan", item.categoryName && item.categoryName !== item.title && `Kategori ${item.categoryName}`, rangeText(item.periodStart, lastDay, today)].filter(Boolean).join(" · ");
  const rest = <FinancialAmount value={left < 0n ? `Lebih ${money(-left)}` : money(left)} className={left < 0n ? "pnl-negative" : ""} />;
  const pace = today > lastDay ? "Periode selesai" : left <= 0n ? "Sudah terlampaui" : null;
  return <PlanLine kind="budget" title={item.title} closed={!item.isActive} onOpen={(trigger) => onOpen(item, trigger)}
    mark={item.categoryId ? <CategoryMark rootId={rootId ?? item.categoryId} /> : <Mark tint="planning"><ChartPieSlice size={ICON_SM} /></Mark>}
    context={special ? <>{scope} · <span className="list-warn">{special}</span></> : scope}
    value={rest} line={<><Meter {...used} tone={tone} /><small className="list-cut">{used.text}% · {special || pace || `${daily ?? "Rp0"} per hari`}</small></>}>
    <span className="planning-progress wide-only"><Meter {...used} tone={tone} /><small>{money(item.spentMinor)}<span className="planning-of"> dari {money(item.limitMinor)}</span> · {used.text}%</small></span>
    <Cell>{rest}{state === "near" && <small><Warn tone="warning">Hampir habis</Warn></small>}</Cell>
    <Cell>{pace || !daily ? <small>{pace}</small> : <FinancialAmount value={daily} />}</Cell>
    <Caret />
  </PlanLine>;
}

export function GoalRow({ item, today, onOpen }: { item: PlanningGoal; today: string; onOpen: Open<PlanningItem> }) {
  const money = (value: bigint | string) => formatMinor(value.toString(), item.currency, item.exponent);
  const saved = percent(item.progressMinor, item.targetMinor), left = BigInt(item.targetMinor) - BigInt(item.progressMinor);
  const by = item.targetOn ? dayText(item.targetOn, today) : "Tanpa tanggal", context = [!item.isActive && "Diarsipkan", item.labelName].filter(Boolean).join(" · ");
  const rest = left > 0n ? <FinancialAmount value={money(left)} /> : <small>Tercapai</small>;
  return <PlanLine kind="goal" title={item.title} closed={!item.isActive} mark={<Mark>{kindIcon("goal")}</Mark>} onOpen={(trigger) => onOpen(item, trigger)} context={context}
    value={<FinancialAmount value={money(item.targetMinor)} />} line={<><Meter {...saved} tone={undefined} /><small className="list-cut">{saved.text}%{item.targetOn && ` · ${by}`}</small></>}>
    <span className="planning-progress wide-only"><Meter {...saved} tone={undefined} /><small>{money(item.progressMinor)}<span className="planning-of"> dari {money(item.targetMinor)}</span> · {saved.text}%</small></span>
    <Cell>{rest}</Cell>
    <Cell><small>{by}</small></Cell>
    <Caret />
  </PlanLine>;
}

export function ReserveRow({ item, onOpen }: { item: PlanningReserve; onOpen: Open<PlanningItem> }) {
  const purpose = item.obligationName ? `Untuk ${item.obligationName}` : item.goalName ? `Untuk ${item.goalName}` : purposeNames[item.purpose];
  const amount = <FinancialAmount value={formatMinor(item.amountMinor, item.currency, item.exponent)} />, source = item.sourceAssetName ?? "Semua dana likuid";
  return <PlanLine kind="reserve" title={item.title} closed={!item.isActive} mark={<Mark>{kindIcon("reserve")}</Mark>} onOpen={(trigger) => onOpen(item, trigger)}
    context={[!item.isActive && "Dilepaskan", item.labelName].filter(Boolean).join(" · ")} value={amount} line={<small className="list-cut">Cadangan · {purpose}</small>}>
    <span className="list-cut wide-only" title={purpose}>{purpose}</span>
    <span className="list-cut wide-only" title={source}>{source}</span>
    <Cell>{amount}</Cell>
    <Caret />
  </PlanLine>;
}

const DueText = ({ dueOn, today }: { dueOn: string; today: string }) => { const { text, tone } = dueState(dueOn, today); return tone ? <Warn tone={tone}>{text}</Warn> : <>{text}</>; };

/** Satu kewajiban dari Rencana. */
export function ObligationRow({ item, today, onOpen, onSettle }: { item: PlanningObligation; today: string; onOpen: Open<PlanningItem>; onSettle: (item: PlanningItem) => void }) {
  const money = (value: string) => formatMinor(value, item.currency, item.exponent), amount = <FinancialAmount value={money(item.amountMinor)} />;
  const isOpen = item.status === "open", covered = BigInt(item.coveredMinor) > 0n;
  const context = [item.labelName, isCreditReminderNote(item.note) ? "Sudah termasuk tagihan kartu" : isOpen && covered && (BigInt(item.uncoveredMinor) > 0n ? `Tercakup cadangan ${money(item.coveredMinor)}` : "Sudah tercakup cadangan")].filter(Boolean).join(" · ");
  const closedOn = item.settledAt ?? item.cancelledAt, state = item.status === "settled" ? "Selesai" : "Dibatalkan";
  return <PlanLine kind="obligation" title={item.title} closed={!isOpen} mark={<Mark>{kindIcon("obligation")}</Mark>} onOpen={(trigger) => onOpen(item, trigger)} context={context} value={amount}
    line={<small className="planning-due">{dayText(item.dueOn, today)} · {isOpen ? <DueText dueOn={item.dueOn} today={today} /> : state}</small>}>
    <Cell copy><span>{dayText(item.dueOn, today)}</span><small>{isOpen ? <DueText dueOn={item.dueOn} today={today} /> : `${state}${closedOn ? ` ${fmtDay(closedOn.slice(0, 10))}` : ""}`}</small></Cell>
    <Cell>{amount}</Cell>
    <Cell>{isOpen && <button type="button" className="finance-secondary" aria-label={`Tandai selesai ${item.title}`} onClick={() => onSettle(item)}>Tandai selesai</button>}</Cell>
  </PlanLine>;
}

/** Tagihan kartu kredit dari halaman Kredit: hanya ditampilkan, tidak pernah disimpan atau dijumlahkan lagi sebagai kewajiban. */
export function CardBillRow({ bill, today, onOpen }: { bill: CardBill; today: string; onOpen: Open<CardBill> }) {
  const amount = <FinancialAmount value={formatMinor(bill.amountMinor, bill.currency, bill.exponent)} />;
  return <PlanLine kind="obligation" title={`Tagihan ${bill.name}`} mark={<Mark tint="credit"><CreditCard size={ICON_SM} /></Mark>} onOpen={(trigger) => onOpen(bill, trigger)} context="Dari Kredit" value={amount}
    line={<small className="planning-due">{dayText(bill.dueOn, today)} · <DueText dueOn={bill.dueOn} today={today} /></small>}>
    <Cell copy><span>{dayText(bill.dueOn, today)}</span><small><DueText dueOn={bill.dueOn} today={today} /></small></Cell>
    <Cell>{amount}</Cell>
    <Cell><PayBillButton assetId={bill.assetId} name={bill.name} exponent={bill.exponent} amountMinor={bill.amountMinor} dueIso={bill.dueOn} /></Cell>
  </PlanLine>;
}
