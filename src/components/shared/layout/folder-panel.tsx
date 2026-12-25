"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CaretDoubleLeft, CaretDoubleRight } from "@phosphor-icons/react";
import { searchFromHash, showSearch } from "../list/use-search-location";
import { ICON_SM } from "../ui/icon-size";
import { AppLink } from "./app-link";
import { DraftCount } from "./draft-count";
import { rememberFolderPanel } from "./folder-preference";
import { activeFolder, type Folder, type FolderView } from "./navigation";

/**
 * Navigasi kedua di dalam modul. Panel (>= 1280px) dan baris geser memuat pilihan yang sama;
 * folder-panel.css menampilkan tepat satu di antaranya.
 */
export function useActiveFolder() {
  const pathname = usePathname() ?? "", view = useSearchParams()?.get("view");
  return activeFolder(pathname, view);
}

/** Tampilan yang berbagi halaman cukup mengganti alamat: tanpa memuat ulang data, dan isian yang terbuka tidak hilang. */
function switchView(event: MouseEvent<HTMLAnchorElement>, item: FolderView, folder: Folder) {
  const { pathname, search, hash } = window.location;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // "Semua" saat ada pencarian menghapus pencariannya; router tidak memberi tahu perubahan "#".
  if (item.href === pathname && searchFromHash(hash)) { event.preventDefault(); showSearch("", () => {}); return; }
  if (item.href.split("?")[0] !== pathname || !folder.views.some((entry) => entry.view)) return;
  event.preventDefault();
  if (item.href !== pathname + search) window.history.pushState(null, "", item.href);
}

function FolderLinks({ className }: { className: string }) {
  const open = useActiveFolder();
  if (!open) return null;
  return <>{open.folder.views.map((item) => {
    const current = item === open.active;
    return <AppLink key={item.href} href={item.href} className={className} aria-current={current ? "page" : undefined}
      onClick={(event) => switchView(event, item, open.folder)}><span>{item.label}</span>{item.drafts && <DraftCount />}</AppLink>;
  })}</>;
}

/** Fokus pindah ke tombol pasangannya, karena tombol yang baru ditekan ikut tersembunyi. */
function toggle(collapsed: boolean) {
  rememberFolderPanel(collapsed);
  requestAnimationFrame(() => document.querySelector<HTMLElement>(collapsed ? ".folder-expand" : ".folder-collapse")?.focus());
}

export function FolderPanel() {
  const open = useActiveFolder();
  if (!open) return null;
  return <nav id="folder-panel" className="folder-panel" data-tour="folder-nav" aria-label={`Tampilan ${open.folder.label}`}>
    <div className="folder-panel-head">
      <strong>{open.folder.label}</strong>
      <button type="button" className="folder-toggle folder-collapse" onClick={() => toggle(true)} aria-label="Lipat panel tampilan" title="Lipat panel tampilan" aria-expanded="true" aria-controls="folder-panel">
        <CaretDoubleLeft size={ICON_SM} weight="bold" aria-hidden="true" />
      </button>
    </div>
    <FolderLinks className="folder-link" />
  </nav>;
}

/** Baris geser di bawah judul halaman. Setiap halaman yang modulnya punya panel wajib memuatnya. */
export function FolderRow() {
  const open = useActiveFolder(), rowRef = useRef<HTMLDivElement>(null), current = open?.active.href;
  useEffect(() => {
    const row = rowRef.current, item = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && item) row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [current]);
  if (!open) return null;
  return <nav className="folder-row" data-tour="folder-nav" aria-label={`Tampilan ${open.folder.label}`}>
    <button type="button" className="folder-toggle folder-expand" onClick={() => toggle(false)} aria-label="Buka panel tampilan" title="Buka panel tampilan" aria-expanded="false" aria-controls="folder-panel">
      <CaretDoubleRight size={ICON_SM} weight="bold" aria-hidden="true" />
    </button>
    <div className="page-tabs folder-row-links" ref={rowRef}><FolderLinks className="page-tab" /></div>
  </nav>;
}
