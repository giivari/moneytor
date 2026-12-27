"use client";

import type { ChargeReport, DimensionRow } from "@/lib/analytics/types";
import { feePartition, percentageLabel, plotPercent } from "@/lib/analytics/presentation";
import { compositionShares } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { clampCategoryRows, clampSpendingMinor } from "./helpers";

export function InsightsCategoryDetails({
  rows,
  charges = [],
  categoryParents = [],
  natures = [],
}: {
  rows: DimensionRow[];
  charges?: ChargeReport[];
  categoryParents?: DimensionRow[];
  natures?: DimensionRow[];
}) {
  const rawByKey = new Map(rows.map((r) => [r.key, r]));
  const shares = compositionShares(clampCategoryRows(rows), charges);
  const sorted = shares.rows;
  const first = sorted[0];
  const hasRefundedRows = rows.some((r) => BigInt(r.spendingMinor) < 0n || BigInt(r.refundCount ?? "0") > 0n);
  if (!first || (BigInt(shares.totalMinor) === 0n && !hasRefundedRows && categoryParents.length === 0 && natures.length === 0)) {
    return <p className="insight-empty">Belum ada belanja Expense untuk dikelompokkan menurut kategori.</p>;
  }
  const fees = feePartition(charges);
  const taxesMinor = charges
    .filter((c) => c.bucket === "tax")
    .reduce((sum, c) => sum + BigInt(c.amountMinor), 0n);
  const otherChargesMinor = charges
    .filter((c) => c.bucket === "other")
    .reduce((sum, c) => sum + BigInt(c.amountMinor), 0n);

  return (
    <>
      <div className={charges.length > 0 ? "u-subgrid" : undefined}>
        <div className="u-table-section">
          {charges.length > 0 && <h4 className="u-table-title">Rincian pos pengeluaran</h4>}
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Rincian kategori dan biaya">
              <thead>
                <tr>
                  <th scope="col">Pos pengeluaran</th>
                  <th scope="col">Nominal</th>
                  <th scope="col">Porsi</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => {
                  const isZero = BigInt(row.spendingMinor) === 0n;
                  const rawRow = rawByKey.get(row.key);
                  const rawSpendBig = rawRow ? BigInt(rawRow.spendingMinor) : 0n;
                  const refundCount = BigInt(rawRow?.refundCount ?? "0");
                  return (
                    <tr key={row.key}>
                      <th scope="row">
                        <strong>{row.name}</strong>
                        {row.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                        {row.badge && (
                          <em className="ui-chip" data-tone={row.badge === "Pajak" ? "warning" : "neutral"}>
                            {row.badge}
                          </em>
                        )}
                        {row.subtitle && <small className="u-cell-sub insight-entry-sub">{row.subtitle}</small>}
                        {rawRow && (rawSpendBig < 0n || refundCount > 0n) && (
                          <small className="u-cell-sub insight-entry-sub">
                            {refundCount > 0n ? `Refund ${rawRow.refundCount}x` : "Refund"}
                            {rawSpendBig < 0n
                              ? ` · Bersih ${formatMinor(rawRow.spendingMinor, row.currency, row.exponent)} (dibatasi ${formatMinor("0", row.currency, row.exponent)})`
                              : ""}
                          </small>
                        )}
                      </th>
                      <td data-label="Nominal" className={isZero ? "insight-zero-muted" : ""}>
                        <FinancialAmount as="span" value={formatMinor(row.spendingMinor, row.currency, row.exponent)} />
                      </td>
                      <td className="insight-zero-muted">{percentageLabel(row.shareBps)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {charges.length > 0 && (
          <div className="u-table-section">
            <h4 className="u-table-title">Rekapitulasi pokok &amp; biaya</h4>
            <div className="u-table-wrap">
              <table className="u-table" aria-label="Rekapitulasi pokok dan biaya">
                <thead>
                  <tr>
                    <th scope="col">Kelompok</th>
                    <th scope="col">Nominal</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Pokok kategori</th>
                    <td>
                      <FinancialAmount as="span" value={formatMinor(shares.principalTotalMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Administrasi / layanan</th>
                    <td className={BigInt(fees.serviceMinor) === 0n ? "insight-zero-muted" : ""}>
                      <FinancialAmount as="span" value={formatMinor(fees.serviceMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Biaya layanan pada Transfer</th>
                    <td className={BigInt(fees.transferMinor) === 0n ? "insight-zero-muted" : ""}>
                      <FinancialAmount as="span" value={formatMinor(fees.transferMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Pajak</th>
                    <td className={taxesMinor === 0n ? "insight-zero-muted" : ""}>
                      <FinancialAmount as="span" value={formatMinor(taxesMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Biaya lainnya</th>
                    <td className={otherChargesMinor === 0n ? "insight-zero-muted" : ""}>
                      <FinancialAmount as="span" value={formatMinor(otherChargesMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total pengeluaran</th>
                    <td>
                      <FinancialAmount as="span" value={formatMinor(shares.totalMinor, first.currency, first.exponent)} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>

      {(categoryParents.length > 0 || natures.length > 0) && (
        <div className="u-subgrid">
          {categoryParents.length > 0 && (
            <div className="u-table-section">
              <h4 className="u-table-title">Pengeluaran per induk kategori</h4>
              <div className="u-table-wrap">
                <table className="u-table" aria-label="Pengeluaran per induk kategori">
                  <thead>
                    <tr>
                      <th scope="col">Induk kategori</th>
                      <th scope="col">Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryParents.map((parent) => {
                      const rawSpend = BigInt(parent.spendingMinor);
                      const clamped = clampSpendingMinor(parent.spendingMinor);
                      const refCnt = BigInt(parent.refundCount ?? "0");
                      return (
                        <tr key={parent.key}>
                          <th scope="row">
                            <strong>{parent.name}</strong>
                            {parent.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                            <small className="u-cell-sub">
                              {parent.expenseCount}x pengeluaran
                              {(rawSpend < 0n || refCnt > 0n)
                                ? ` · ${refCnt > 0n ? `Refund ${parent.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · Bersih ${formatMinor(parent.spendingMinor, parent.currency, parent.exponent)} (dibatasi ${formatMinor("0", parent.currency, parent.exponent)})` : ""}`
                                : ""}
                            </small>
                          </th>
                          <td className={BigInt(clamped) === 0n ? "insight-zero-muted" : ""}>
                            <FinancialAmount as="span" value={formatMinor(clamped, parent.currency, parent.exponent)} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {natures.length > 0 && (
            <div className="u-table-section">
              <h4 className="u-table-title">Pengeluaran per sifat efektif</h4>
              <div className="u-table-wrap">
                <table className="u-table" aria-label="Pengeluaran per sifat efektif">
                  <thead>
                    <tr>
                      <th scope="col">Sifat efektif</th>
                      <th scope="col">Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {natures.map((nature) => {
                      const rawSpend = BigInt(nature.spendingMinor);
                      const clamped = clampSpendingMinor(nature.spendingMinor);
                      const refCnt = BigInt(nature.refundCount ?? "0");
                      return (
                        <tr key={nature.key}>
                          <th scope="row">
                            <strong>{nature.name}</strong>
                            <small className="u-cell-sub">
                              {nature.expenseCount}x pengeluaran
                              {(rawSpend < 0n || refCnt > 0n)
                                ? ` · ${refCnt > 0n ? `Refund ${nature.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · Bersih ${formatMinor(nature.spendingMinor, nature.currency, nature.exponent)} (dibatasi ${formatMinor("0", nature.currency, nature.exponent)})` : ""}`
                                : ""}
                            </small>
                          </th>
                          <td className={BigInt(clamped) === 0n ? "insight-zero-muted" : ""}>
                            <FinancialAmount as="span" value={formatMinor(clamped, nature.currency, nature.exponent)} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
      <p className="insight-note">
        Persentase dihitung dari total seluruh pengeluaran efektif. Biaya Transfer sudah termasuk dalam total belanja, bukan tambahan lagi. Pokok Transfer antar akun sendiri tidak termasuk.
      </p>
    </>
  );
}

export function InsightsCostBars({
  rows,
  currency,
  exponent,
}: {
  rows: { key: string; label: string; amount: string }[];
  currency: string;
  exponent: number;
}) {
  const maximum = rows.reduce((max, row) => (BigInt(row.amount) > max ? BigInt(row.amount) : max), 0n);
  if (maximum === 0n) return null;
  return (
    <ul className="insight-cost-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <div>
            <span>{row.label}</span>
            <FinancialAmount value={formatMinor(row.amount, currency, exponent)} />
          </div>
          <div className="insight-category-track" aria-hidden="true">
            <span style={{ width: `${plotPercent(row.amount, maximum)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
