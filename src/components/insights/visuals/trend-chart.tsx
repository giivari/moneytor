"use client";

import { inclusiveEndDay, plotPercent } from "@/lib/analytics/presentation";
import { visualIntervalAxis, visualIntervalState } from "@/lib/analytics/visuals";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { SectionHeading } from "../../shared/ui/section-heading";
import { clampSpendingMinor } from "./helpers";
import { InsightsIntervalDetails } from "./interval-details";
import { useInsightsVisualTrend, type VisualTrendModel, type VisualTrendProps } from "./use-visual-trend";

export function InsightsVisualTrend(props: VisualTrendProps) {
  return renderTrendSummary(useInsightsVisualTrend(props), !props.dashboard, props.dashboard);
}

export function InsightsTrendSummary({ model, inlineDetails = false }: { model: VisualTrendModel; inlineDetails?: boolean }) {
  return renderTrendSummary(model, inlineDetails);
}

function renderTrendSummary(model: VisualTrendModel, inlineDetails: boolean, dashboard = false) {
  const {
    report, hydrated, mobile, viewport, data, rows, active, id, select,
    maximum, scale, tickLabels, containerRef, width, height, top, bottom, plotHeight, axisLeft, plotRight, step, money,
  } = model;
  if (!active) return <p className="insight-empty">Belum ada interval untuk mata uang ini.</p>;
  const helperCopy =
    data.granularity === "day"
      ? "Per hari · Tanggal kalender Asia/Jakarta dalam periode terpilih."
      : data.weekly
        ? "Per minggu · Senin–Minggu, dipotong batas periode."
        : data.granularity === "year"
          ? "Per tahun · Akumulasi tahun kalender dalam periode terpilih."
          : "Per bulan · Transaksi tercatat dalam periode terpilih.";
  const granWord =
    data.granularity === "day" ? "harian" : data.weekly ? "mingguan" : data.granularity === "year" ? "tahunan" : "bulanan";
  const detailWord =
    data.weekly ? "minggu" : data.granularity === "day" ? "hari" : data.granularity === "year" ? "tahun" : "bulan";

  const legend = (
    <div className="insight-legend">
      <span>
        <i className="insight-income-dot" />
        Pemasukan
      </span>
      <span>
        <i className="insight-spending-dot" />
        Belanja
      </span>
    </div>
  );

  const chartSvg = (
    <svg
      className="insight-fit-chart"
      data-pending={dashboard && !hydrated ? "true" : undefined}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-labelledby={`${id}-title`}
    >
      <title id={`${id}-title`}>{`Pemasukan dan belanja ${granWord}; skala dari nol, angka tepat melalui pilihan interval.`}</title>
      {scale.ticks.map((tick, idx) => {
        const y =
          scale.ceiling === 0n
            ? bottom
            : Math.round((bottom - (plotPercent(tick, scale.ceiling) / 100) * plotHeight) * 10) / 10;
        return (
          <g key={tick.toString()}>
            <line
              x1={axisLeft}
              x2={plotRight}
              y1={y}
              y2={y}
              className={tick === 0n ? "insight-gridline insight-gridline--zero" : "insight-gridline"}
            />
            <text
              x={axisLeft - 8}
              y={y + 4}
              textAnchor="end"
              className="insight-axis insight-axis--value"
              data-privacy-exempt="true"
            >
              {tickLabels[idx]}
            </text>
            <text x={axisLeft - 8} y={y + 4} textAnchor="end" className="insight-axis insight-axis--mask" aria-hidden="true">
              •••
            </text>
          </g>
        );
      })}
      {rows.map((row, index) => {
        const x = axisLeft + step * (index + 0.5);
        const size = dashboard ? Math.min(20, Math.max(6, step * 0.24)) : Math.min(18, step * 0.3);
        const barGap = dashboard && step >= 60 ? 3 : 2;
        const income = (plotPercent(row.incomeMinor, scale.ceiling) / 100) * plotHeight;
        const clampedSpend = clampSpendingMinor(row.spendingMinor);
        const spending = (plotPercent(clampedSpend, scale.ceiling) / 100) * plotHeight;
        const label = `${row.label}, ${visualIntervalState(row, report)}: pemasukan ${money(row.incomeMinor)}, belanja ${money(clampedSpend)}${BigInt(row.spendingMinor) < 0n ? ` (bersih ${money(row.spendingMinor)})` : ""}, net ${money(row.netMinor)}`;
        const isCompact = mobile || dashboard;
        const axisLabel = (() => {
          if (data.granularity === "year") {
            return visualIntervalAxis(row, false, "year").label;
          }
          if (isCompact) {
            if (data.granularity === "month") {
              return visualIntervalAxis(row, false, "month").label;
            }
            const day = Number(row.startDay.slice(8));
            const month = Number(row.startDay.slice(5, 7));
            if (step < 34 && index % Math.ceil(34 / step) !== 0 && index !== rows.length - 1) {
              return "";
            }
            return `${day}/${month}`;
          }
          if (data.weekly || data.granularity === "day") {
            return `${Number(row.startDay.slice(8))}/${Number(row.startDay.slice(5, 7))}`;
          }
          return (
            row.startDay.slice(5, 7) +
            (data.grouped ? `–${inclusiveEndDay(row.endDayExclusive).slice(5, 7)}` : "")
          );
        })();
        const hitTop = Math.max(4, top - 4);
        return (
          <g
            className="insight-month"
            key={row.key}
            role="button"
            tabIndex={0}
            aria-label={label}
            aria-pressed={row.key === active.key}
            onClick={() => select(row.key)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                select(row.key);
              }
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                event.stopPropagation();
                const next = Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowRight" ? 1 : -1)));
                select(rows[next].key);
                event.currentTarget.parentElement
                  ?.querySelectorAll<SVGElement>('[role="button"]')
                  [next]?.focus({ preventScroll: true });
              }
            }}
          >
            <title>{label}</title>
            <rect className="insight-chart-hit" x={x - step * 0.46} y={hitTop} width={step * 0.92} height={bottom - hitTop + 2} rx="4" />
            <rect className="insight-income-bar" x={x - size - barGap} y={bottom - income} width={size} height={income} rx="2" />
            <rect className="insight-spending-bar" x={x + barGap} y={bottom - spending} width={size} height={spending} rx="2" />
            {income === 0 && spending === 0 && (
              <rect className="insight-zero-marker" x={x - size - barGap} y={bottom - 2} width={size * 2 + barGap * 2} height={2} rx="1" />
            )}
            <text className="insight-axis" textAnchor="middle" x={x} y={bottom + (dashboard ? (viewport ? 18 : 20) : 22)}>
              {axisLabel}
            </text>
            {mobile && data.granularity === "month" && (
              <text className="insight-axis insight-axis-year" textAnchor="middle" x={x} y="220">
                {visualIntervalAxis(row, false).year}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );

  return (
    <>
      <SectionHeading title="Pemasukan & belanja" helper={helperCopy} />
      {dashboard ? (
        <div className="home-chart-bar">
          {legend}
          <span className="home-chart-period" aria-live="polite">
            {active.label} · {visualIntervalState(active, report)}
          </span>
        </div>
      ) : (
        legend
      )}
      {data.grouped && (
        <p className="insight-note">
          {mobile && data.granularity === "month" ? "Maksimal 4 interval; TW = triwulan. " : "Interval berurutan diringkas. "}
          Tanggal tepat ada pada pilihan interval; rincian lengkap tersedia pada tabel interval.
        </p>
      )}
      {maximum === 0n && <p className="insight-empty">Pemasukan dan belanja nol. Transfer tetap dilaporkan terpisah.</p>}
      {dashboard ? (
        <div className="home-chart-plot" ref={containerRef}>
          {chartSvg}
        </div>
      ) : (
        chartSvg
      )}
      {dashboard ? (
        <div className="home-chart-selection" aria-live="polite">
          <dl>
            <div>
              <dt>Pemasukan</dt>
              <dd className={BigInt(active.incomeMinor) === 0n ? "insight-zero-muted" : undefined}>
                <FinancialAmount value={money(active.incomeMinor)} as="span" className={BigInt(active.incomeMinor) === 0n ? "" : "insight-positive"} />
              </dd>
            </div>
            <div>
              <dt>Belanja bulan ini</dt>
              <dd className={BigInt(clampSpendingMinor(active.spendingMinor)) === 0n ? "insight-zero-muted" : undefined}>
                <FinancialAmount
                  value={money(clampSpendingMinor(active.spendingMinor))}
                  as="span"
                  className={BigInt(clampSpendingMinor(active.spendingMinor)) === 0n ? "" : "insight-negative"}
                />
                {BigInt(active.spendingMinor) < 0n && <small className="u-cell-sub"> (Refund · bersih {money(active.spendingMinor)})</small>}
              </dd>
            </div>
            <div>
              <dt>Selisih dengan pemasukan</dt>
              <dd className={BigInt(active.netMinor) === 0n ? "insight-zero-muted" : undefined}>
                <FinancialAmount
                  value={money(active.netMinor)}
                  as="span"
                  className={BigInt(active.netMinor) < 0n ? "insight-negative" : BigInt(active.netMinor) > 0n ? "insight-positive" : ""}
                />
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <>
          <label className="field insight-interval-picker">
            <span>Rincian {detailWord}</span>
            <select value={active.key} onChange={(event) => select(event.target.value)}>
              {rows.map((row) => (
                <option key={row.key} value={row.key}>
                  {row.label} · {visualIntervalState(row, report)}
                </option>
              ))}
            </select>
          </label>
          <dl className="insight-interval-values" aria-live="polite">
            <div>
              <dt>Pemasukan</dt>
              <dd className={BigInt(active.incomeMinor) === 0n ? "insight-zero-muted" : "insight-positive"}>
                <FinancialAmount value={money(active.incomeMinor)} as="span" />
              </dd>
            </div>
            <div>
              <dt>Belanja</dt>
              <dd className={BigInt(clampSpendingMinor(active.spendingMinor)) === 0n ? "insight-zero-muted" : "insight-negative"}>
                <FinancialAmount value={money(clampSpendingMinor(active.spendingMinor))} as="span" />
                {BigInt(active.spendingMinor) < 0n && <small className="u-cell-sub">Refund · bersih {money(active.spendingMinor)}</small>}
              </dd>
            </div>
            <div>
              <dt>Net operasional</dt>
              <dd className={BigInt(active.netMinor) < 0n ? "insight-negative" : BigInt(active.netMinor) > 0n ? "insight-positive" : "insight-zero-muted"}>
                <FinancialAmount value={money(active.netMinor)} as="span" />
              </dd>
            </div>
          </dl>
        </>
      )}
      {inlineDetails && (
        <details className="insight-inline-detail">
          <summary>Tabel semua interval</summary>
          <InsightsIntervalDetails model={model} />
        </details>
      )}
    </>
  );
}
