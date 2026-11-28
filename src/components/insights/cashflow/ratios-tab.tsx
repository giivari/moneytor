"use client";

import type { CashflowMetrics, FinancialHealthRatios } from "@/lib/analytics/cashflow-metrics";
import type { FinancialMeasures } from "@/lib/analytics/types";
import { percentageLabel } from "@/lib/analytics/presentation";
import { FinancialAmount } from "../../shared/ui/financial-amount";

type RatiosTabProps = {
  summary: FinancialMeasures;
  metrics: CashflowMetrics;
  ratios: FinancialHealthRatios;
  daysElapsed: bigint;
  liquidMinor: bigint | null;
  totalAssetsMinor: bigint | null;
  creditDebtMinor: bigint;
  netWorthMinor: bigint | null;
  money: (val: string | bigint) => string;
};

export function RatiosTab({
  summary,
  metrics,
  ratios,
  daysElapsed,
  liquidMinor,
  totalAssetsMinor,
  creditDebtMinor,
  netWorthMinor,
  money,
}: RatiosTabProps) {
  const { opIncome, dailyBurnMinor, projectedMonthlyBurn, savingsRateBps, expenseRatioBps, expenseCount, avgExpenseMinor } =
    metrics;
  const { runwayDays, totalDebt, debtToIncomeBps, debtToLiquidBps, cashCoverageBps } = ratios;

  return (
    <div className="insight-tab-pane u-subgrid">
      <div className="u-table-section">
        <h4 className="u-table-title">Efisiensi &amp; laju pengeluaran</h4>
        <div className="u-table-wrap">
          <table className="u-table" aria-label="Indikator efisiensi dan laju pengeluaran">
            <thead>
              <tr>
                <th scope="col">Indikator</th>
                <th scope="col">Nilai</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  <strong>Rasio Tabungan (Savings Rate)</strong>
                  <small className="u-cell-sub">
                    {savingsRateBps === null
                      ? "Belum ada pemasukan periode ini"
                      : BigInt(savingsRateBps) >= 2000n
                        ? "Sehat (≥ 20% pemasukan tersimpan)"
                        : BigInt(savingsRateBps) >= 0n
                          ? "Positif (< 20% dari pemasukan)"
                          : "Pengeluaran melampaui pemasukan"}
                  </small>
                </th>
                <td
                  className={
                    savingsRateBps === null
                      ? "insight-zero-muted"
                      : BigInt(savingsRateBps) < 0n
                        ? "insight-negative"
                        : "insight-positive"
                  }
                >
                  {percentageLabel(savingsRateBps, true)}
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Rasio Belanja thd Pemasukan</strong>
                  <small className="u-cell-sub">Porsi pemasukan yang terpakai</small>
                </th>
                <td>{percentageLabel(expenseRatioBps)}</td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Rasio Beban Utang (Debt-to-Income / DTI)</strong>
                  <small className="u-cell-sub">
                    {totalDebt > 0n
                      ? opIncome > 0n
                        ? `Kewajiban kredit ${money(totalDebt)} thd pemasukan (Aman < 30%)`
                        : "Belum ada pemasukan periode ini"
                      : "Tidak ada kewajiban kredit aktif"}
                  </small>
                </th>
                <td
                  className={
                    debtToIncomeBps === null
                      ? "insight-zero-muted"
                      : debtToIncomeBps > 3000n
                        ? "insight-negative"
                        : "insight-positive"
                  }
                >
                  {debtToIncomeBps !== null ? percentageLabel(debtToIncomeBps.toString()) : "—"}
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Burn Rate Harian ({daysElapsed.toString()} hr)</strong>
                  <small className="u-cell-sub">
                    Estimasi 30 hari: <FinancialAmount as="span" value={money(projectedMonthlyBurn)} />
                  </small>
                </th>
                <td>
                  <FinancialAmount as="span" value={money(dailyBurnMinor)} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="u-table-section">
        <h4 className="u-table-title">Ketahanan &amp; posisi bersih</h4>
        <div className="u-table-wrap">
          <table className="u-table" aria-label="Indikator ketahanan dana dan posisi bersih">
            <thead>
              <tr>
                <th scope="col">Indikator</th>
                <th scope="col">Nilai</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  <strong>Rata-rata per Transaksi Belanja</strong>
                  <small className="u-cell-sub">{summary.expenseCount} transaksi pengeluaran</small>
                </th>
                <td className={expenseCount === 0n ? "insight-zero-muted" : ""}>
                  {expenseCount > 0n ? <FinancialAmount as="span" value={money(avgExpenseMinor)} /> : "—"}
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Rasio Utang thd Dana Kas Likuid</strong>
                  <small className="u-cell-sub">
                    {totalDebt > 0n
                      ? liquidMinor !== null && liquidMinor > 0n
                        ? `Kas likuid ${money(liquidMinor)} menutup ${percentageLabel(cashCoverageBps?.toString() ?? "0")} utang`
                        : "Saldo kas likuid belum tersedia"
                      : "Bebas utang kredit"}
                  </small>
                </th>
                <td
                  className={
                    debtToLiquidBps === null
                      ? "insight-zero-muted"
                      : debtToLiquidBps > 10000n
                        ? "insight-negative"
                        : "insight-positive"
                  }
                >
                  {debtToLiquidBps !== null ? percentageLabel(debtToLiquidBps.toString()) : "—"}
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Ketahanan Dana Likuid (Runway)</strong>
                  <small className="u-cell-sub">
                    {liquidMinor !== null ? `Dari dana likuid ${money(liquidMinor)}` : "Data saldo likuid belum tersedia"}
                  </small>
                </th>
                <td>
                  {runwayDays !== null
                    ? runwayDays >= 60n
                      ? `${(runwayDays / 30n).toString()} bln ${(runwayDays % 30n).toString()} hr`
                      : `${runwayDays.toString()} hari`
                    : liquidMinor !== null && dailyBurnMinor === 0n && liquidMinor > 0n
                      ? "Stabil"
                      : "—"}
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Kekayaan Bersih Diketahui</strong>
                  <small className="u-cell-sub">
                    {totalAssetsMinor !== null
                      ? creditDebtMinor > 0n
                        ? `Aset ${money(totalAssetsMinor)} − kewajiban kredit ${money(creditDebtMinor)}`
                        : `Total aset ${money(totalAssetsMinor)}`
                      : "Snapshot aset belum tersedia"}
                  </small>
                </th>
                <td className={netWorthMinor !== null && netWorthMinor < 0n ? "insight-negative" : ""}>
                  {netWorthMinor !== null ? <FinancialAmount as="span" value={money(netWorthMinor)} /> : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
