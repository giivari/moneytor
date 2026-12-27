"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type InsightsDetailItem = {
  key: string; title: string; summary?: string; mobileSummary?: string; content?: ReactNode;
  /** Nama lengkap tautan "Rincian" untuk pembaca layar dan tooltip. */ action: string; details: ReactNode;
  /** Tidak ditampilkan di ponsel. */ laptop?: boolean;
};

/** Details are siblings of the aligned summaries, never children of one card. */
export function InsightsDetailPair({ label, items }: { label: string; items: readonly [InsightsDetailItem, InsightsDetailItem] }) {
  const [active, setActive] = useState<string | null>(null);
  const id = useId(), panelId = `${id}-details`;
  const panel = useRef<HTMLElement>(null), heading = useRef<HTMLDivElement>(null);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const selected = items.find((item) => item.key === active);
  const restoreFocus = (key = active) => {
    if (key && panel.current?.contains(document.activeElement)) triggers.current[key]?.focus({ preventScroll: true });
  };
  const toggle = (key: string) => { restoreFocus(key); setActive((current) => current === key ? null : key); };
  const close = () => { restoreFocus(); setActive(null); };
  useLayoutEffect(() => {
    const element = heading.current;
    // Reveal only a newly opened offscreen heading, never financial/data updates.
    // Instant native positioning also respects reduced-motion preferences.
    if (active && element && element.getBoundingClientRect().top >= window.innerHeight) {
      element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }, [active]);
  return <div className="insight-detail-pair" role="group" aria-label={label}>
    {items.map((item) => <section className={`surface insight-panel insight-summary-card${item.laptop ? " wide-only" : ""}`} key={item.key} aria-label={item.title}>
      <header className="insight-card-head"><h2>{item.title}</h2>
        <button type="button" className="text-link insight-detail-trigger" id={`${id}-${item.key}`} ref={(element) => { triggers.current[item.key] = element; }}
          aria-expanded={active === item.key} aria-controls={panelId} aria-label={`Rincian: ${item.action}`} title={item.action} onClick={() => toggle(item.key)}>Rincian</button></header>
      <div className="insight-summary-content">{item.content ?? <p className="insight-note">{item.summary}</p>}</div>
    </section>)}
    <section className="surface insight-panel insight-detail-panel" id={panelId} ref={panel} hidden={!selected} role="region"
      aria-labelledby={selected ? `${id}-${selected.key}` : undefined}
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      {selected && <><div className="insight-detail-heading" ref={heading}><h3>{selected.title}</h3><button type="button" className="finance-secondary" onClick={close} aria-label={`Tutup rincian ${selected.title}`}>Tutup rincian</button></div>
        <div className="insight-detail-content" key={selected.key}>{selected.details}</div></>}
    </section>
  </div>;
}
