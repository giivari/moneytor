"use client";

import { useState, type ReactNode } from "react";
import { DotsThree, DownloadSimple, FileCsv, FilePdf, FileXls, MagnifyingGlass, Moon, Question, Sun } from "@phosphor-icons/react";
import type { ExportDatasetKind } from "@/lib/exports/service";
import { DropdownMenu } from "../ui/dropdown-menu";
import { useExportDownload } from "../ui/export-download";
import { FormSheet } from "../ui/form-sheet";
import { ICON_MD } from "../ui/icon-size";
import { afterBackLayer } from "../ui/use-back-layer";
import { AppLink } from "./app-link";
import { PrivacyAmountToggle } from "./privacy-toggle";
import { OPEN_HELP_EVENT, OPEN_SEARCH_EVENT } from "./shell-events";
import { useTheme } from "./theme-toggle";

export type PageAction = {
  label: string; icon?: ReactNode; onClick?: () => void; href?: string; disabled?: boolean; /** Penjelasan pendek di menu. */ detail?: string;
  /** Di "⋯" juga di laptop. */ more?: boolean; /** Di ponsel hanya ada di versi lengkap. */ full?: boolean; tour?: string;
};
export type PageExports = { dataset: ExportDatasetKind; label: string };

const FORMATS = [
  { format: "pdf", name: "PDF", title: "e-Statement (.pdf)", detail: "Laporan siap cetak", Icon: FilePdf },
  { format: "xlsx", name: "Excel", title: "Excel Workbook (.xlsx)", detail: "Spreadsheet kolom terformat", Icon: FileXls },
  { format: "csv", name: "CSV", title: "Tabel CSV (.csv)", detail: "Data mentah UTF-8 / kompatibel", Icon: FileCsv },
] as const;

/** Tindakan halaman di laptop: yang sering dipakai berupa tombol, sisanya dan ekspor di "⋯". */
export function PageActions({ actions, exports }: { actions: readonly PageAction[]; exports?: PageExports }) {
  const { pending, error, download } = useExportDownload();
  const more = actions.filter((action) => action.more);
  return <>
    {actions.filter((action) => !action.more).map(({ label, icon, href, onClick, disabled, tour }) => href
      ? <AppLink key={label} href={href} className="finance-secondary" data-tour={tour} aria-disabled={disabled} onClick={(event) => { if (disabled) event.preventDefault(); }}>{icon}<span>{label}</span></AppLink>
      : <button key={label} type="button" className="finance-secondary" data-tour={tour} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>)}
    {(more.length > 0 || exports) && <DropdownMenu label="Aksi lain" busy={pending} error={error}>{(close) => <>
      {more.map((action) => <button key={action.label} type="button" className="page-menu-item" role="menuitem" disabled={action.disabled} onClick={() => { close(); action.onClick?.(); }}>
        {action.icon}<span><strong>{action.label}</strong>{action.detail && <small>{action.detail}</small>}</span>
      </button>)}
      {exports && <strong className="dropdown-heading" aria-hidden="true">{exports.label}</strong>}
      {exports && FORMATS.map(({ format, title, detail, Icon }) => <a key={format} href={`/api/exports/download?type=${exports.dataset}&format=${format}`} download className="page-menu-item" role="menuitem" onClick={(event) => { close(); void download(event); }}>
        <Icon size={ICON_MD} aria-hidden="true" /><span><strong>{title}</strong><small>{detail}</small></span>
      </a>)}
    </>}</DropdownMenu>}
  </>;
}

/** Ponsel: cari, sembunyikan nominal, dan "⋯" di kanan judul. Tindakan halaman, tema, dan bantuan ada di lembar "⋯". */
export function PhoneTools({ title, actions, exports }: { title: ReactNode; actions: readonly PageAction[]; exports?: PageExports }) {
  const [open, setOpen] = useState<"menu" | "exports" | null>(null);
  const { dark, toggle } = useTheme();
  const { error, download } = useExportDownload();
  const close = () => setOpen(null);
  // Dialog dan panduan dibuka setelah lembarnya benar-benar tertutup, supaya tombol Kembali tetap satu lapisan satu ketukan.
  const run = (action: () => void) => () => { close(); afterBackLayer(action); };
  return <div className="phone-tools phone-only">
    <button type="button" className="tool-button mobile-search-btn" aria-label="Cari transaksi atau akun" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))}><MagnifyingGlass size={ICON_MD} aria-hidden="true" /></button>
    <PrivacyAmountToggle className="tool-button" />
    <button type="button" className="tool-button" aria-label="Menu halaman" aria-haspopup="dialog" onClick={() => setOpen("menu")}><DotsThree size={24} weight="bold" aria-hidden="true" /></button>
    {error && <p className="finance-error phone-tools-error" role="alert">{error}</p>}
    {open === "menu" && <FormSheet title={typeof title === "string" ? title : "Menu"} onClose={close}>
      <div className="page-menu">
        {actions.map((action) => action.href
          ? <AppLink key={action.label} href={action.href} className={`page-menu-item${action.full ? " full-only" : ""}`} aria-disabled={action.disabled} onClick={(event) => { if (action.disabled) event.preventDefault(); else close(); }}>{action.icon}<span>{action.label}</span></AppLink>
          : <button key={action.label} type="button" className={`page-menu-item${action.full ? " full-only" : ""}`} disabled={action.disabled} onClick={run(() => action.onClick?.())}>{action.icon}<span>{action.label}</span></button>)}
        {exports && <button type="button" className="page-menu-item" onClick={() => setOpen("exports")}><DownloadSimple size={ICON_MD} aria-hidden="true" /><span>Ekspor</span></button>}
        {(actions.length > 0 || exports) && <hr />}
        <button type="button" className="page-menu-item" aria-pressed={dark} onClick={toggle}>{dark ? <Moon size={ICON_MD} aria-hidden="true" /> : <Sun size={ICON_MD} aria-hidden="true" />}<span>Tema</span><small>{dark ? "Gelap" : "Terang"}</small></button>
        <button type="button" className="page-menu-item" onClick={run(() => window.dispatchEvent(new Event(OPEN_HELP_EVENT)))}><Question size={ICON_MD} aria-hidden="true" /><span>Bantuan</span></button>
      </div>
    </FormSheet>}
    {open === "exports" && exports && <FormSheet title={exports.label} upLabel="Kembali ke menu" onUp={() => setOpen("menu")} onClose={close}>
      <div className="page-menu">{FORMATS.map(({ format, name, detail, Icon }) => <a key={format} href={`/api/exports/download?type=${exports.dataset}&format=${format}`} download className="page-menu-item" onClick={(event) => { close(); void download(event); }}>
        <Icon size={ICON_MD} aria-hidden="true" /><span>{name}</span><small>{detail}</small>
      </a>)}</div>
    </FormSheet>}
  </div>;
}
