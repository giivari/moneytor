"use client";

import { AppLink as Link } from "@/components/shared/layout/app-link";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { ImportColumnMapping, ImportPreviewResult } from "@/lib/imports/types";
import { SectionHeading } from "../shared/ui/section-heading";

export const IMPORT_KIND_LABELS = {
  income: "Pemasukan",
  expense: "Pengeluaran",
  transfer: "Transfer",
} as const;

type ImportMappingPanelProps = {
  preview: ImportPreviewResult;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  accountMap: Record<string, string>;
  categoryMap: Record<string, string>;
  columnMapping: Partial<ImportColumnMapping>;
  autoCreateCategories: boolean;
  unmappedAccountsCount: number;
  disabled: boolean;
  onUpdateAccountMapping: (rawName: string, assetId: string) => void;
  onMapAllUnmappedAccounts: (assetId: string) => void;
  onUpdateCategoryMapping: (key: string, value: string) => void;
  onUpdateAutoCreateCategories: (checked: boolean) => void;
  onUpdateColumnMapping: (fieldKey: keyof ImportColumnMapping, value: string) => void;
};

export function ImportMappingPanel({
  preview,
  assets,
  categories,
  accountMap,
  categoryMap,
  columnMapping,
  autoCreateCategories,
  unmappedAccountsCount,
  disabled,
  onUpdateAccountMapping,
  onMapAllUnmappedAccounts,
  onUpdateCategoryMapping,
  onUpdateAutoCreateCategories,
  onUpdateColumnMapping,
}: ImportMappingPanelProps) {
  return (
    <section className="surface import-section">
      <SectionHeading title="2. Pemetaan Akun, Kategori & Kolom" eyebrow="KONFIGURASI PEMETAAN" />

      <div className="import-mapping-block">
        <div className="import-mapping-header">
          <div>
            <strong>Pemetaan Akun ke Aset Aktif</strong>
            <p className="finance-hint">
              Setiap nama akun di file harus dipetakan ke aset aktif agar transaksi dapat masuk ke ledger.{" "}
              <Link href="/settings/data" className="text-link">
                Migrasi akun dari sheet Accounts →
              </Link>
            </p>
          </div>
          {unmappedAccountsCount > 0 && assets.length > 0 && (
            <div className="import-quick-map">
              <label className="field">
                <span>Isi cepat {unmappedAccountsCount} akun yang belum dipetakan:</span>
                <select
                  value=""
                  disabled={disabled}
                  onChange={(e) => {
                    if (e.target.value) onMapAllUnmappedAccounts(e.target.value);
                  }}
                >
                  <option value="">-- Pilih aset untuk mengisi semua --</option>
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      Samakan ke {asset.displayName} ({asset.currency})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        {preview.uniqueAccounts.length === 0 ? (
          <p className="finance-hint">Tidak ada nama akun yang terdeteksi.</p>
        ) : (
          <div className="import-mapping-grid">
            {preview.uniqueAccounts.map((acc) => {
              const mappedId = accountMap[acc.rawName] ?? "";
              return (
                <label className="field import-mapping-card" key={acc.rawName} data-mapped={Boolean(mappedId)}>
                  <span className="import-mapping-label">
                    <strong>{acc.rawName}</strong>
                    <small className={mappedId ? "pnl-positive" : "investment-warning"}>
                      {mappedId ? "Terpetakan" : "Wajib dipilih"}
                    </small>
                  </span>
                  <select
                    value={mappedId}
                    disabled={disabled}
                    onChange={(e) => onUpdateAccountMapping(acc.rawName, e.target.value)}
                  >
                    <option value="">-- Pilih aset aktif --</option>
                    {assets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.displayName} ({asset.currency})
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <div className="import-mapping-block">
        <div className="import-mapping-header">
          <div>
            <strong>Pemetaan Kategori Transaksi ({preview.uniqueCategories.length} kategori)</strong>
            <p className="finance-hint">
              Kategori yang belum ada di katalog akan otomatis dibuat saat impor jika opsi di bawah ini aktif.
            </p>
          </div>
          <label className="finance-history-toggle">
            <input
              type="checkbox"
              checked={autoCreateCategories}
              disabled={disabled}
              onChange={(e) => onUpdateAutoCreateCategories(e.target.checked)}
            />{" "}
            Buat kategori baru otomatis bila belum ada
          </label>
        </div>

        {preview.uniqueCategories.length > 0 && (
          <details className="investment-optional">
            <summary>
              Atur pemetaan rincian per kategori ({preview.uniqueCategories.length} kategori){" "}
              <span>opsional</span>
            </summary>
            <div className="import-mapping-grid">
              {preview.uniqueCategories.map((cat) => {
                const key = `${cat.kind}:${cat.rawName}`;
                const matchingCats = categories.filter((c) => c.isActive && c.appliesTo === cat.kind);
                return (
                  <label className="field import-mapping-card" key={key}>
                    <span className="import-mapping-label">
                      <strong>{cat.rawName}</strong>
                      <small>{IMPORT_KIND_LABELS[cat.kind]}</small>
                    </span>
                    <select
                      value={categoryMap[key] ?? (autoCreateCategories ? "__create__" : "")}
                      disabled={disabled}
                      onChange={(e) => onUpdateCategoryMapping(key, e.target.value)}
                    >
                      <option value="__create__">+ Buat kategori baru &apos;{cat.rawName}&apos;</option>
                      <option value="__none__">Tanpa kategori</option>
                      {matchingCats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          </details>
        )}
      </div>

      <details className="investment-optional">
        <summary>
          Pemetaan kolom tabel (Baris header #{preview.headerRowNumber}) <span>opsional</span>
        </summary>
        <div className="import-mapping-grid">
          {(
            [
              ["date", "Kolom Tanggal"],
              ["kind", "Kolom Jenis (Income/Expense/Transfer)"],
              ["account", "Kolom Akun"],
              ["toAccount", "Kolom Akun Tujuan (Transfer)"],
              ["category", "Kolom Kategori"],
              ["note", "Kolom Deskripsi / Catatan"],
              ["amount", "Kolom Nominal"],
              ["status", "Kolom Status"],
            ] as const
          ).map(([fieldKey, label]) => (
            <label className="field" key={fieldKey}>
              <span>{label}</span>
              <select
                value={columnMapping[fieldKey] ?? ""}
                disabled={disabled}
                onChange={(e) => onUpdateColumnMapping(fieldKey, e.target.value)}
              >
                <option value="">(Tidak digunakan)</option>
                {preview.availableColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {col.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}
