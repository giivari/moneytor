"use client";

import { useId, useState } from "react";
import { CaretRight, Info } from "@phosphor-icons/react";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_SM } from "../shared/ui/icon-size";
import { afterBackLayer } from "../shared/ui/use-back-layer";

export type HomeFigure = { label: string; value: string; negative?: boolean; about: string };
/** Urutannya: dana siap pakai, belanja, lalu yang lain. */
export type HomeFigureSet = { currency: string; figures: readonly HomeFigure[] };

const tone = (figure: HomeFigure) => (figure.negative ? "pnl-negative" : "");

/** Laptop: semua angka satu baris dengan satu ikon info. Ponsel: dana siap pakai, lalu belanja; sisanya satu ketukan. */
export function HomeFigures({ sets, date }: { sets: readonly HomeFigureSet[]; date: string }) {
  return <div className="home-figure-sets" data-tour="home-kpis">
    {sets.map((set, index) => <Figures key={set.currency} {...set} suffix={sets.length > 1 ? ` · ${set.currency}` : ""} date={index === 0 ? date : ""} />)}
  </div>;
}

function Figures({ currency, figures, suffix, date }: HomeFigureSet & { suffix: string; date: string }) {
  const id = useId();
  const [explained, setExplained] = useState(false);
  const [open, setOpen] = useState(false);
  const [main, spend] = figures;
  if (!main || !spend) return null;
  return <>
    <div className="home-figures wide-only" role="group" aria-label={`Ringkasan ${currency}`}>
      <dl>{figures.map((figure) => <div key={figure.label}><dt>{figure.label}{suffix}</dt><dd><FinancialAmount value={figure.value} className={tone(figure)} /></dd></div>)}</dl>
      <button type="button" className="info-button" aria-label="Penjelasan angka" aria-expanded={explained} aria-controls={id} onClick={() => setExplained(!explained)}><Info size={ICON_SM} aria-hidden="true" /></button>
      {date && <p>{date}</p>}
      <ul id={id} hidden={!explained}>{figures.map((figure) => <li key={figure.label}><strong>{figure.label}:</strong> {figure.about}</li>)}</ul>
    </div>
    <div className="home-figures-phone phone-only">
      <p><span>{main.label}{suffix}</span><FinancialAmount value={main.value} className={tone(main)} /></p>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}><span>{spend.label}</span><FinancialAmount value={spend.value} /><CaretRight size={ICON_SM} aria-hidden="true" /></button>
      {open && <FormSheet full title={`Ringkasan angka${suffix}`} onClose={() => setOpen(false)}>
        <div className="detail-sheet">
          <dl className="home-figure-list">{figures.map((figure) => <div key={figure.label}><dt>{figure.label}</dt><dd><FinancialAmount value={figure.value} className={tone(figure)} /></dd><dd>{figure.about}</dd></div>)}</dl>
        </div>
        <div className="detail-foot"><button type="button" className="finance-secondary" onClick={() => { setOpen(false); afterBackLayer(() => window.history.pushState(null, "", "/?view=rincian")); }}>Lihat cara hitung</button></div>
      </FormSheet>}
    </div>
  </>;
}
