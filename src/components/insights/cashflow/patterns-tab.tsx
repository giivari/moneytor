"use client";

import type { insightsCurrency } from "@/lib/analytics/presentation";
import { percentageLabel, plotPercent, ROUTINE_ONLY } from "@/lib/analytics/presentation";
import { incomeShares } from "@/lib/analytics/visuals";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { clampSpendingMinor } from "../insights-visuals";

const weekdayNames: Record<string, string> = {
  "1": "Senin",
  "2": "Selasa",
  "3": "Rabu",
  "4": "Kamis",
  "5": "Jumat",
  "6": "Sabtu",
  "7": "Minggu",
};

type CurrencyInsightsData = ReturnType<typeof insightsCurrency>;

type PatternsTabProps = {
  weekdays: CurrencyInsightsData["weekdays"];
  incomeCategories: CurrencyInsightsData["incomeCategories"];
  opIncome: bigint;
  routineOnly: boolean;
  money: (val: string | bigint) => string;
};

export function PatternsTab({ weekdays, incomeCategories, opIncome, routineOnly, money }: PatternsTabProps) {
  const only = routineOnly ? `, ${ROUTINE_ONLY}` : "";
  const incomeBreakdown = incomeShares(incomeCategories)
    .rows.filter((row) => BigInt(row.incomeMinor) > 0n)
    .sort((a, b) =>
      BigInt(a.incomeMinor) === BigInt(b.incomeMinor)
        ? a.name.localeCompare(b.name)
        : BigInt(a.incomeMinor) > BigInt(b.incomeMinor)
          ? -1
          : 1,
    );

  const weekdayMap = new Map(weekdays.map((row) => [row.key, row]));
  const fullWeekdays = ["1", "2", "3", "4", "5", "6", "7"].map((iso) => {
    const found = weekdayMap.get(iso);
    const rawSpend = found?.spendingMinor ?? "0";
    return {
      key: iso,
      name: weekdayNames[iso],
      rawSpendingMinor: rawSpend,
      spendingMinor: clampSpendingMinor(rawSpend),
      expenseCount: found?.expenseCount ?? "0",
      refundCount: found?.refundCount ?? "0",
    };
  });
  const maxWeekdaySpend = fullWeekdays.reduce(
    (max, item) => (BigInt(item.spendingMinor) > max ? BigInt(item.spendingMinor) : max),
    0n,
  );
  const peakWeekday =
    maxWeekdaySpend > 0n
      ? fullWeekdays.find((item) => BigInt(item.spendingMinor) === maxWeekdaySpend) ?? null
      : null;

  return (
    <div className="insight-tab-pane u-subgrid">
      <div className="u-table-section">
        <h4 className="u-table-title">Pola belanja menurut hari{only}</h4>
        {maxWeekdaySpend === 0n ? (
          <p className="insight-empty">Belum ada pengeluaran pada periode ini.</p>
        ) : (
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Pola belanja menurut hari">
              <thead>
                <tr>
                  <th scope="col">Hari</th>
                  <th scope="col">Transaksi</th>
                  <th scope="col">Proporsi</th>
                  <th scope="col">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {fullWeekdays.map((day) => {
                  const isZero = BigInt(day.spendingMinor) === 0n;
                  const isPeak = peakWeekday?.key === day.key;
                  return (
                    <tr key={day.key}>
                      <th scope="row">
                        <strong>{day.name}</strong>
                        {isPeak && (
                          <em className="ui-chip" data-tone="info">
                            Tertinggi
                          </em>
                        )}
                      </th>
                      <td data-label="Transaksi" className="insight-zero-muted">{day.expenseCount}x</td>
                      <td>
                        <span className="u-inline-bar" aria-hidden="true">
                          <span
                            data-tone={isPeak ? "negative" : undefined}
                            style={{ width: `${plotPercent(day.spendingMinor, maxWeekdaySpend)}%` }}
                          />
                        </span>
                      </td>
                      <td className={isZero ? "insight-zero-muted" : ""}>
                        <FinancialAmount as="span" value={money(day.spendingMinor)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="u-table-section">
        <h4 className="u-table-title">Sumber pemasukan{only}</h4>
        {opIncome === 0n || incomeBreakdown.length === 0 ? (
          <p className="insight-empty">Belum ada pemasukan tercatat pada periode ini.</p>
        ) : (
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Sumber pemasukan">
              <thead>
                <tr>
                  <th scope="col">Kategori</th>
                  <th scope="col">Transaksi</th>
                  <th scope="col">Porsi</th>
                  <th scope="col">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {incomeBreakdown.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      <strong>{row.name}</strong>
                      {row.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                    </th>
                    <td data-label="Transaksi" className="insight-zero-muted">{row.incomeCount}x</td>
                    <td data-label="Porsi" className="insight-zero-muted">{percentageLabel(row.shareBps)}</td>
                    <td className="insight-positive">
                      <FinancialAmount as="span" value={money(row.incomeMinor)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
