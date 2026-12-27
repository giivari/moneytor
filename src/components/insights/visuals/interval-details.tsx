"use client";

import { signedMoney } from "@/lib/analytics/presentation";
import { visualIntervalState } from "@/lib/analytics/visuals";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { clampSpendingMinor, intervalRefundCount } from "./helpers";
import type { VisualTrendModel } from "./use-visual-trend";

export function InsightsIntervalDetails({ model }: { model: VisualTrendModel }) {
  const all = model.data.fullIntervals;
  const activeRows = all.filter(
    (row) =>
      BigInt(row.incomeMinor) !== 0n ||
      BigInt(row.spendingMinor) !== 0n ||
      BigInt(row.activityCount) > 0n,
  );
  const hiddenCount = all.length - activeRows.length;
  if (activeRows.length === 0) {
    return <p className="insight-empty">Belum ada transaksi tercatat pada interval di periode ini.</p>;
  }

  if (model.mobile) {
    return (
      <div className="insight-interval-list-wrap">
        <div className="u-table-wrap" tabIndex={0} role="region" aria-label="Tabel rincian per interval">
          <table className="u-table insight-interval-table">
            <caption>Pemasukan, belanja, dan net operasional ({model.currency})</caption>
            <thead>
              <tr>
                <th scope="col">Interval</th>
                <th scope="col">Net operasional</th>
              </tr>
            </thead>
            <tbody>
              {activeRows.map((row) => {
                const net = BigInt(row.netMinor);
                const exp = BigInt(row.spendingMinor);
                const clampedExp = clampSpendingMinor(row.spendingMinor);
                const refundCount = intervalRefundCount(row, model.report, model.currency, model.data.granularity);
                const state = visualIntervalState(row, model.report);
                return (
                  <tr key={row.key}>
                    <th scope="row">
                      <strong>{row.label}</strong>
                      <em className="ui-chip" data-tone={state === "Berjalan" ? "warning" : "neutral"}>
                        {state}
                      </em>
                      <small className="u-cell-sub">
                        Masuk {model.money(row.incomeMinor)} · Belanja {model.money(clampedExp)}
                        {(exp < 0n || refundCount > 0n)
                          ? ` · ${refundCount > 0n ? `Refund ${refundCount.toString()}x` : "Refund"}${exp < 0n ? ` (bersih ${model.money(row.spendingMinor)})` : ""}`
                          : ""}
                      </small>
                    </th>
                    <td className={net < 0n ? "insight-negative" : net > 0n ? "insight-positive" : "insight-zero-muted"}>
                      <FinancialAmount
                        as="span"
                        value={signedMoney(row.netMinor, model.currency, model.exponent)}
                        className="insight-money"
                      />
                      <small className="u-cell-sub">Net</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hiddenCount > 0 && (
          <p className="insight-note">{hiddenCount} interval tanpa transaksi disembunyikan agar tetap ringkas.</p>
        )}
      </div>
    );
  }

  return (
    <div className="insight-interval-list-wrap">
      <div className="u-table-wrap insight-chart-scroll" tabIndex={0} role="region" aria-label="Tabel rincian per interval">
        <table className="u-table insight-interval-table">
          <caption>Pemasukan, belanja, dan net operasional ({model.currency})</caption>
          <thead>
            <tr>
              <th scope="col">Interval</th>
              <th scope="col">Pemasukan</th>
              <th scope="col">Belanja</th>
              <th scope="col">Net</th>
            </tr>
          </thead>
          <tbody>
            {activeRows.map((row) => {
              const inc = BigInt(row.incomeMinor);
              const exp = BigInt(row.spendingMinor);
              const clampedExp = clampSpendingMinor(row.spendingMinor);
              const refundCount = intervalRefundCount(row, model.report, model.currency, model.data.granularity);
              const net = BigInt(row.netMinor);
              const state = visualIntervalState(row, model.report);
              return (
                <tr key={row.key}>
                  <th scope="row">
                    <strong>{row.label}</strong>
                    <em className="ui-chip" data-tone={state === "Berjalan" ? "warning" : "neutral"}>
                      {state}
                    </em>
                  </th>
                  <td className={inc === 0n ? "insight-zero-muted" : "insight-positive"}>
                    {model.money(row.incomeMinor)}
                  </td>
                  <td className={BigInt(clampedExp) === 0n ? "insight-zero-muted" : "insight-negative"}>
                    {model.money(clampedExp)}
                    {(exp < 0n || refundCount > 0n) && (
                      <small className="u-cell-sub">
                        {refundCount > 0n ? `Refund ${refundCount.toString()}x` : "Refund"}
                        {exp < 0n ? ` · Bersih ${model.money(row.spendingMinor)}` : ""}
                      </small>
                    )}
                  </td>
                  <td className={net < 0n ? "insight-negative" : net > 0n ? "insight-positive" : "insight-zero-muted"}>
                    {signedMoney(row.netMinor, model.currency, model.exponent)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hiddenCount > 0 && (
        <p className="insight-note">{hiddenCount} interval tanpa transaksi disembunyikan agar tetap ringkas.</p>
      )}
    </div>
  );
}
