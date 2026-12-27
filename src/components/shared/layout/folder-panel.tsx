"use client";

import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CaretLeft, List } from "@phosphor-icons/react";
import { searchFromHash, showSearch } from "../list/use-search-location";
import { ICON_MD, ICON_SM } from "../ui/icon-size";
import { AppLink } from "./app-link";
import { DraftCount } from "./draft-count";
import { rememberFolderPanel } from "./folder-preference";
import { activeFolder, folderGroups, type Folder, type FolderView } from "./navigation";

/**
 * Submenu modul. Mulai 1280px panelnya di samping isi dan pilihan pemilik (terbuka atau tertutup) diingat;
 * 768-1279px panel yang sama muncul sebagai laci di atas isi. Keduanya dibuka lewat ☰ di baris judul.
 * Di ponsel tidak ada ruang di samping, jadi pilihannya baris geser di bawah judul (FolderRow).
 */
export function useActiveFolder() {
  const pathname = usePathname() ?? "", view = useSearchParams()?.get("view");
  return activeFolder(pathname, view);
}

const WIDE = "(min-width: 1280px)";
function subscribeMenu(notify: () => void) {
  const media = window.matchMedia(WIDE), observer = new MutationObserver(notify);
  media.addEventListener("change", notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-folder-panel"] });
  return () => { media.removeEventListener("change", notify); observer.disconnect(); };
}

type FolderMenu = { open: boolean; toggle: () => void; close: () => void };
const FolderMenuContext = createContext<FolderMenu>({ open: false, toggle: () => {}, close: () => {} });
export const FolderMenuProvider = FolderMenuContext.Provider;
const focusMenuButton = () => document.querySelector<HTMLElement>(".folder-menu")?.focus();

/** Keadaan submenu untuk AppShell. `folded`: tidak ada ruang di samping (panel detail terbuka), jadi ☰ membuka laci. */
export function useFolderMenu(folded: boolean) {
  const pathname = usePathname();
  const wide = useSyncExternalStore(subscribeMenu, () => window.matchMedia(WIDE).matches, () => true);
  const collapsed = useSyncExternalStore(subscribeMenu, () => document.documentElement.getAttribute("data-folder-panel") === "collapsed", () => false);
  const docked = wide && !folded;
  /** Alamat tempat laci dibuka: pindah halaman menutupnya dengan sendirinya. */
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const drawer = !docked && drawerAt !== null && drawerAt === pathname;
  useEffect(() => {
    if (!drawer) return;
    const outside = (event: PointerEvent) => { if (!(event.target as Element).closest(".folder-panel, .folder-menu")) setDrawerAt(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); setDrawerAt(null); focusMenuButton(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [drawer]);
  const menu = useMemo<FolderMenu>(() => ({
    open: docked ? !collapsed : drawer,
    toggle: () => { if (docked) rememberFolderPanel(!collapsed); else setDrawerAt(drawer ? null : pathname); },
    close: () => { if (drawer) { setDrawerAt(null); focusMenuButton(); } },
  }), [docked, collapsed, drawer, pathname]);
  return { menu, drawer };
}

/** ☰ di kiri judul. Letaknya sama di semua halaman, dengan submenu terbuka maupun tertutup. */
export function FolderMenuButton() {
  const { open, toggle } = useContext(FolderMenuContext), folder = useActiveFolder();
  if (!folder) return null;
  return <button type="button" className="folder-menu" data-tour="folder-nav" onClick={toggle} aria-label="Submenu" title={open ? "Tutup submenu" : "Buka submenu"} aria-expanded={open} aria-controls="folder-panel">
    <List size={ICON_MD} aria-hidden="true" />
  </button>;
}

/** Tampilan yang berbagi halaman cukup mengganti `?view=`: tanpa memuat ulang data; isian dan filter lain di alamat tidak hilang. */
function switchView(event: MouseEvent<HTMLAnchorElement>, item: FolderView, folder: Folder) {
  const { pathname, search, hash } = window.location;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // "Semua" saat ada pencarian menghapus pencariannya; router tidak memberi tahu perubahan "#".
  if (item.href === pathname && searchFromHash(hash)) { event.preventDefault(); showSearch("", () => {}); return; }
  if (item.href.split("?")[0] !== pathname || !folder.views.some((entry) => entry.view)) return;
  event.preventDefault();
  const params = new URLSearchParams(search);
  if (item.view) params.set("view", item.view); else params.delete("view");
  const next = pathname + (params.size ? `?${params}` : "");
  if (next !== pathname + search) window.history.pushState(null, "", next);
}

function FolderLinks({ className }: { className: string }) {
  const open = useActiveFolder(), { close } = useContext(FolderMenuContext);
  if (!open) return null;
  const link = (item: FolderView) => <AppLink key={item.href} href={item.href} className={item.full ? `${className} full-only` : className} aria-current={item === open.active ? "page" : undefined}
    onClick={(event) => { switchView(event, item, open.folder); close(); }}><span>{item.label}</span>{item.drafts && <DraftCount />}</AppLink>;
  return <>{folderGroups(open.folder).map(({ title, views }) => title
    ? <div key={title} className="folder-group" role="group" aria-label={title}><span className="folder-group-title" aria-hidden="true">{title}</span>{views.map(link)}</div>
    : <Fragment key="semua">{views.map(link)}</Fragment>)}</>;
}

/** Tautan di badan halaman ke tampilan lain di halaman yang sama. */
export function FolderViewLink({ view, children }: { view: string; children: ReactNode }) {
  const open = useActiveFolder(), item = open?.folder.views.find((entry) => entry.view === view);
  return <AppLink href={item?.href ?? `?view=${view}`} className="text-link" onClick={(event) => { if (open && item) switchView(event, item, open.folder); }}>{children}</AppLink>;
}

export function FolderPanel() {
  const open = useActiveFolder();
  if (!open) return null;
  return <nav id="folder-panel" className="folder-panel" data-tour="folder-nav" aria-label={`Tampilan ${open.folder.label}`}><FolderLinks className="folder-link" /></nav>;
}

/** Hanya ponsel: baris pilihan di bawah judul, dengan tombol Filter di kanannya. Modul dengan halaman daftar sendiri (Setelan) memakai satu tautan kembali. */
export function FolderRow({ children }: { children?: ReactNode }) {
  const pathname = usePathname(), open = useActiveFolder(), rowRef = useRef<HTMLDivElement>(null), current = open?.active.href;
  useEffect(() => {
    const row = rowRef.current, item = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && item) row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [current]);
  if (!open || open.folder.home === pathname) return null;
  const { home, label, views } = open.folder;
  // Satu tampilan saja di versi ringkas: barisnya tidak perlu tampil (folder-panel.css).
  const single = !home && !children && views.filter((view) => !view.full).length < 2;
  return <nav className="folder-row" data-single={single || undefined} data-tour="folder-nav" aria-label={`Tampilan ${label}`}>
    {home ? <AppLink href={home} className="settings-back"><CaretLeft size={ICON_SM} weight="bold" aria-hidden="true" /> {label}</AppLink>
      : <div className="page-tabs folder-row-links" ref={rowRef}><FolderLinks className="page-tab" /></div>}
    {children && <div className="folder-row-end">{children}</div>}
  </nav>;
}
