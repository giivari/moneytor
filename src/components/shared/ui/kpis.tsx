"use client";

import { useId, useState, type ReactNode } from "react";
import { CaretRight, Info } from "@phosphor-icons/react";
import { AppLink } from "../layout/app-link";
import { FinancialAmount } from "./financial-amount";
import { FormSheet } from "./form-sheet";
import { ICON_SM } from "./icon-size";
import { afterBackLayer } from "./use-back-layer";

export type Kpi = {
  label: string; value: string; /** Bukan uang: jumlah atau persen. */ plain?: boolean;
  /** Hanya bila warnanya berarti: nilai negatif, atau selisih yang memang untung atau rugi. */ tone?: "positive" | "negative";
  /** Satu teks pendek di samping angka utama, misalnya "+52% dari November". */ note?: ReactNode;
  /** Penjelasan lengkap, di balik ikon info. */ about?: string;
  /** Satu baris di bawah angkanya, hanya untuk angka utama dan angka kedua: di ponsel hanya dua itu yang tampil. */ below?: ReactNode;
};
/** Angka utama lebih dulu, lalu paling banyak tiga pendukung. `more` hanya tampil di rinciannya. */
export type KpiSet = { id: string; name: string; suffix?: string; figures: readonly [Kpi, ...Kpi[]]; more?: readonly Kpi[]; about?: string };

const Value = ({ value, tone, plain }: Kpi) => plain
  ? <strong className={tone ? `pnl-${tone}` : ""}>{value}</strong> : <FinancialAmount value={value} className={tone ? `pnl-${tone}` : ""} />;

/** Ringkasan angka yang sama di semua halaman (docs/FRONTEND.md, "Angka ringkasan"). `footer` tautan di bawah rinciannya di ponsel. */
export function Kpis({ sets, footer, tour }: { sets: readonly KpiSet[]; footer?: { label: string; href: string }; tour?: string }) {
  if (!sets.length) return null;
  return <div className="kpi-sets" data-tour={tour}>{sets.map((set) => <KpiRow key={set.id} set={set} footer={footer} />)}</div>;
}

function KpiRow({ set, footer }: { set: KpiSet; footer?: { label: string; href: string } }) {
  const id = useId();
  const [explained, setExplained] = useState(false);
  const [open, setOpen] = useState(false);
  const { name, suffix = "", about } = set, [main, ...rest] = set.figures, support = rest.slice(0, 3);
  const all = [main, ...rest, ...(set.more ?? [])], explain = all.some((item) => item.about) || Boolean(about) || Boolean(set.more?.length);
  const second = support[0];
  return <>
    <div className="kpis wide-only" role="group" aria-label={name}>
      <dl>{[main, ...support].map((item, index) => <div key={item.label}>
        <dt>{item.label}{index === 0 && suffix}</dt>
        <dd data-main={index === 0 || undefined}><Value {...item} />{index === 0 && item.note && <small>{item.note}</small>}</dd>
        {index < 2 && item.below && <dd className="kpi-below-row">{item.below}</dd>}
      </div>)}</dl>
      {explain && <button type="button" className="info-button" aria-label="Penjelasan angka" title="Penjelasan angka" aria-expanded={explained} aria-controls={id} onClick={() => setExplained(!explained)}><Info size={ICON_SM} aria-hidden="true" /></button>}
      {explain && <ul id={id} className="kpi-about" hidden={!explained}>
        {all.filter((item) => item.about || set.more?.includes(item)).map((item) => <li key={item.label}>{item.label}{set.more?.includes(item) && <> <Value {...item} /></>}{item.about && `: ${item.about}`}</li>)}
        {about && <li>{about}</li>}
      </ul>}
    </div>
    <div className="kpis phone-only" role="group" aria-label={name}>
      <div><p><span className="kpi-label">{main.label}{suffix}</span><span className="kpi-value" data-main><Value {...main} /></span></p>{main.below}</div>
      {second && <div><button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="kpi-label">{second.label}</span>
        <span className="kpi-value"><Value {...second} /><CaretRight size={ICON_SM} aria-hidden="true" /></span>
      </button>{second.below}</div>}
      {open && <FormSheet full title={`Ringkasan angka${suffix}`} onClose={() => setOpen(false)}>
        <div className="detail-sheet">
          <dl className="kpi-list">{all.map((item) => <div key={item.label}><dt>{item.label}</dt><dd><Value {...item} /></dd>{(item.note || item.about) && <dd>{item.note}{item.note && item.about && ". "}{item.about}</dd>}</div>)}</dl>
          {about && <p className="inspector-note">{about}</p>}
        </div>
        {footer && <div className="detail-foot"><AppLink className="finance-secondary" href={footer.href} onClick={(event) => { event.preventDefault(); setOpen(false); afterBackLayer(() => window.history.pushState(null, "", footer.href)); }}>{footer.label}</AppLink></div>}
      </FormSheet>}
    </div>
  </>;
}
