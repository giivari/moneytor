"use client";

import { useEffect, useId, useState } from "react";
import { FileArrowUp, FileCsv, FileXls } from "@phosphor-icons/react";
import { ICON_MD } from "../shared/ui/icon-size";

const ACCEPT = ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const accepted = (name: string) => /\.(xlsx|csv)$/i.test(name);

/** Area pilih berkas: klik, papan ketik, atau tarik berkas dari komputer. Berkas selain Excel dan CSV ditolak di sini. */
export function ImportFileDrop({ fileName, disabled, onFile }: { fileName: string | null; disabled: boolean; onFile: (file: File) => void }) {
  const id = useId();
  const [over, setOver] = useState(false), [error, setError] = useState("");
  // Berkas yang jatuh di luar area ini tidak boleh membuka berkasnya dan meninggalkan halaman.
  useEffect(() => {
    const keep = (event: DragEvent) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); };
    window.addEventListener("dragover", keep);
    window.addEventListener("drop", keep);
    return () => { window.removeEventListener("dragover", keep); window.removeEventListener("drop", keep); };
  }, []);
  function take(files: FileList | null) {
    const file = files?.[0];
    if (!file || disabled) return;
    if (files.length > 1) return setError("Pilih satu berkas saja.");
    if (!accepted(file.name)) return setError(`“${file.name}” tidak bisa dibaca. Pakai berkas Excel (.xlsx) atau CSV (.csv).`);
    setError("");
    onFile(file);
  }
  const Icon = !fileName ? FileArrowUp : /\.csv$/i.test(fileName) ? FileCsv : FileXls;
  return <div className="import-drop-field">
    <label className="import-drop" data-over={over || undefined} data-disabled={disabled || undefined}
      onDragEnter={() => setOver(true)} onDragOver={(event) => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? "none" : "copy"; setOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files); }}>
      <Icon size={ICON_MD} aria-hidden="true" />
      <span className="import-drop-copy">
        <strong className="list-cut" title={fileName ?? undefined}>{fileName ?? <><span className="wide-only">Tarik berkas ke sini</span><span className="phone-only">Pilih berkas transaksi</span></>}</strong>
        <small id={`${id}-hint`}>{fileName ? "Tarik berkas lain ke sini untuk menggantinya." : "Excel (.xlsx) atau CSV (.csv)"}</small>
      </span>
      <span className="finance-secondary" aria-hidden="true">{fileName ? "Ganti berkas" : "Pilih berkas"}</span>
      <input type="file" className="sr-only" accept={ACCEPT} disabled={disabled} aria-label={fileName ? `Ganti berkas ${fileName}` : "Pilih berkas transaksi"} aria-describedby={error ? `${id}-error` : `${id}-hint`}
        onChange={(event) => { take(event.target.files); event.target.value = ""; }} />
    </label>
    {error && <p id={`${id}-error`} className="finance-error" role="alert">{error}</p>}
  </div>;
}
