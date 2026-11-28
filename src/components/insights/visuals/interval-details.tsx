"use client";

import { useId } from "react";
import { compactAxisMoney, insightsCurrency, plotPercent, signedMoney } from "@/lib/analytics/presentation";
import { visualIntervalAxis, visualIntervalState } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { SectionHeading } from "../../shared/ui/section-heading";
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
                      <em className="u-pill" data-status={state}>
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
                    <em className="u-pill" data-status={state}>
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

export function InsightsCashflowSlide({ model }: { model: VisualTrendModel }) {
  const id = useId();
  const { report, currency, exponent, data, rows, mobile } = model;
  const curData = insightsCurrency(report, currency);
  const summary = curData.summary;

  let running = 0n;
  const series = rows.map((row) => {
    const net = BigInt(row.netMinor);
    running += net;
    return { ...row, netBig: net, cumBig: running };
  });
  const maxAbs = series.reduce((acc, item) => {
    const a = item.netBig < 0n ? -item.netBig : item.netBig;
    const b = item.cumBig < 0n ? -item.cumBig : item.cumBig;
    const peak = a > b ? a : b;
    return peak > acc ? peak : acc;
  }, 0n);

  const width = 340;
  const yZero = 96;
  const half = 56;
  const axisLeft = 68;
  const step = (width - axisLeft - 12) / Math.max(1, series.length);
  const poly = series
    .map((item, idx) => {
      const cx = axisLeft + step * (idx + 0.5);
      const ratio = maxAbs > 0n ? Number((item.cumBig * 1000n) / maxAbs) / 1000 : 0;
      const cy = Math.round((yZero - ratio * half) * 10) / 10;
      return `${cx},${cy}`;
    })
    .join(" ");

  const opIn = BigInt(summary?.incomeMinor ?? "0");
  const opOut = BigInt(clampSpendingMinor(summary?.spendingMinor ?? "0"));
  const invSell = BigInt(curData.flows?.saleProceedsMinor ?? "0");
  const invBuy = BigInt(curData.flows?.purchasePrincipalMinor ?? "0") + BigInt(curData.flows?.feesMinor ?? "0");
  const cashIn = opIn + invSell;
  const cashOut = opOut + invBuy;
  const cashNet = cashIn - cashOut;

  return (
    <>
      <SectionHeading title="Arus kas & akumulasi" helper="Surplus/defisit bersih & pergerakan kas kumulatif." />
      <div className="insight-legend">
        <span>
          <i className="insight-income-dot" />
          Surplus
        </span>
        <span>
          <i className="insight-spending-dot" />
          Defisit
        </span>
        <span>
          <i className="insight-cumulative-dot" />
          Kumulatif
        </span>
      </div>
      {maxAbs === 0n ? (
        <p className="insight-empty">Belum ada pergerakan arus kas bersih pada periode ini.</p>
      ) : (
        <svg className="insight-fit-chart" viewBox={`0 0 ${width} 192`} role="img" aria-labelledby={`${id}-cf-slide`}>
          <title id={`${id}-cf-slide`}>Grafik surplus, defisit, dan arus kas kumulatif pada periode terpilih.</title>
          <line x1={axisLeft} x2={width - 8} y1={yZero - half} y2={yZero - half} className="insight-gridline" />
          <line x1={axisLeft} x2={width - 8} y1={yZero} y2={yZero} className="insight-zero-line" />
          <line x1={axisLeft} x2={width - 8} y1={yZero + half} y2={yZero + half} className="insight-gridline" />
          <text x={axisLeft - 6} y={yZero - half + 4} textAnchor="end" className="insight-axis">
            +{compactAxisMoney(maxAbs, currency, exponent)}
          </text>
          <text x={axisLeft - 6} y={yZero + 4} textAnchor="end" className="insight-axis">
            {formatMinor(0n, currency, exponent)}
          </text>
          <text x={axisLeft - 6} y={yZero + half + 4} textAnchor="end" className="insight-axis">
            −{compactAxisMoney(maxAbs, currency, exponent)}
          </text>
          {series.map((item, idx) => {
            const cx = axisLeft + step * (idx + 0.5);
            const bw = Math.min(18, Math.max(7, step * 0.42));
            const absNet = item.netBig < 0n ? -item.netBig : item.netBig;
            const bh = (plotPercent(absNet, maxAbs) / 100) * half;
            const by = item.netBig >= 0n ? yZero - bh : yZero;
            const axisLabel = (() => {
              if (data.granularity === "year") {
                return visualIntervalAxis(item, false, "year").label;
              }
              if (mobile || width <= 360) {
                if (data.granularity === "month") {
                  return visualIntervalAxis(item, false, "month").label;
                }
                const day = Number(item.startDay.slice(8));
                const month = Number(item.startDay.slice(5, 7));
                if (step < 34 && idx % Math.ceil(34 / step) !== 0 && idx !== series.length - 1) {
                  return "";
                }
                return `${day}/${month}`;
              }
              return visualIntervalAxis(item, data.weekly, data.granularity).label;
            })();
            return (
              <g key={item.key}>
                <rect
                  x={cx - bw / 2}
                  y={by}
                  width={bw}
                  height={bh}
                  rx="2.5"
                  className={item.netBig >= 0n ? "insight-income-bar" : "insight-spending-bar"}
                />
                <text x={cx} y={yZero + half + 20} textAnchor="middle" className="insight-axis">
                  {axisLabel}
                </text>
              </g>
            );
          })}
          {series.length > 1 && <polyline points={poly} fill="none" className="insight-cumulative-line" />}
          {series.map((item, idx) => {
            const cx = axisLeft + step * (idx + 0.5);
            const ratio = Number((item.cumBig * 1000n) / maxAbs) / 1000;
            const cy = Math.round((yZero - ratio * half) * 10) / 10;
            return <circle key={`${item.key}-pt`} cx={cx} cy={cy} r="3" className="insight-cumulative-point" />;
          })}
        </svg>
      )}
      <dl className="insight-interval-values">
        <div>
          <dt>Kas masuk</dt>
          <dd className="insight-positive">
            <FinancialAmount as="span" value={formatMinor(cashIn, currency, exponent)} />
          </dd>
        </div>
        <div>
          <dt>Kas keluar</dt>
          <dd className="insight-negative">
            <FinancialAmount as="span" value={formatMinor(cashOut, currency, exponent)} />
          </dd>
        </div>
        <div>
          <dt>Arus kas bersih</dt>
          <dd className={cashNet < 0n ? "insight-negative" : "insight-positive"}>
            <FinancialAmount as="span" value={signedMoney(cashNet.toString(), currency, exponent)} />
          </dd>
        </div>
      </dl>
    </>
  );
}
