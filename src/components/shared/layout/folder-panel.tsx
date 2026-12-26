"use client";

import { Fragment, useEffect, useRef, useSyncExternalStore, type MouseEvent } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CaretDoubleLeft, CaretDoubleRight, CaretLeft } from "@phosphor-icons/react";
import { searchFromHash, showSearch } from "../list/use-search-location";
import { ICON_SM } from "../ui/icon-size";
import { AppLink } from "./app-link";
import { DraftCount } from "./draft-count";
import { rememberFolderPanel } from "./folder-preference";
import { activeFolder, folderGroups, type Folder, type FolderView } from "./navigation";

/**
 * Navigasi kedua di dalam modul. Panel (>= 1280px) dan baris geser memuat pilihan yang sama;
 * folder-panel.css menampilkan tepat satu di antaranya.
 */
export function useActiveFolder() {
  const pathname = usePathname() ?? "", view = useSearchParams()?.get("view");
  return activeFolder(pathname, view);
}

const WIDE = "(min-width: 1280px)";
function subscribePanel(notify: () => void) {
  const media = window.matchMedia(WIDE), observer = new MutationObserver(notify);
  media.addEventListener("change", notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-folder-panel"] });
  return () => { media.removeEventListener("change", notify); observer.disconnect(); };
}

/** Syarat yang sama dengan folder-panel.css: layar lebar dan panel tidak dilipat pemilik. Di server selalu false. */
export function useFolderPanelShown() {
  return useSyncExternalStore(subscribePanel, () => window.matchMedia(WIDE).matches && document.documentElement.getAttribute("data-folder-panel") !== "collapsed", () => false);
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
  const link = (item: FolderView) => <AppLink key={item.href} href={item.href} className={className} aria-current={item === open.active ? "page" : undefined}
    onClick={(event) => switchView(event, item, open.folder)}><span>{item.label}</span>{item.drafts && <DraftCount />}</AppLink>;
  return <>{folderGroups(open.folder).map(({ title, views }) => title
    ? <div key={title} className="folder-group" role="group" aria-label={title}><span className="folder-group-title" aria-hidden="true">{title}</span>{views.map(link)}</div>
    : <Fragment key="semua">{views.map(link)}</Fragment>)}</>;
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

/** Baris pilihan di bawah judul halaman (PageHeader). Modul dengan halaman daftar sendiri (Setelan) memakai satu tautan kembali, bukan baris geser. */
export function FolderRow() {
  const pathname = usePathname(), open = useActiveFolder(), rowRef = useRef<HTMLDivElement>(null), current = open?.active.href;
  useEffect(() => {
    const row = rowRef.current, item = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && item) row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [current]);
  if (!open) return null;
  const { home, label } = open.folder;
  return <nav className="folder-row" data-tour="folder-nav" data-list={home === pathname || undefined} aria-label={`Tampilan ${label}`}>
    <button type="button" className="folder-toggle folder-expand" onClick={() => toggle(false)} aria-label="Buka panel tampilan" title="Buka panel tampilan" aria-expanded="false" aria-controls="folder-panel">
      <CaretDoubleRight size={ICON_SM} weight="bold" aria-hidden="true" />
    </button>
    {!home ? <div className="page-tabs folder-row-links" ref={rowRef}><FolderLinks className="page-tab" /></div>
      : home !== pathname && <AppLink href={home} className="settings-back"><CaretLeft size={ICON_SM} weight="bold" aria-hidden="true" /> {label}</AppLink>}
  </nav>;
}
