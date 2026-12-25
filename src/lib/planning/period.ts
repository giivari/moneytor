import { horizonDay } from "../domain/planning.ts";

/**
 * A budget stores `periodEnd` as an exclusive bound: the first day that no longer counts. People think in the last day
 * that does count, so forms, lists and exports show that day and convert only here. Never widen the bound with "+ 1" in a query.
 */
export type BudgetPeriodForm = { periodStart: string; lastDay: string };

export function periodEndToLastDay(periodEnd: string): string {
  return horizonDay(periodEnd, -1);
}

export function lastDayToPeriodEnd(lastDay: string): string {
  return horizonDay(lastDay, 1);
}

/** Opens the form with the stored period, or with the whole current month for a new budget. */
export function budgetPeriodForm(initial: { periodStart: string; periodEnd: string } | undefined, today: string): BudgetPeriodForm {
  if (initial) return { periodStart: initial.periodStart, lastDay: periodEndToLastDay(initial.periodEnd) };
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonthStart = `${horizonDay(monthStart, 32).slice(0, 7)}-01`;
  return { periodStart: monthStart, lastDay: periodEndToLastDay(nextMonthStart) };
}

/** The stored period for what the owner filled in; saving an untouched form returns exactly what was stored. */
export function budgetPeriodRequest(form: BudgetPeriodForm): { periodStart: string; periodEnd: string } {
  if (!form.periodStart || !form.lastDay) throw new Error("Isi hari mulai dan hari terakhir.");
  if (form.lastDay < form.periodStart) throw new Error("Hari terakhir tidak boleh sebelum hari mulai.");
  return { periodStart: form.periodStart, periodEnd: lastDayToPeriodEnd(form.lastDay) };
}
