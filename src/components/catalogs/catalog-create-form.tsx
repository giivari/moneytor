"use client";

import type { CURATED_PROVIDERS } from "@/lib/domain/provider-marks";
import { BusyLabel } from "../shared/ui/busy-label";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";

type CuratedPreset = Pick<(typeof CURATED_PROVIDERS)[number], "key" | "displayName" | "monogram" | "tone">;
type OnCreate = (body: Record<string, unknown>) => void;

/** Isian kategori utama atau pilihan baru, di atas daftarnya. Dibuka dari kepala halaman. */
export function CatalogCreateForm({ isCategory, rootScope, name, saving, onNameChange, onRootScopeChange, onCancel, onCreate }: {
  isCategory: boolean; rootScope: "income" | "expense"; name: string; saving: boolean;
  onNameChange: (value: string) => void; onRootScopeChange: (value: "income" | "expense") => void; onCancel: () => void; onCreate: OnCreate;
}) {
  return <form className="settings-catalog-new" onSubmit={(event) => { event.preventDefault(); onCreate({ displayName: name, appliesTo: isCategory ? rootScope : undefined }); }}>
    <label className="field">
      <span>Nama {isCategory ? "kategori utama baru" : "pilihan baru"}</span>
      <input autoFocus required maxLength={120} value={name} onChange={(event) => onNameChange(event.target.value)} />
    </label>
    {isCategory && <label className="field">
      <span>Untuk</span>
      <select value={rootScope} onChange={(event) => onRootScopeChange(event.target.value as "income" | "expense")}>
        <option value="expense">Pengeluaran</option>
        <option value="income">Pemasukan</option>
      </select>
    </label>}
    <div className="settings-catalog-editor-actions">
      <button type="button" className="finance-secondary" onClick={onCancel}>Batal</button>
      <button type="submit" className="finance-secondary" aria-busy={saving}><BusyLabel busy={saving} busyText="Menyimpan…">Simpan pilihan</BusyLabel></button>
    </div>
  </form>;
}

/** Penyedia dan jaringan yang dikenali tetapi belum ada di daftar: satu ketukan menambahkannya. */
export function CatalogPresets({ presets, open, onCreate }: { presets: readonly CuratedPreset[]; open: boolean; onCreate: OnCreate }) {
  return <details className="investment-optional" open={open || undefined}>
    <summary>Tambah cepat dari daftar yang dikenali ({presets.length}) <span>opsional</span></summary>
    <div className="catalog-preset-grid">
      {presets.map((preset) => <button key={preset.key} type="button" className="finance-secondary" onClick={() => onCreate({ displayName: preset.displayName })}>
        <ProviderBrandMark mark={{ monogram: preset.monogram, tone: preset.tone, matchedKey: preset.key }} />
        <span>+ {preset.displayName}</span>
      </button>)}
    </div>
  </details>;
}
