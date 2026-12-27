"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { DotsThree } from "@phosphor-icons/react";
import { ICON_MD } from "./icon-size";

/** Tombol "⋯" dengan menu tindakan. Isi menu memakai role="menuitem". */
export function DropdownMenu({ label, busy = false, error, children }: {
  label: string; busy?: boolean; error?: string | null; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null), buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!containerRef.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    containerRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") { setOpen(false); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = items.findIndex((item) => item === document.activeElement), last = items.length - 1;
    items[event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowDown" ? (index + 1) % items.length : (index + last) % items.length]?.focus();
  }
  return <div ref={containerRef} className="export-dropdown command-more" data-open={open} aria-busy={busy}>
    <button ref={buttonRef} type="button" className="icon-button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
      <DotsThree size={ICON_MD} weight="bold" aria-hidden="true" />
    </button>
    {error && !open && <p className="export-error finance-error" role="alert">{error}</p>}
    {open && <div className="export-dropdown-menu" role="menu" aria-label={label} onKeyDown={onKey}>
      {children(() => setOpen(false))}
    </div>}
  </div>;
}
