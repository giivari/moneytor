"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { CaretLeft, X } from "@phosphor-icons/react";
import { ICON_MD } from "../../shared/ui/icon-size";
import { useBackLayer } from "../../shared/ui/use-back-layer";
import { useVisibleHeight } from "./use-visible-height";

/** Lapisan ponsel di atas form: satu halaman penuh (`full`) atau lembar di bawah layar. Kembali, Esc, dan X hanya menutup lapisan ini. */
export function FormSheet({ title, full = false, onUp, onClose, children }: {
  title: string; full?: boolean; /** Naik satu tingkat di dalam halaman ini. */ onUp?: () => void; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useVisibleHeight(dialog);
  useBackLayer(onClose);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    // showModal memindahkan fokus ke tombol pertama, jadi isian yang ditunggu difokuskan sesudahnya.
    node.querySelector<HTMLElement>("[data-focus-first]")?.focus();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} className="form-sheet" data-full={full || undefined} aria-labelledby={titleId}
      onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={(event) => {
        // Lapisan ini berada di dalam form: Esc dan Enter tidak boleh sampai ke sana.
        if (event.defaultPrevented) return event.stopPropagation();
        if (event.key !== "Escape" && !(event.key === "Enter" && event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}>
      <div className="form-sheet-card">
        <div className="form-sheet-heading">
          {onUp && <button type="button" className="form-sheet-icon" aria-label="Kembali ke semua kategori" onClick={onUp}><CaretLeft size={ICON_MD} aria-hidden="true" /></button>}
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="form-sheet-icon" aria-label="Tutup" onClick={onClose}><X size={ICON_MD} aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
