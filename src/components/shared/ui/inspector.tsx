"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { X } from "@phosphor-icons/react";
import { offerFocusReturn } from "@/lib/finance/focus-return";
import { ICON_MD } from "./icon-size";
import { trackDialog } from "./notice-outlet";
import { BackLayer } from "./use-back-layer";
import { useFormMode } from "./use-form-mode";

/**
 * One inspector for every entity. Server components pass the detail as already-rendered JSX, so no
 * financial logic runs here. >= 1280px it is a column beside the page; narrower it overlays as a
 * drawer (tablet) or bottom sheet (phone) with a scrim, focus kept inside, Escape to close.
 */
export type InspectorEntry = { id: string; title: string; subtitle?: string; body: ReactNode };

type InspectorState = {
  entry: InspectorEntry | null;
  open: (entry: InspectorEntry, trigger?: HTMLElement | null) => void;
  /** Replaces the content of the open entry with the same id (fresh data after refresh) without moving focus or the trigger. */
  update: (entry: InspectorEntry) => void;
  /** Closes the entry only when it still shows `id` (its row went away). */
  release: (id: string) => void;
  close: () => void;
};
const InspectorContext = createContext<InspectorState>({ entry: null, open: () => {}, update: () => {}, release: () => {}, close: () => {} });

type InspectorActions = Omit<InspectorState, "entry"> & { /** Isi panel saat ini, untuk dibaca di dalam efek. */ current: () => InspectorEntry | null };
const ActionsContext = createContext<InspectorActions>({ current: () => null, open: () => {}, update: () => {}, release: () => {}, close: () => {} });

export function useInspector() { return useContext(InspectorContext); }
/** Hanya tindakannya, tanpa ikut dirender ulang saat isi panel berubah. Wajib untuk komponen yang isinya `InspectorRow`: isi panel yang dibangun ulang tiap render akan memperbarui panel tanpa henti. */
export function useInspectorActions() { return useContext(ActionsContext); }

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<InspectorEntry | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const openedAt = useRef<string | null>(null);
  const open = useCallback((next: InspectorEntry, trigger?: HTMLElement | null) => { openedAt.current = window.location.pathname; triggerRef.current = trigger ?? null; setEntry(next); }, []);
  const close = useCallback(() => {
    setEntry(null);
    const trigger = triggerRef.current;
    offerFocusReturn(trigger);
    if (trigger?.isConnected) requestAnimationFrame(() => trigger.focus());
  }, []);
  const update = useCallback((next: InspectorEntry) => { setEntry((previous) => (previous && previous.id === next.id ? next : previous)); }, []);
  const release = useCallback((id: string) => { setEntry((previous) => (previous && previous.id === id ? null : previous)); }, []);
  // Pindah halaman menutup panel, kecuali halaman baru itu sendiri yang baru saja membukanya (?detail=).
  useEffect(() => { if (openedAt.current !== pathname) setEntry(null); }, [pathname]);
  const value = useMemo(() => ({ entry, open, update, release, close }), [entry, open, update, release, close]);
  const shown = useRef<InspectorEntry | null>(null);
  useEffect(() => { shown.current = entry; });
  const current = useCallback(() => shown.current, []);
  const actions = useMemo(() => ({ current, open, update, release, close }), [current, open, update, release, close]);
  return <ActionsContext.Provider value={actions}><InspectorContext.Provider value={value}>{children}</InspectorContext.Provider></ActionsContext.Provider>;
}

/**
 * Keeps an open inspector in step with fresh page data. When `source` changes (props after router.refresh()), an entry whose id starts
 * with `prefix` is rebuilt through `apply`; if `find` no longer returns its record (void, archive, deleted) the inspector closes
 * unless `keepWhenMissing` is set (paged lists that may not contain every record).
 */
export function useInspectorSync<T>(prefix: string, source: unknown, find: (entryId: string) => T | undefined,
  apply: (item: T, update: (entry: InspectorEntry) => void) => void, keepWhenMissing = false) {
  const { current, update, close } = useInspectorActions();
  const latest = useRef({ find, apply });
  useEffect(() => { latest.current = { find, apply }; });
  useEffect(() => {
    const entry = current();
    if (!entry?.id.startsWith(prefix)) return;
    const item = latest.current.find(entry.id);
    if (item !== undefined) latest.current.apply(item, update);
    else if (!keepWhenMissing) close();
  }, [source, prefix, keepWhenMissing, current, update, close]);
}

const overlayQuery = "(max-width: 1279px)";

export function InspectorPanel() {
  const { entry, close } = useInspector();
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!entry) return;
    headingRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // A dialog opened from the inspector (editor, confirmation) owns Escape; closing the panel would unmount it and drop its input.
      if (event.key === "Escape") { if (event.defaultPrevented || document.querySelector("dialog[open]")) return; event.preventDefault(); close(); return; }
      if (event.key !== "Tab" || !window.matchMedia(overlayQuery).matches || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex='-1'])")];
      if (!focusable.length) return;
      const first = focusable[0]!, last = focusable[focusable.length - 1]!;
      if (!panelRef.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [entry, close]);
  // Di layar sempit panel menutupi halaman, jadi pesan kecil tampil di kepalanya, bukan di atas tombolnya.
  const shown = entry !== null;
  useEffect(() => (shown && panelRef.current && window.matchMedia(overlayQuery).matches ? trackDialog(panelRef.current) : undefined), [shown]);
  const phone = useFormMode() === "phone";
  if (!entry) return null;
  return <>
    {phone && <BackLayer onBack={close} />}
    <div className="inspector-scrim" onClick={close} aria-hidden="true" />
    <aside ref={panelRef} className="inspector" role="dialog" aria-labelledby="inspector-title">
      <header className="inspector-header">
        <div className="inspector-heading">
          <h2 id="inspector-title" ref={headingRef} tabIndex={-1}>{entry.title}</h2>
          {entry.subtitle && <p>{entry.subtitle}</p>}
        </div>
        <button type="button" className="icon-button" onClick={close} aria-label="Tutup rincian"><X size={ICON_MD} aria-hidden="true" /></button>
      </header>
      <div className="inspector-body">{entry.body}</div>
    </aside>
  </>;
}

type RowState = { show: (trigger: HTMLElement | null) => void; selected: boolean };
const RowContext = createContext<RowState>({ show: () => {}, selected: false });

/**
 * A row that opens the inspector. The row's title is a real button (keyboard, screen readers); a
 * pointer click anywhere else on the row also opens it unless the owner was selecting text to copy.
 */
export function InspectorRow({ id, activityId, title, subtitle, detail, className = "", as = "li", children }: {
  id: string; /** Baris transaksi: disorot setelah transaksinya dicatat atau diubah. */ activityId?: string; title: string; subtitle?: string; detail: ReactNode; className?: string; as?: "li" | "div"; children: ReactNode;
}) {
  const { entry, open, update, release } = useInspector();
  const selected = entry?.id === id;
  const show = useCallback((trigger: HTMLElement | null) => open({ id, title, subtitle, body: detail }, trigger), [open, id, title, subtitle, detail]);
  // The open panel follows this row's fresh detail after router.refresh(), and closes when the row disappears.
  useEffect(() => { if (selected) update({ id, title, subtitle, body: detail }); }, [selected, update, id, title, subtitle, detail]);
  useEffect(() => () => release(id), [release, id]);
  const Element = as;
  return <Element className={`inspector-row ${className}`} data-selected={selected} data-activity-id={activityId} onClick={(event) => {
    const target = event.target as HTMLElement;
    if (target.closest("a,button,input,select,textarea,summary")) return;
    if (window.getSelection()?.toString()) return;
    show(event.currentTarget.querySelector<HTMLElement>("[data-inspector-trigger]"));
  }}>
    <RowContext.Provider value={{ show, selected }}>{children}</RowContext.Provider>
  </Element>;
}

export function InspectorRowButton({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { show, selected } = useContext(RowContext);
  return <button type="button" data-inspector-trigger className={`inspector-row-trigger ${className}`} aria-haspopup="dialog" aria-expanded={selected}
    onClick={(event) => show(event.currentTarget)}>{children}</button>;
}

