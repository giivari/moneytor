"use client";

import { useId, useState } from "react";
import type { ChargeReport, DimensionRow } from "@/lib/analytics/types";
import { percentageLabel, plotPercent } from "@/lib/analytics/presentation";
import { compositionShares, type CompositionEntry } from "@/lib/analytics/visuals";
import { formatMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { SectionHeading } from "../../shared/ui/section-heading";
import { InsightsCategoryDetails } from "./category-details";
import { CHART_COLORS, clampCategoryRows, clampSpendingMinor } from "./helpers";

type CompositionSegment = Pick<
  CompositionEntry,
  "key" | "name" | "archived" | "badge" | "subtitle" | "spendingMinor" | "currency" | "exponent" | "shareBps"
> & {
  color: string;
  refundNote: string;
};

function refundAnnotation(rawRow: DimensionRow | undefined, currency: string, exponent: number) {
  if (!rawRow) return "";
  const refundCount = BigInt(rawRow.refundCount ?? "0");
  const rawSpendBig = BigInt(rawRow.spendingMinor);
  if (rawSpendBig >= 0n && refundCount === 0n) return "";
  const countLabel = refundCount > 0n ? `Refund ${rawRow.refundCount}x` : "Refund";
  const netLabel = rawSpendBig < 0n ? ` · bersih ${formatMinor(rawRow.spendingMinor, currency, exponent)}` : "";
  return ` (${countLabel}${netLabel})`;
}

function buildCompositionView(
  positive: Omit<CompositionSegment, "color">[],
  refundedZero: Omit<CompositionSegment, "color">[],
  maxLines: number,
  denominator: bigint,
) {
  const segTotal = positive.reduce((sum, item) => sum + BigInt(item.spendingMinor), 0n);
  let ring: CompositionSegment[];
  if (positive.length <= maxLines) {
    ring = positive.map((row, index) => ({ ...row, color: CHART_COLORS[index % CHART_COLORS.length] }));
  } else {
    const head = positive.slice(0, maxLines - 1);
    const tail = positive.slice(maxLines - 1);
    const tailMinor = tail.reduce((sum, item) => sum + BigInt(item.spendingMinor), 0n);
    const denom = denominator > 0n ? denominator : segTotal;
    const tailBps = denom > 0n ? ((tailMinor * 10000n) / denom).toString() : null;
    const first = positive[0]!;
    ring = [
      ...head.map((row, index) => ({ ...row, color: CHART_COLORS[index % CHART_COLORS.length] })),
      {
        key: "__others__",
        name: `Lainnya (${tail.length} pos)`,
        archived: false,
        badge: null,
        subtitle: null,
        spendingMinor: tailMinor.toString(),
        currency: first.currency,
        exponent: first.exponent,
        shareBps: tailBps,
        color: "var(--chart-muted)",
        refundNote: "",
      },
    ];
  }
  const legend: CompositionSegment[] = [
    ...ring,
    ...refundedZero.map((row) => ({ ...row, color: "var(--chart-muted)" })),
  ];
  return { ring, legend, segTotal };
}

function renderCompositionRow(row: CompositionSegment, segTotal: bigint) {
  const barPercent = segTotal > 0n && BigInt(row.spendingMinor) > 0n ? plotPercent(row.spendingMinor, segTotal) : 0;
  return (
    <li key={row.key} className="insight-comp-row--compact">
      <div className="insight-comp-row-head">
        <span className="insight-comp-name">
          <i style={{ background: row.color }} />
          <span className="insight-comp-label">
            {row.name}
            {row.archived ? " · Diarsipkan" : ""}
            {row.refundNote}
          </span>
        </span>
        <strong>
          <FinancialAmount as="span" value={formatMinor(row.spendingMinor, row.currency, row.exponent)} />
          <small>{percentageLabel(row.shareBps)}</small>
        </strong>
      </div>
      <div className="insight-comp-bar" aria-hidden="true">
        <span style={{ width: `${barPercent}%`, background: row.color }} />
      </div>
    </li>
  );
}

export function InsightsComposition({
  rows,
  charges,
  categoryParents = [],
  natures = [],
  inlineDetails = true,
  dashboard = false,
}: {
  rows: DimensionRow[];
  charges?: ChargeReport[];
  categoryParents?: DimensionRow[];
  natures?: DimensionRow[];
  inlineDetails?: boolean;
  dashboard?: boolean;
}) {
  const rawByKey = new Map(rows.map((r) => [r.key, r]));
  const shares = compositionShares(clampCategoryRows(rows), charges);
  const id = useId();
  const [compMode, setCompMode] = useState<"top" | "parent" | "nature">("top");
  const activeCompMode =
    compMode === "parent" && categoryParents.length > 0
      ? "parent"
      : compMode === "nature" && natures.length > 0
        ? "nature"
        : "top";
  const sorted = shares.rows;
  const maxLines = dashboard ? 4 : 5;
  const total = BigInt(shares.totalMinor);
  const first = sorted[0];

  const topPositive: Omit<CompositionSegment, "color">[] = [];
  const topRefundedZero: Omit<CompositionSegment, "color">[] = [];
  for (const row of sorted) {
    const raw = rawByKey.get(row.key);
    const item: Omit<CompositionSegment, "color"> = {
      ...row,
      refundNote: refundAnnotation(raw, row.currency, row.exponent),
    };
    if (BigInt(row.spendingMinor) > 0n) {
      topPositive.push(item);
    } else if (raw && (BigInt(raw.spendingMinor) < 0n || BigInt(raw.refundCount ?? "0") > 0n)) {
      topRefundedZero.push(item);
    }
  }

  const dimensionSegments = (items: DimensionRow[], prefix: string) => {
    const positive: Omit<CompositionSegment, "color">[] = [];
    const refundedZero: Omit<CompositionSegment, "color">[] = [];
    for (const row of items) {
      const rawSpend = BigInt(row.spendingMinor);
      const clamped = clampSpendingMinor(row.spendingMinor);
      const refCnt = BigInt(row.refundCount ?? "0");
      const shareBps = total > 0n ? ((BigInt(clamped) * 10000n) / total).toString() : null;
      const item: Omit<CompositionSegment, "color"> = {
        key: `${prefix}-${row.key}`,
        name: row.name,
        archived: row.archived,
        badge: null,
        subtitle: null,
        spendingMinor: clamped,
        currency: row.currency,
        exponent: row.exponent,
        shareBps,
        refundNote: refundAnnotation(row, row.currency, row.exponent),
      };
      if (BigInt(clamped) > 0n) positive.push(item);
      else if (rawSpend < 0n || refCnt > 0n) refundedZero.push(item);
    }
    return buildCompositionView(positive, refundedZero, maxLines, total);
  };

  const activeView =
    activeCompMode === "parent" && categoryParents.length > 0
      ? {
          ...dimensionSegments(categoryParents, "parent"),
          count: categoryParents.filter((item) => BigInt(clampSpendingMinor(item.spendingMinor)) > 0n).length,
        }
      : activeCompMode === "nature" && natures.length > 0
        ? {
            ...dimensionSegments(natures, "nature"),
            count: natures.filter((item) => BigInt(clampSpendingMinor(item.spendingMinor)) > 0n).length,
          }
        : {
            ...buildCompositionView(topPositive, topRefundedZero, maxLines, total),
            count: topPositive.length,
          };

  const hasHiddenRows =
    sorted.length > topPositive.length ||
    topPositive.length > maxLines ||
    (charges?.length ?? 0) > 0 ||
    categoryParents.length > 0 ||
    natures.length > 0;

  let runningMinor = 0n;
  const ringGap = activeView.ring.length > 1 ? 0.8 : 0;

  return (
    <>
      <SectionHeading title="Komposisi belanja" helper="Distribusi pengeluaran & biaya pada periode terpilih." />
      {!first || (total === 0n && topRefundedZero.length === 0) ? (
        <p className="insight-empty">Belum ada belanja Expense untuk dikelompokkan menurut kategori.</p>
      ) : (
        <>
          <div className="insight-composition">
            <svg viewBox="0 0 160 160" role="img" aria-labelledby={`${id}-title`}>
              <title id={`${id}-title`}>{`Komposisi belanja & biaya; total ${formatMinor(total, first.currency, first.exponent)}. Rincian nominal dan persentase tersedia di bawah.`}</title>
              <circle cx="80" cy="80" r="62" fill="none" stroke="var(--chart-track)" strokeWidth="18" />
              {activeView.ring.map((segment) => {
                const startPct = plotPercent(runningMinor, activeView.segTotal);
                runningMinor += BigInt(segment.spendingMinor);
                const pct = plotPercent(segment.spendingMinor, activeView.segTotal);
                const dash = ringGap > 0 ? Math.max(0.4, pct - ringGap) : pct;
                const offset = ringGap > 0 ? -(startPct + ringGap / 2) : -startPct;
                const detail = segment.subtitle ? ` — ${segment.subtitle}` : "";
                return (
                  <circle
                    key={segment.key}
                    cx="80"
                    cy="80"
                    r="62"
                    pathLength="100"
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${Math.max(0, 100 - dash)}`}
                    strokeDashoffset={offset}
                    transform="rotate(-90 80 80)"
                  >
                    <title>{`${segment.name}${detail}: ${formatMinor(segment.spendingMinor, segment.currency, segment.exponent)} (${percentageLabel(segment.shareBps)})`}</title>
                  </circle>
                );
              })}
              <text x="80" y="78" textAnchor="middle" className="insight-donut-label">
                {activeView.count}
              </text>
              <text x="80" y="96" textAnchor="middle" className="insight-axis">
                pos
              </text>
            </svg>
            <div>
              <span className="insight-note">Total pengeluaran</span>
              <FinancialAmount value={formatMinor(total, first.currency, first.exponent)} level="summary" className="insight-money" />
            </div>
          </div>
          {!dashboard && (categoryParents.length > 0 || natures.length > 0) && (
            <div className="insight-seg-tabs insight-comp-tabs" role="group" aria-label="Pengelompokan komposisi belanja">
              <button
                type="button"
                className="insight-seg-tab"
                data-active={activeCompMode === "top" ? "true" : "false"}
                onClick={() => setCompMode("top")}
              >
                Top Kategori
              </button>
              {categoryParents.length > 0 && (
                <button
                  type="button"
                  className="insight-seg-tab"
                  data-active={activeCompMode === "parent" ? "true" : "false"}
                  onClick={() => setCompMode("parent")}
                >
                  Induk
                </button>
              )}
              {natures.length > 0 && (
                <button
                  type="button"
                  className="insight-seg-tab"
                  data-active={activeCompMode === "nature" ? "true" : "false"}
                  onClick={() => setCompMode("nature")}
                >
                  Sifat
                </button>
              )}
            </div>
          )}
          {activeCompMode === "top" ? (
            <ol className="insight-visual-ranking">
              {activeView.legend.map((row) => renderCompositionRow(row, activeView.segTotal))}
            </ol>
          ) : (
            <ul className="insight-visual-ranking">
              {activeView.legend.map((row) => renderCompositionRow(row, activeView.segTotal))}
            </ul>
          )}
          {inlineDetails && hasHiddenRows && (
            <details className="insight-inline-detail">
              <summary>Semua kategori &amp; biaya ({sorted.length})</summary>
              <InsightsCategoryDetails rows={rows} charges={charges} categoryParents={categoryParents} natures={natures} />
            </details>
          )}
        </>
      )}
    </>
  );
}
