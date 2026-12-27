"use client";

import { useState, type ReactNode } from "react";
import { FilterButton } from "../ui/filter-button";
import { FormSheet } from "../ui/form-sheet";
import { SelectRow } from "../ui/select-row";
import { afterBackLayer } from "../ui/use-back-layer";

/** Satu pilihan di lembar Filter: nama di kiri, isi yang terpilih di kanan. */
export function FilterChoice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  const select = (next: string) => { const option = options.find((item) => item.value === next); if (option) onChange(option.value); };
  return <SelectRow label={label} value={value} placeholder="Pilih" onChange={select} shown={<strong>{options.find((item) => item.value === value)?.label}</strong>}>
    {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
  </SelectRow>;
}

/** Ponsel: satu tombol Filter di kanan baris pilihan, berisi semua pilihan, urutan, dan sakelar daftar itu. Tiap pilihan langsung berlaku. */
export function PhoneFilter({ count = 0, onReset, onClosed, children }: {
  /** Banyaknya filter yang aktif; urutan tidak dihitung. */ count?: number; onReset?: () => void;
  /** Untuk pilihan yang mengganti alamat halaman: dijalankan setelah lembarnya benar-benar tertutup. */ onClosed?: () => void; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); if (onClosed) afterBackLayer(onClosed); };
  return <>
    <FilterButton count={count} onClick={() => setOpen(true)} />
    {open && <FormSheet title="Filter" onClose={close}>
      <div className="mutasi-filter-page"><div className="entry-rows entry-list">{children}</div></div>
      <div className="form-sheet-foot mutasi-filter-foot">
        <button type="button" className="button-primary" onClick={close}>Tampilkan</button>
        {onReset && <button type="button" className="finance-secondary" disabled={!count} onClick={onReset}>Hapus filter</button>}
      </div>
    </FormSheet>}
  </>;
}
