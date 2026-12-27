"use client";

import { useRef, type ReactNode } from "react";
import type { AnyActivityKind } from "@/lib/finance/types";
import { dayBefore, onDay } from "./entry-date";
import { FormSheet } from "../../shared/ui/form-sheet";
import { allowedKindsOf, KIND_LABELS } from "./kind-picker";
import { localDate } from "./payload-builders";

/** Isian tambahan yang di ponsel punya halaman sendiri dan satu baris ringkasan di layar utama. */
export type PhoneExtra = "credit" | "fee" | "charges" | "interest" | "split";
export type PhoneSheet = "kind" | "more" | "date" | PhoneExtra;

/** Baris yang membuka lapisan: label di kiri, nilai di kanan. */
export function SheetRow({ label, value, message, onClick }: { label: string; value?: string | null; message?: string; onClick: () => void }) {
  return (
    <button type="button" className="entry-row" data-arrow="true" data-needed={Boolean(message) || undefined} aria-haspopup="dialog" onClick={onClick}>
      <span className="entry-label">{label}</span>
      <span className="entry-value">{value && <strong>{value}</strong>}</span>
      {message && <small className="entry-message" role="alert">{message}</small>}
    </button>
  );
}

export function KindSheet({ kind, allowedKinds, onPick, onClose }: { kind: AnyActivityKind; allowedKinds?: readonly AnyActivityKind[]; onPick: (kind: AnyActivityKind) => void; onClose: () => void }) {
  return (
    <FormSheet title="Jenis transaksi" onClose={onClose}>
      <div className="form-sheet-list">{allowedKindsOf(allowedKinds).map((item) => <button type="button" key={item} className="category-page-row" aria-pressed={item === kind} onClick={() => onPick(item)}>{KIND_LABELS[item]}</button>)}</div>
    </FormSheet>
  );
}

export function MoreSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return <FormSheet title="Opsi lain" onClose={onClose}><div className="form-sheet-list">{children}</div></FormSheet>;
}

/** Halaman isian tambahan. "Selesai" menahan isian yang belum lengkap; Kembali dan X membiarkannya, lalu barisnya yang mengingatkan. */
export function ExtraSheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <FormSheet full title={title} onClose={onClose}>
      <div className="form-sheet-body form-sheet-extra" ref={body}>{children}</div>
      <div className="form-sheet-foot">
        <button type="button" className="button-primary" onClick={() => {
          const missing = body.current?.querySelector<HTMLInputElement | HTMLSelectElement>(":is(input, select):invalid");
          if (missing) missing.reportValidity(); else onClose();
        }}>Selesai</button>
      </div>
    </FormSheet>
  );
}

export function DateSheet({ value, onChange, onClose }: { value: string; onChange: (value: string) => void; onClose: () => void }) {
  const today = localDate().slice(0, 10), yesterday = dayBefore(today), day = value.slice(0, 10);
  return (
    <FormSheet title="Tanggal" onClose={onClose}>
      <div className="form-sheet-body">
        <div className="entry-kinds" role="group" aria-label="Pilihan cepat">
          <button type="button" aria-pressed={day === today} onClick={() => onChange(onDay(today, value || localDate()))}>Hari ini</button>
          <button type="button" aria-pressed={day === yesterday} onClick={() => onChange(onDay(yesterday, value || localDate()))}>Kemarin</button>
        </div>
        <label className="field"><span>Tanggal dan jam</span><input type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)} /></label>
        <button type="button" className="button-primary" onClick={onClose}>Selesai</button>
      </div>
    </FormSheet>
  );
}
