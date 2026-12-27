"use client";

import type { ReactNode } from "react";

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
