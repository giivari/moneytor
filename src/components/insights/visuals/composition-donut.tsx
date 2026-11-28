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

function renderCompositionRow(
  row: Pick<
    CompositionEntry,
    "key" | "name" | "archived" | "badge" | "subtitle" | "spendingMinor" | "currency" | "exponent" | "shareBps"
  >,
  color?: string,
  rawRow?: DimensionRow,
) {
  const refundCount = BigInt(rawRow?.refundCount ?? "0");
  const rawSpendBig = rawRow ? BigInt(rawRow.spendingMinor) : 0n;
  const refundNote =
    rawRow && (rawSpendBig < 0n || refundCount > 0n)
      ? ` (${refundCount > 0n ? `Refund ${rawRow.refundCount}x` : "Refund"}${rawSpendBig < 0n ? ` · bersih ${formatMinor(rawRow.spendingMinor, row.currency, row.exponent)}` : ""})`
      : "";
  return (
    <li key={row.key} className="insight-comp-row--compact">
      <span className="insight-comp-name">
        {color && <i style={{ background: color }} />}
        <span className="insight-comp-label">
          {row.name}
          {row.archived ? " · Diarsipkan" : ""}
          {refundNote}
        </span>
      </span>
      <strong>
        <FinancialAmount as="span" value={formatMinor(row.spendingMinor, row.currency, row.exponent)} />
        <small>{percentageLabel(row.shareBps)}</small>
      </strong>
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
  const active = sorted.filter((row) => BigInt(row.spendingMinor) > 0n);
  const refundedZeroRows = sorted.filter((row) => {
    if (BigInt(row.spendingMinor) > 0n) return false;
    const raw = rawByKey.get(row.key);
    return Boolean(raw && (BigInt(raw.spendingMinor) < 0n || BigInt(raw.refundCount ?? "0") > 0n));
  });
  const colorMap = new Map(active.map((row, index) => [row.key, CHART_COLORS[index % CHART_COLORS.length]]));
  const maxLines = dashboard ? 4 : 5;
  const total = BigInt(shares.totalMinor);
  const first = sorted[0];

  let displayRows: {
    row: Pick<
      CompositionEntry,
      "key" | "name" | "archived" | "badge" | "subtitle" | "spendingMinor" | "currency" | "exponent" | "shareBps"
    >;
    color: string;
  }[] = [];

  if (first && active.length <= maxLines) {
    displayRows = [
      ...active.map((row) => ({ row, color: colorMap.get(row.key) ?? CHART_COLORS[0] })),
      ...refundedZeroRows.map((row) => ({ row, color: "var(--chart-muted)" })),
    ];
  } else if (first && active.length > maxLines) {
    const head = active.slice(0, maxLines - 1);
    const tail = active.slice(maxLines - 1);
    const tailMinor = tail.reduce((sum, item) => sum + BigInt(item.spendingMinor), 0n);
    const tailBps = total > 0n ? ((tailMinor * 10000n) / total).toString() : null;
    displayRows = [
      ...head.map((row) => ({ row, color: colorMap.get(row.key) ?? CHART_COLORS[0] })),
      {
        row: {
          key: "__others__",
          name: `Lainnya (${tail.length} pos)`,
          archived: false,
          badge: null,
          subtitle: null,
          spendingMinor: tailMinor.toString(),
          currency: first.currency,
          exponent: first.exponent,
          shareBps: tailBps,
        },
        color: "var(--chart-muted)",
      },
      ...refundedZeroRows.map((row) => ({ row, color: "var(--chart-muted)" })),
    ];
  }

  const hasHiddenRows =
    sorted.length > active.length ||
    active.length > maxLines ||
    (charges?.length ?? 0) > 0 ||
    categoryParents.length > 0 ||
    natures.length > 0;

  return (
    <>
      <SectionHeading title="Komposisi belanja" helper="Distribusi pengeluaran & biaya pada periode terpilih." />
      {!first || (total === 0n && refundedZeroRows.length === 0) ? (
        <p className="insight-empty">Belum ada belanja Expense untuk dikelompokkan menurut kategori.</p>
      ) : (
        <>
          <div className="insight-composition">
            <svg viewBox="0 0 160 160" role="img" aria-labelledby={`${id}-title`}>
              <title id={`${id}-title`}>{`Komposisi belanja & biaya; total ${formatMinor(total, first.currency, first.exponent)}. Rincian nominal dan persentase tersedia di bawah.`}</title>
              <circle cx="80" cy="80" r="60" fill="none" stroke="var(--chart-track)" strokeWidth="24" />
              {active.map((row, index) => {
                const offset = active.slice(0, index).reduce((amount, item) => amount + BigInt(item.spendingMinor), 0n);
                const detail = row.subtitle ? ` — ${row.subtitle}` : "";
                return (
                  <circle
                    key={row.key}
                    cx="80"
                    cy="80"
                    r="60"
                    pathLength="100"
                    fill="none"
                    stroke={CHART_COLORS[index % CHART_COLORS.length]}
                    strokeWidth="24"
                    strokeDasharray={`${row.percent} ${100 - row.percent}`}
                    strokeDashoffset={-plotPercent(offset, total)}
                    transform="rotate(-90 80 80)"
                  >
                    <title>{`${row.name}${detail}: ${formatMinor(row.spendingMinor, row.currency, row.exponent)} (${percentageLabel(row.shareBps)})`}</title>
                  </circle>
                );
              })}
              <text x="80" y="78" textAnchor="middle" className="insight-donut-label">
                {active.length}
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
          {activeCompMode === "top" && (
            <ol className="insight-visual-ranking">
              {displayRows.map(({ row, color }) => renderCompositionRow(row, color, rawByKey.get(row.key)))}
            </ol>
          )}
          {activeCompMode === "parent" && categoryParents.length > 0 && (
            <ul className="insight-visual-ranking">
              {categoryParents.slice(0, maxLines).map((parent, idx) => {
                const rawSpend = BigInt(parent.spendingMinor);
                const clamped = clampSpendingMinor(parent.spendingMinor);
                const refCnt = BigInt(parent.refundCount ?? "0");
                const parentShareBps = total > 0n ? ((BigInt(clamped) * 10000n) / total).toString() : null;
                return (
                  <li key={`parent-${parent.key}`} className="insight-comp-row--compact">
                    <span className="insight-comp-name">
                      <i style={{ background: CHART_COLORS[idx % CHART_COLORS.length] }} />
                      <span className="insight-comp-label">
                        {parent.name}
                        {parent.archived ? " · Diarsipkan" : ""}
                        {(rawSpend < 0n || refCnt > 0n)
                          ? ` (${refCnt > 0n ? `Refund ${parent.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · bersih ${formatMinor(parent.spendingMinor, parent.currency, parent.exponent)}` : ""})`
                          : ""}
                      </span>
                    </span>
                    <strong>
                      <FinancialAmount as="span" value={formatMinor(clamped, parent.currency, parent.exponent)} />
                      <small>{percentageLabel(parentShareBps)}</small>
                    </strong>
                  </li>
                );
              })}
            </ul>
          )}
          {activeCompMode === "nature" && natures.length > 0 && (
            <ul className="insight-visual-ranking">
              {natures.slice(0, maxLines).map((nature, idx) => {
                const rawSpend = BigInt(nature.spendingMinor);
                const clamped = clampSpendingMinor(nature.spendingMinor);
                const refCnt = BigInt(nature.refundCount ?? "0");
                const natureShareBps = total > 0n ? ((BigInt(clamped) * 10000n) / total).toString() : null;
                return (
                  <li key={`nature-${nature.key}`} className="insight-comp-row--compact">
                    <span className="insight-comp-name">
                      <i style={{ background: CHART_COLORS[idx % CHART_COLORS.length] }} />
                      <span className="insight-comp-label">
                        {nature.name}
                        {(rawSpend < 0n || refCnt > 0n)
                          ? ` (${refCnt > 0n ? `Refund ${nature.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · bersih ${formatMinor(nature.spendingMinor, nature.currency, nature.exponent)}` : ""})`
                          : ""}
                      </span>
                    </span>
                    <strong>
                      <FinancialAmount as="span" value={formatMinor(clamped, nature.currency, nature.exponent)} />
                      <small>{percentageLabel(natureShareBps)}</small>
                    </strong>
                  </li>
                );
              })}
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
