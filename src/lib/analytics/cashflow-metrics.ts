import type { AnalyticsReport, FinancialMeasures, InvestmentFlows } from "./types";

export function elapsedDaysInPeriod(report: Pick<AnalyticsReport, "period" | "generatedAt">): bigint {
  const dayMs = 86400000;
  const start = Date.parse(`${report.period.startDay}T00:00:00Z`);
  const end = Date.parse(`${report.period.endDayExclusive}T00:00:00Z`);
  if (report.period.partial) {
    const genDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(report.generatedAt));
    const genNext = Date.parse(`${genDay}T00:00:00Z`) + dayMs;
    const bounded = Math.max(start + dayMs, Math.min(end, genNext));
    return BigInt(Math.max(1, Math.round((bounded - start) / dayMs)));
  }
  return BigInt(Math.max(1, Math.round((end - start) / dayMs)));
}

export type CashflowMetricsInput = Readonly<{
  summary: Pick<FinancialMeasures, "incomeMinor" | "spendingMinor" | "transferFeesMinor" | "expenseCount">;
  flows?: Pick<InvestmentFlows, "purchasePrincipalMinor" | "saleProceedsMinor" | "feesMinor">;
  daysElapsed: bigint;
}>;

export type CashflowMetrics = Readonly<{
  opIncome: bigint;
  /** Unclamped net spending (may be negative when refunds exceed expenses). */
  rawOpSpending: bigint;
  /** Display-only spending floored at 0 (per docs/FRONTEND.md). */
  displayOpSpending: bigint;
  transferFeesMinor: bigint;
  invBuy: bigint;
  invSell: bigint;
  invFees: bigint;
  totalInflow: bigint;
  /** Display-only outflow using clamped spending. */
  totalOutflow: bigint;
  /** True net cashflow using unclamped rawOpSpending so net refunds are never dropped. */
  netCashFlow: bigint;
  dailyBurnMinor: bigint;
  projectedMonthlyBurn: bigint;
  /** Uses unclamped rawOpSpending so surplus from net refunds reconciles with summary.netMinor. */
  savingsRateBps: string | null;
  /** Display ratio of spending to income (floored at 0 when net spending is negative). */
  expenseRatioBps: string | null;
  expenseCount: bigint;
  /** Non-negative average per expense activity excluding transfer fees. */
  avgExpenseMinor: bigint;
}>;

export function computeCashflowMetrics(input: CashflowMetricsInput): CashflowMetrics {
  const opIncome = BigInt(input.summary.incomeMinor);
  const rawOpSpending = BigInt(input.summary.spendingMinor);
  const displayOpSpending = rawOpSpending < 0n ? 0n : rawOpSpending;
  const transferFeesMinor = BigInt(input.summary.transferFeesMinor);
  const invBuy = BigInt(input.flows?.purchasePrincipalMinor ?? "0");
  const invSell = BigInt(input.flows?.saleProceedsMinor ?? "0");
  const invFees = BigInt(input.flows?.feesMinor ?? "0");

  const totalInflow = opIncome + invSell;
  const totalOutflow = displayOpSpending + invBuy + invFees;
  const netCashFlow = opIncome - rawOpSpending + invSell - invBuy - invFees;

  const safeDays = input.daysElapsed > 0n ? input.daysElapsed : 1n;
  const dailyBurnMinor = displayOpSpending / safeDays;
  const projectedMonthlyBurn = dailyBurnMinor * 30n;
  const savingsRateBps = opIncome > 0n ? (((opIncome - rawOpSpending) * 10000n) / opIncome).toString() : null;
  const expenseRatioBps = opIncome > 0n ? ((displayOpSpending * 10000n) / opIncome).toString() : null;

  const expenseCount = BigInt(input.summary.expenseCount);
  const nonTransferSpending = rawOpSpending - transferFeesMinor;
  const avgExpenseMinor = expenseCount > 0n && nonTransferSpending > 0n ? nonTransferSpending / expenseCount : 0n;

  return {
    opIncome,
    rawOpSpending,
    displayOpSpending,
    transferFeesMinor,
    invBuy,
    invSell,
    invFees,
    totalInflow,
    totalOutflow,
    netCashFlow,
    dailyBurnMinor,
    projectedMonthlyBurn,
    savingsRateBps,
    expenseRatioBps,
    expenseCount,
    avgExpenseMinor,
  };
}

export type FinancialHealthRatios = Readonly<{
  runwayDays: bigint | null;
  totalDebt: bigint;
  debtToIncomeBps: bigint | null;
  debtToLiquidBps: bigint | null;
  cashCoverageBps: bigint | null;
}>;

export function computeFinancialHealthRatios(input: {
  opIncome: bigint;
  dailyBurnMinor: bigint;
  liquidMinor: bigint | null;
  totalCreditUnpaid: bigint;
  currentCycleBills: bigint;
  nextCycleBills: bigint;
}): FinancialHealthRatios {
  const { opIncome, dailyBurnMinor, liquidMinor, totalCreditUnpaid, currentCycleBills, nextCycleBills } = input;
  const runwayDays =
    liquidMinor !== null && liquidMinor > 0n && dailyBurnMinor > 0n ? liquidMinor / dailyBurnMinor : null;
  const totalDebt = totalCreditUnpaid > 0n ? totalCreditUnpaid : currentCycleBills + nextCycleBills;
  const debtToIncomeBps =
    opIncome > 0n && totalDebt > 0n
      ? (totalDebt * 10000n) / opIncome
      : totalDebt === 0n && opIncome > 0n
        ? 0n
        : null;
  const debtToLiquidBps =
    liquidMinor !== null && liquidMinor > 0n && totalDebt > 0n
      ? (totalDebt * 10000n) / liquidMinor
      : totalDebt === 0n && liquidMinor !== null
        ? 0n
        : null;
  const cashCoverageBps =
    totalDebt > 0n && liquidMinor !== null && liquidMinor > 0n
      ? (liquidMinor * 10000n) / totalDebt
      : null;
  return { runwayDays, totalDebt, debtToIncomeBps, debtToLiquidBps, cashCoverageBps };
}

export type ReconciliationBridgeMetrics = Readonly<{
  incomeMinor: bigint;
  spendingMinor: bigint;
  netMinor: bigint;
  transferPrincipal: bigint;
  debtBorrowed: bigint;
  debtRepaid: bigint;
  invBuy: bigint;
  invSell: bigint;
  invFees: bigint;
  totalKasKeluarBruto: bigint;
  totalKasMasukBruto: bigint;
  selisihKasRekening: bigint;
}>;

export function computeReconciliationBridge(
  summary: Pick<FinancialMeasures, "incomeMinor" | "spendingMinor" | "netMinor" | "transferPrincipalMinor" | "debtBorrowedMinor" | "debtRepaidMinor">,
  flows?: Pick<InvestmentFlows, "purchasePrincipalMinor" | "saleProceedsMinor" | "feesMinor">,
): ReconciliationBridgeMetrics {
  const incomeMinor = BigInt(summary.incomeMinor);
  const spendingMinor = BigInt(summary.spendingMinor);
  const netMinor = BigInt(summary.netMinor);
  const transferPrincipal = BigInt(summary.transferPrincipalMinor);
  const debtBorrowed = BigInt(summary.debtBorrowedMinor ?? "0");
  const debtRepaid = BigInt(summary.debtRepaidMinor ?? "0");
  const invBuy = BigInt(flows?.purchasePrincipalMinor ?? "0");
  const invSell = BigInt(flows?.saleProceedsMinor ?? "0");
  const invFees = BigInt(flows?.feesMinor ?? "0");
  const totalKasKeluarBruto = spendingMinor + transferPrincipal + debtRepaid + invBuy + invFees;
  const totalKasMasukBruto = incomeMinor + transferPrincipal + debtBorrowed + invSell;
  const selisihKasRekening = totalKasMasukBruto - totalKasKeluarBruto;
  return {
    incomeMinor,
    spendingMinor,
    netMinor,
    transferPrincipal,
    debtBorrowed,
    debtRepaid,
    invBuy,
    invSell,
    invFees,
    totalKasKeluarBruto,
    totalKasMasukBruto,
    selisihKasRekening,
  };
}
