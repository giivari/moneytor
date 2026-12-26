"use client";

import type { ReactNode } from "react";
import { CalendarBlank, NotePencil, Wallet } from "@phosphor-icons/react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import type { AnyActivityKind, FinanceAsset } from "@/lib/finance/types";
import { ICON_SM } from "../../shared/ui/icon-size";
import { ProviderBrandMark } from "../../shared/ui/provider-brand-mark";
import { dayBefore, describeEntryDate, onDay } from "./entry-date";
import { FormSheet } from "./form-sheet";
import { allowedKindsOf, KIND_LABELS } from "./kind-picker";
import { formatAssetOptionLabel, localDate } from "./payload-builders";

export type PhoneSheet = "kind" | "more" | "date" | "note";

/** Akun, tanggal, dan catatan dalam satu baris. Akun memakai daftar bawaan ponsel; bila belum dipilih, tombolnya kuning. */
export function EntryTools({ account, accounts, accountLabel, occurredAt, note, onAccount, onOpen }: {
  account?: FinanceAsset; /** Tanpa daftar akun, tombolnya tidak ada (jenis lain punya barisnya sendiri). */ accounts?: readonly FinanceAsset[]; accountLabel: string; occurredAt: string; note: string;
  onAccount: (id: string) => void; onOpen: (sheet: PhoneSheet) => void;
}) {
  const date = describeEntryDate(occurredAt, localDate());
  return (
    <div className="entry-tools">
      {accounts && (
        <label className="entry-tool" data-needed={!account || undefined}>
          {account ? <ProviderBrandMark size="sm" mark={resolveProviderMark(account.providerName, account.displayName, account.normallySpendable ? "blue" : account.normallyLiquid ? "cyan" : "violet")} /> : <Wallet size={ICON_SM} aria-hidden="true" />}
          <span>{account?.displayName ?? "Pilih akun"}</span>
          <select className="entry-select" aria-label={accountLabel} required value={account?.id ?? ""} onChange={(event) => onAccount(event.target.value)}>
            <option value="" disabled hidden>Pilih akun</option>
            {accounts.map((item) => <option key={item.id} value={item.id}>{formatAssetOptionLabel(item)}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="entry-tool" data-needed={!date || undefined} aria-label={`Tanggal: ${date ? `${date.title}, ${date.time}` : "belum diisi"}`} onClick={() => onOpen("date")}><CalendarBlank size={ICON_SM} aria-hidden="true" /><span>{date?.title ?? "Pilih tanggal"}</span></button>
      <button type="button" className="entry-tool" aria-label={note.trim() ? `Catatan: ${note}` : "Tambah catatan"} onClick={() => onOpen("note")}><NotePencil size={ICON_SM} aria-hidden="true" /><span>{note.trim() || "Catatan"}</span></button>
    </div>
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

export function NoteSheet({ value, onChange, onClose }: { value: string; onChange: (value: string) => void; onClose: () => void }) {
  return (
    <FormSheet title="Catatan" onClose={onClose}>
      <div className="form-sheet-body">
        <label className="field"><span>Boleh kosong</span><input data-focus-first value={value} onChange={(event) => onChange(event.target.value)} maxLength={1000} autoComplete="off" enterKeyHint="done" /></label>
        <button type="button" className="button-primary" onClick={onClose}>Selesai</button>
      </div>
    </FormSheet>
  );
}
