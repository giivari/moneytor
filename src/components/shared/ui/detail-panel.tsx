"use client";

import { useState, type ReactNode } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { FormSheet } from "./form-sheet";
import { ICON_SM } from "./icon-size";
import { useFormMode } from "./use-form-mode";
import { FinancialAmount } from "./financial-amount";

export type DetailAction = Readonly<{ label: string; /** Nama lengkap untuk pembaca layar. */ name?: string; onClick: () => void; disabled?: boolean; /** Hanya untuk `quiet`. */ tone?: "danger" }>;

/**
 * Isi panel rincian yang sama untuk transaksi dan akun: nominal, fakta utama, tindakan, lalu rincian yang dilipat.
 * Laptop: tindakan berderet dan `quiet` berupa tautan. Ponsel: satu tombol utama di kaki, tindakan lain di "Opsi lain", lipatan membuka halaman sendiri.
 */
export function DetailPanel({ caption, amount, tone = "", link, notice, facts, option, primary, action, secondary = [], quiet = [], fold, disabled = false, confirm, error }: {
  caption?: string; amount: string; tone?: string; /** Di bawah nominal. */ link?: ReactNode; notice?: ReactNode;
  facts: readonly { label: string; value: ReactNode }[];
  /** Satu sakelar di bawah fakta. */ option?: ReactNode;
  primary?: DetailAction; /** Tombol yang membawa dialognya sendiri, menggantikan `primary`. */ action?: ReactNode; secondary?: readonly DetailAction[]; quiet?: readonly DetailAction[];
  fold?: { label: string; content: ReactNode; /** Laptop: langsung terbuka. */ open?: boolean };
  disabled?: boolean; /** Pertanyaan yang menggantikan tindakan. */ confirm?: ReactNode; error?: string;
}) {
  const phone = useFormMode() === "phone";
  const [sheet, setSheet] = useState<"fold" | "more" | null>(null);
  const others = [...secondary, ...quiet];
  const problem = error && <p role="alert" className="finance-error">{error}</p>;
  const button = (action: DetailAction, className: string) =>
    <button type="button" key={action.label} className={className} data-tone={action.tone} aria-label={action.name} disabled={disabled || action.disabled} onClick={action.onClick}>{action.label}</button>;
  const pageRow = (label: string, open: "fold" | "more") =>
    <button type="button" className="detail-more" aria-haspopup="dialog" onClick={() => setSheet(open)}><span>{label}</span><CaretRight size={ICON_SM} aria-hidden="true" /></button>;
  return (
    <div className="detail-panel">
      {notice}
      <div className="detail-amount">
        {caption && <span>{caption}</span>}
        <FinancialAmount value={amount} className={tone} />
        {link}
      </div>
      <dl className="detail-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
      {option}
      {phone ? <>
        {fold && pageRow(fold.label, "fold")}
        {others.length > 0 && !confirm && pageRow("Opsi lain", "more")}
        {(confirm || primary || action || problem) && <div className="detail-foot">{problem}{confirm ?? (primary ? button(primary, "button-primary") : action)}</div>}
        {fold && sheet === "fold" && <FormSheet full title={fold.label} onClose={() => setSheet(null)}><div className="detail-sheet">{fold.content}</div></FormSheet>}
        {sheet === "more" && <FormSheet title="Opsi lain" onClose={() => setSheet(null)}>
          <div className="form-sheet-list">{others.map((action) => button({ ...action, onClick: () => { setSheet(null); action.onClick(); } }, "category-page-row"))}</div>
        </FormSheet>}
      </> : <>
        {confirm ?? ((primary || action || secondary.length > 0) && <div className="detail-actions">{primary ? button(primary, "finance-secondary") : action}{secondary.map((action) => button(action, "finance-secondary"))}</div>)}
        {problem}
        {fold && <details className="detail-fold" open={fold.open}><summary>{fold.label}<CaretRight size={ICON_SM} aria-hidden="true" /></summary>{fold.content}</details>}
        {!confirm && quiet.map((action) => button(action, "text-link detail-quiet"))}
      </>}
    </div>
  );
}
