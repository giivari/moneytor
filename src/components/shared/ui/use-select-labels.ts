"use client";

import { useEffect } from "react";
import { PHONE_QUERY } from "./phone-query";

/** Ponsel: kotak pilihan setinggi 36px, jadi mengetuk namanya juga membuka pilihannya. Bidang ketuknya selebar dan setinggi isian itu. */
export function useSelectLabels() {
  useEffect(() => {
    const open = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest || target.closest("select, input, button, a") || !window.matchMedia(PHONE_QUERY).matches) return;
      const select = target.closest("label")?.control;
      if (!(select instanceof HTMLSelectElement) || select.disabled) return;
      // Browser yang belum mendukungnya tetap memindahkan fokus ke pilihannya, seperti label biasa.
      try { select.showPicker(); } catch { select.focus(); }
    };
    document.addEventListener("click", open);
    return () => document.removeEventListener("click", open);
  }, []);
}
