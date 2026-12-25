"use client";

import { DownloadSimple, FileCsv, FilePdf, FileXls } from "@phosphor-icons/react";
import type { ExportDatasetKind } from "@/lib/exports/service";
import { DropdownMenu } from "./dropdown-menu";
import { useExportDownload } from "./export-download";

/** Unduhan satu modul. `more` menaruhnya di menu "⋯" pada baris perintah. */
export function ExportMenuButton({ dataset, label = "Ekspor", more = false }: { dataset: ExportDatasetKind; label?: string; more?: boolean }) {
  const { pending, error, download } = useExportDownload();
  return (
    <DropdownMenu
      label={more ? "Aksi lain" : `${label} (PDF, Excel, CSV)`}
      text={more ? undefined : label}
      heading={more ? label : undefined}
      icon={<DownloadSimple size={15} weight="bold" aria-hidden="true" />}
      busy={pending}
      error={error}
    >
      {(close) => <>
        <a
          href={`/api/exports/download?type=${dataset}&format=pdf`}
          download
          className="export-dropdown-item"
          role="menuitem"
          onClick={(event) => { close(); void download(event); }}
        >
          <span className="export-dropdown-badge" data-format="pdf">
            <FilePdf size={16} weight="duotone" aria-hidden="true" />
            <span>PDF</span>
          </span>
          <span className="export-dropdown-copy">
            <strong>e-Statement (.pdf)</strong>
            <small>Laporan siap cetak</small>
          </span>
        </a>
        <a
          href={`/api/exports/download?type=${dataset}&format=xlsx`}
          download
          className="export-dropdown-item"
          role="menuitem"
          onClick={(event) => { close(); void download(event); }}
        >
          <span className="export-dropdown-badge" data-format="xlsx">
            <FileXls size={16} weight="duotone" aria-hidden="true" />
            <span>XLSX</span>
          </span>
          <span className="export-dropdown-copy">
            <strong>Excel Workbook (.xlsx)</strong>
            <small>Spreadsheet kolom terformat</small>
          </span>
        </a>
        <a
          href={`/api/exports/download?type=${dataset}&format=csv`}
          download
          className="export-dropdown-item"
          role="menuitem"
          onClick={(event) => { close(); void download(event); }}
        >
          <span className="export-dropdown-badge" data-format="csv">
            <FileCsv size={16} weight="duotone" aria-hidden="true" />
            <span>CSV</span>
          </span>
          <span className="export-dropdown-copy">
            <strong>Tabel CSV (.csv)</strong>
            <small>Data mentah UTF-8 / kompatibel</small>
          </span>
        </a>
      </>}
    </DropdownMenu>
  );
}
