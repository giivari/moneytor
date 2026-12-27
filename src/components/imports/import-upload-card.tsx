"use client";

import type { ImportPreviewResult } from "@/lib/imports/types";
import { SectionHeading } from "../shared/ui/section-heading";
import { ImportFileDrop } from "./import-file-drop";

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
  fileName: string | null;
  preview: ImportPreviewResult | null;
  sheetName: string;
  disabled: boolean;
  onFile: (file: File) => void;
  onSheetChange: (sheetName: string) => void;
};

export function ImportUploadCard({
  fileName,
  preview,
  sheetName,
  disabled,
  onFile,
  onSheetChange,
}: ImportUploadCardProps) {
  return (
    <section className="surface import-section">
      <SectionHeading title="1. Pilih berkas" />
      <div className={preview && preview.sheets.length > 1 ? "import-file-grid import-file-grid--split" : "import-file-grid"}>
        <ImportFileDrop fileName={fileName} disabled={disabled} onFile={onFile} />
        {preview && preview.sheets.length > 1 && (
          <label className="field">
            <span>Lembar Excel</span>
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
        Lembar <code>Transactions</code> dikenali otomatis. Tidak ada yang dicatat sebelum Anda menekan <strong>Impor transaksi</strong>.
      </p>
    </section>
  );
}
