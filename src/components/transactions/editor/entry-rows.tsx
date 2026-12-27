"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type ReactNode, type Ref } from "react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { isReceivableAsset } from "@/lib/domain/credit";
import { receivablePerson } from "@/lib/domain/receivables";
import type { FinanceAsset } from "@/lib/finance/types";
import { ProviderBrandMark } from "../../shared/ui/provider-brand-mark";
import { groupAmount, pastedAmount, ungroupAmount } from "./amount-text";
import { dayBefore, describeEntryDate, onDay } from "./entry-date";
import { formatAssetBalance, formatAssetOptionLabel, localDate } from "./payload-builders";

/** Kotak nominal: titik ribuan saat mengetik, tempelan "Rp1.500.000" dibersihkan. `value` tetap angka polos. */
export function AmountInput({ exponent, value, inputRef, onChange, ...rest }: {
  exponent: number; value: string; inputRef?: Ref<HTMLInputElement>; onChange: (value: string) => void;
} & Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange" | "onPaste" | "type" | "inputMode">) {
  const field = useRef<HTMLInputElement | null>(null);
  const digitsBeforeCaret = useRef<number | null>(null);
  const shown = groupAmount(value, exponent);
  // Titik ribuan bergeser saat mengetik di tengah angka; kursor dikembalikan ke sebelah angka yang sama.
  useLayoutEffect(() => {
    const node = field.current, digits = digitsBeforeCaret.current;
    digitsBeforeCaret.current = null;
    if (!node || digits === null || document.activeElement !== node) return;
    let position = 0;
    for (let seen = 0; position < shown.length && seen < digits; position += 1) if (shown[position] !== ".") seen += 1;
    node.setSelectionRange(position, position);
  });
  const rememberCaret = (text: string) => { digitsBeforeCaret.current = exponent === 0 ? text.replace(/\./g, "").length : null; };
  return (
    <input {...rest} inputMode="decimal" autoComplete="off" value={shown}
      ref={(node) => { field.current = node; if (typeof inputRef === "function") inputRef(node); else if (inputRef) inputRef.current = node; }}
      onChange={(event) => {
        rememberCaret(event.target.value.slice(0, event.target.selectionStart ?? undefined));
        onChange(ungroupAmount(event.target.value, value, exponent));
      }}
      onPaste={(event) => {
        if (exponent !== 0) return;
        event.preventDefault();
        const { value: text, selectionStart, selectionEnd } = event.currentTarget;
        const raw = event.clipboardData.getData("text"), clean = pastedAmount(raw);
        const before = text.slice(0, selectionStart ?? text.length), after = text.slice(selectionEnd ?? text.length);
        rememberCaret(before + (clean ?? raw));
        onChange(clean === null ? before + raw.trim() + after : ungroupAmount(before + clean + after, value, exponent));
      }} />
  );
}

/** Nominal yang diketik tidak ikut disamarkan mode privasi: nilainya ada di kotak isian, bukan di teks halaman. */
export function AmountField({ label, currency, exponent, value, message, inputRef, onChange }: {
  label: string; /** Pesan saat belum diisi (ponsel). */ message?: string; currency: string; exponent: number; value: string; inputRef: Ref<HTMLInputElement>; onChange: (value: string) => void;
}) {
  return (
    <label className="entry-amount" data-needed={Boolean(message) || undefined}>
      <span>{label}</span>
      <span className="entry-amount-line">
        <span aria-hidden="true">{currency === "IDR" ? "Rp" : currency}</span>
        <AmountInput required enterKeyHint="done" placeholder="0" exponent={exponent} value={value} inputRef={inputRef} onChange={onChange} />
      </span>
      {message && <small className="entry-message" role="alert">{message}</small>}
    </label>
  );
}

/** Baris berisi select asli yang transparan di atas tampilannya, sehingga keyboard dan daftar bawaan ponsel tetap dipakai. */
export function SelectRow({ label, value, required = true, disabled = false, needed = false, message, placeholder, shown, onChange, children }: {
  label: string; value: string; required?: boolean; disabled?: boolean; /** Bagian draft yang belum terisi: ditandai kuning. */ needed?: boolean; /** Pesan di dalam baris saat belum diisi (ponsel). */ message?: string; placeholder: string; shown: ReactNode; onChange: (value: string) => void; children: ReactNode;
}) {
  return (
    <label className="entry-row" data-arrow="true" data-needed={needed || undefined}>
      <span className="entry-label">{label}</span>
      <span className="entry-value">{shown ?? <span className="entry-placeholder">{placeholder}</span>}</span>
      <select className="entry-select" required={required} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled hidden>{placeholder}</option>
        {children}
      </select>
      {message && <small className="entry-message" role="alert">{message}</small>}
    </label>
  );
}

export function AccountRow({ label, account, options, emptyReason, needed, message, onChange }: {
  label: string; needed?: boolean; message?: string; account: FinanceAsset | undefined; options: FinanceAsset[]; emptyReason: string | null; onChange: (id: string) => void;
}) {
  const optionsOf = (items: FinanceAsset[]) => items.map((item) => <option key={item.id} value={item.id}>{formatAssetOptionLabel(item)}</option>);
  const receivables = options.filter(isReceivableAsset);
  return (
    <>
      <SelectRow label={label} value={account?.id ?? ""} placeholder="Pilih akun" needed={needed} message={message} onChange={onChange} shown={account && (
        <>
          <ProviderBrandMark size="sm" mark={resolveProviderMark(account.providerName, account.displayName, account.normallySpendable ? "blue" : account.normallyLiquid ? "cyan" : "violet")} />
          <span className="entry-copy"><strong>{account.displayName}</strong><small>{formatAssetBalance(account)}</small></span>
        </>
      )}>
        {!receivables.length ? optionsOf(options) : <>
          <optgroup label="Rekening & dompet">{optionsOf(options.filter((item) => !isReceivableAsset(item)))}</optgroup>
          <optgroup label="Piutang">{optionsOf(receivables.map((item) => ({ ...item, displayName: receivablePerson(item) })))}</optgroup>
        </>}
      </SelectRow>
      {emptyReason && <small className="finance-hint entry-note" role="status">{emptyReason}</small>}
    </>
  );
}

export function DateRow({ value, dayShortcut = true, onChange }: { value: string; /** Tombol "Kemarin"; tidak berguna bila tanggalnya sudah dari email. */ dayShortcut?: boolean; onChange: (value: string) => void }) {
  const now = localDate(), today = now.slice(0, 10), yesterday = dayBefore(now);
  const text = describeEntryDate(value, now);
  const isYesterday = value.slice(0, 10) === yesterday;
  return (
    <div className="entry-row entry-date" data-arrow="true">
      <label className="entry-date-field">
        <span className="entry-label">Tanggal</span>
        <span className="entry-value">{text
          ? <span className="entry-copy"><strong>{text.title}</strong><small><span className="entry-day">{text.day}</span> · {text.time}</small></span>
          : <span className="entry-placeholder">Pilih tanggal</span>}</span>
        <input required type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)}
          onClick={(event) => { try { event.currentTarget.showPicker(); } catch { /* browser lama: tetap bisa diketik */ } }} />
      </label>
      {dayShortcut && <button type="button" className="entry-chip" onClick={() => onChange(onDay(isYesterday ? today : yesterday, value))}>{isYesterday ? "Hari ini" : "Kemarin"}</button>}
    </div>
  );
}
