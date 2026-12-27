import type { ReactNode } from "react";
import { formatMonthLabelId, formatShortDateId } from "@/lib/format/date";
import { FinancialAmount } from "./financial-amount";

/** Shared, server-safe page primitives. Styles live in src/app/ui.css. */

export type Tone = "positive" | "negative" | "";
export const toneOf = (value: bigint): Tone => (value < 0n ? "negative" : "");
export const shortDate = (iso: string) => formatShortDateId(iso.slice(0, 10));
/** "2027-02" -> "Feb 2027" */
export const monthLabel = (period: string) => formatMonthLabelId(period);

export function Amount({ value, level = "row", tone = "" }: { value: string; level?: "summary" | "entity" | "row" | "supporting"; tone?: Tone }) {
  return <FinancialAmount value={value} level={level} className={`ui-amount${tone ? ` pnl-${tone}` : ""}`} />;
}

export function Card({ title, meta, action, figures, className = "", children, id }: {
  title: string; meta?: ReactNode; action?: ReactNode; /** Summary figures shown inside the header. */ figures?: ReactNode;
  className?: string; children: ReactNode; id?: string;
}) {
  return <section className={`ui-card ${className}`} aria-labelledby={id}>
    <header className="ui-card-header">
      <div className="ui-card-title"><h2 id={id}>{title}</h2>{meta && <span>{meta}</span>}</div>
      {action && <div className="ui-card-action">{action}</div>}
      {figures && <div className="ui-card-figures">{figures}</div>}
    </header>
    {children}
  </section>;
}

export type BreakdownRow = { label: string; value: string; /** Pengurang: nominalnya ditulis dengan "−", tanpa warna. */ sign?: "minus"; hint?: string };

export function Breakdown({ title, rows, total }: { title: string; rows: BreakdownRow[]; total: { label: string; value: string; tone: Tone } }) {
  return <Card className="ui-breakdown-card" title={title} figures={<Amount value={total.value} level="entity" tone={total.tone} />}>
    <dl className="ui-breakdown">
      {rows.map((row) => <div key={row.label}>
        <dt>{row.label}{row.hint && <small>{row.hint}</small>}</dt>
        <dd><Amount value={row.sign === "minus" && /[1-9]/.test(row.value) ? `−${row.value}` : row.value} /></dd>
      </div>)}
      <div className="ui-breakdown-total"><dt>{total.label}</dt><dd><Amount value={total.value} level="entity" tone={total.tone} /></dd></div>
    </dl>
  </Card>;
}

export function Chip({ tone, children }: { tone?: "negative" | "warning" | "positive" | "info" | "neutral"; children: ReactNode }) {
  return <span className="ui-chip" data-tone={tone}>{children}</span>;
}
