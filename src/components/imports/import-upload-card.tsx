"use client";

import type { ChangeEvent } from "react";
import type { ImportPreviewResult } from "@/lib/imports/types";
import { SectionHeading } from "../shared/ui/section-heading";

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

type ImportUploadCardProps = {
  preview: ImportPreviewResult | null;
  sheetName: string;
  disabled: boolean;
  onFileSelected: (event: ChangeEvent<HTMLInputElement>) => void;
  onSheetChange: (sheetName: string) => void;
};

export function ImportUploadCard({
  preview,
  sheetName,
  disabled,
  onFileSelected,
  onSheetChange,
}: ImportUploadCardProps) {
  return (
    <section className="surface import-section">
      <SectionHeading title="1. Pilih file CSV atau Excel (.xlsx)" eyebrow="SUMBER DATA" />
      <div className={preview && preview.sheets.length > 1 ? "import-file-grid import-file-grid--split" : "import-file-grid"}>
        <label className="field import-file-field">
          <span>File sumber (.xlsx atau .csv)</span>
          <input
            type="file"
            className="import-file-input"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={disabled}
            onChange={onFileSelected}
          />
        </label>
        {preview && preview.sheets.length > 1 && (
          <label className="field">
            <span>Sheet Excel</span>
            <select
              value={sheetName}
              disabled={disabled}
              onChange={(e) => onSheetChange(e.target.value)}
            >
              {preview.sheets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="finance-hint import-section-hint">
        Format buku kerja referensi (sheet <code>Transactions</code>) dikenali secara otomatis. Tidak ada perubahan ke database sebelum Anda menekan tombol <strong>Simpan &amp; Impor Transaksi</strong>.
      </p>
    </section>
  );
}
