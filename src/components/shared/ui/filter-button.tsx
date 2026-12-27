"use client";

import { Funnel } from "@phosphor-icons/react";
import { ICON_SM } from "./icon-size";

/** Ponsel: satu tombol yang membuka semua filter halaman. `count` jumlah filter yang aktif. */
export function FilterButton({ count, onClick, tour }: { count: number; onClick: () => void; tour?: string }) {
  return <button type="button" className="filter-button" data-tour={tour} aria-haspopup="dialog" aria-label={count ? `Filter, ${count} aktif` : "Filter"} onClick={onClick}>
    <Funnel size={ICON_SM} aria-hidden="true" /><span>Filter</span>{count > 0 && <span className="nav-count">{count}</span>}
  </button>;
}
