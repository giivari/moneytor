"use client";

import { useState, type ReactNode } from "react";
import { DotsThree, FileCsv, FilePdf, FileXls, LockSimple, MagnifyingGlass, Moon, Question, Sun } from "@phosphor-icons/react";
import type { ExportDatasetKind } from "@/lib/exports/service";
import { ScreenLockAction } from "../../screen-lock";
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
  /** Di "⋯" juga di laptop. */ more?: boolean; /** Tidak ditawarkan di ponsel. */ laptop?: boolean; /** Hanya di "⋯" ponsel; di laptop tombolnya ada di tampilan lain. */ phone?: boolean; tour?: string;
};
export type PageExports = { dataset: ExportDatasetKind; label: string };

const FORMATS = [
  { format: "pdf", title: "e-Statement (.pdf)", detail: "Laporan siap cetak", Icon: FilePdf },
  { format: "xlsx", title: "Excel Workbook (.xlsx)", detail: "Spreadsheet kolom terformat", Icon: FileXls },
  { format: "csv", title: "Tabel CSV (.csv)", detail: "Data mentah UTF-8 / kompatibel", Icon: FileCsv },
] as const;

/** Tindakan halaman di laptop: yang sering dipakai berupa tombol, sisanya dan ekspor di "⋯". */
export function PageActions({ actions: all, exports }: { actions: readonly PageAction[]; exports?: PageExports }) {
  const actions = all.filter((action) => !action.phone);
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

/** Ponsel: cari, sembunyikan nominal, dan "⋯" di kanan judul. Tindakan halaman, kunci layar, tema, dan bantuan ada di lembar "⋯"; ekspor hanya di laptop. */
export function PhoneTools({ title, actions: all }: { title: ReactNode; actions: readonly PageAction[] }) {
  const [open, setOpen] = useState(false), actions = all.filter((action) => !action.laptop);
  const { dark, toggle } = useTheme();
  const close = () => setOpen(false);
  // Dialog dan panduan dibuka setelah lembarnya benar-benar tertutup, supaya tombol Kembali tetap satu lapisan satu ketukan.
  const run = (action: () => void) => () => { close(); afterBackLayer(action); };
  return <div className="phone-tools phone-only">
    <button type="button" className="tool-button mobile-search-btn" aria-label="Cari transaksi atau akun" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))}><MagnifyingGlass size={ICON_MD} aria-hidden="true" /></button>
    <PrivacyAmountToggle className="tool-button" />
    <button type="button" className="tool-button" aria-label="Menu halaman" aria-haspopup="dialog" onClick={() => setOpen(true)}><DotsThree size={24} weight="bold" aria-hidden="true" /></button>
    {open && <FormSheet title={typeof title === "string" ? title : "Menu"} onClose={close}>
      <div className="page-menu">
        {actions.map((action) => action.href
          ? <AppLink key={action.label} href={action.href} className="page-menu-item" aria-disabled={action.disabled} onClick={(event) => { if (action.disabled) event.preventDefault(); else close(); }}>{action.icon}<span>{action.label}</span></AppLink>
          : <button key={action.label} type="button" className="page-menu-item" disabled={action.disabled} onClick={run(() => action.onClick?.())}>{action.icon}<span>{action.label}</span></button>)}
        {actions.length > 0 && <hr />}
        <ScreenLockAction>{(lock) => <button type="button" className="page-menu-item" onClick={run(lock)}><LockSimple size={ICON_MD} aria-hidden="true" /><span>Kunci layar</span></button>}</ScreenLockAction>
        <button type="button" className="page-menu-item" aria-pressed={dark} onClick={toggle}>{dark ? <Moon size={ICON_MD} aria-hidden="true" /> : <Sun size={ICON_MD} aria-hidden="true" />}<span>Tema</span><small>{dark ? "Gelap" : "Terang"}</small></button>
        <button type="button" className="page-menu-item" onClick={run(() => window.dispatchEvent(new Event(OPEN_HELP_EVENT)))}><Question size={ICON_MD} aria-hidden="true" /><span>Bantuan</span></button>
      </div>
    </FormSheet>}
  </div>;
}
