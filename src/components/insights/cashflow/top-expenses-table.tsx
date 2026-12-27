"use client";

import type { AnalyticsExpenseItem } from "@/lib/analytics/types";
import { activityNote } from "@/lib/finance/activity-title";
import { AppLink } from "../../shared/layout/app-link";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { clampSpendingMinor } from "../insights-visuals";
import { SectionHeading } from "../../shared/ui/section-heading";

function renderExpenseTable(
  items: AnalyticsExpenseItem[],
  startIndex: number,
  money: (val: string | bigint) => string,
  ariaLabel: string,
) {
  return (
    <div className="u-table-wrap">
      <table className="u-table u-table--pair" aria-label={ariaLabel}>
        <thead>
          <tr>
            <th scope="col">Transaksi</th>
            <th scope="col">Nominal</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => {
            const shortDate = new Date(item.occurredAt).toLocaleDateString("id-ID", {
              timeZone: "Asia/Jakarta",
              day: "numeric",
              month: "short",
            });
            const name = activityNote(item.note) || item.categoryName || "Pengeluaran", context = `${item.categoryName ?? "Tanpa kategori"} · ${item.sourceName} · ${shortDate}`;
            return (
              <tr key={item.id}>
                <th scope="row" title={`${name}\n${context}`}>
                  <span className="insight-rank-num">{startIndex + idx}.</span>
                  <strong>{name}</strong>
                  {item.isCreditSource && (
                    <em className="ui-chip" data-tone="info">
                      Kredit
                    </em>
                  )}
                  {item.nonRoutine && <em className="ui-chip" data-tone="neutral">Tidak rutin</em>}
                  <small className="u-cell-sub">
                    {context}
                  </small>
                </th>
                <td className="insight-negative">
                  <FinancialAmount as="span" value={money(item.spendingMinor)} />
                  {item.refundedMinor && BigInt(item.refundedMinor) > 0n && (
                    <small className="u-cell-sub">
                      Refund −{money(item.refundedMinor)} · Bersih {money(clampSpendingMinor(item.netMinor ?? item.spendingMinor))}
                    </small>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type TopExpensesTableProps = {
  expenseItems: AnalyticsExpenseItem[];
  mobile: boolean;
  money: (val: string | bigint) => string;
};

export function TopExpensesTable({ expenseItems, mobile, money }: TopExpensesTableProps) {
  const sortedExpenses = [...expenseItems].sort((a, b) => {
    const diff = BigInt(b.spendingMinor) - BigInt(a.spendingMinor);
    return diff !== 0n ? (diff > 0n ? 1 : -1) : b.occurredAt.localeCompare(a.occurredAt);
  });
  const topLimit = 5;
  const visibleTopExpenses = sortedExpenses.slice(0, topLimit);
  if (visibleTopExpenses.length === 0) return null;

  const extraTopExpenses = mobile ? [] : sortedExpenses.slice(topLimit, 12);
  const uncategorizedCount = expenseItems.filter((item) => item.categoryId === null).length;

  return (
    <section className="surface insight-panel insight-top-expenses-card" aria-label="Pengeluaran terbesar">
      <SectionHeading
        title="Pengeluaran terbesar"
        helper={`Urutan transaksi pengeluaran tertinggi pada periode ini (${sortedExpenses.length} transaksi).`}
      />
      {renderExpenseTable(visibleTopExpenses, 1, money, "Pengeluaran terbesar")}

      {extraTopExpenses.length > 0 && (
        <details className="insight-inline-detail">
          <summary>
            Lihat urutan {topLimit + 1}–{topLimit + extraTopExpenses.length}
          </summary>
          {renderExpenseTable(extraTopExpenses, topLimit + 1, money, "Pengeluaran terbesar lanjutan")}
        </details>
      )}

      <p className="insight-note insight-top-footer">
        {uncategorizedCount > 0 ? (
          <>
            Ada {uncategorizedCount} pengeluaran tanpa kategori ·{" "}
            <AppLink href="/transactions?kind=expense">Ubah detail di Transaksi →</AppLink>
          </>
        ) : (
          <>
            Semua transaksi memiliki kategori ·{" "}
            <AppLink href="/transactions?kind=expense">Lihat semuanya di Transaksi →</AppLink>
          </>
        )}
      </p>
    </section>
  );
}
