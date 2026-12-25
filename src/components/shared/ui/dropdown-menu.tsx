"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { CaretDown, DotsThree } from "@phosphor-icons/react";
import { ICON_MD } from "./icon-size";

/** Tombol dengan menu tindakan. Tanpa `text`, tombolnya "⋯". Isi menu memakai role="menuitem". */
export function DropdownMenu({ label, text, icon, heading, busy = false, error, className = "", children }: {
  label: string; text?: string; icon?: ReactNode; heading?: string; busy?: boolean; error?: string | null; className?: string; children: (close: () => void) => ReactNode;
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
  return <div ref={containerRef} className={`export-dropdown${text ? "" : " command-more"}${className ? ` ${className}` : ""}`} data-open={open} aria-busy={busy}>
    <button ref={buttonRef} type="button" className={text ? "export-trigger-button" : "icon-button"} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={text ? undefined : label} onClick={() => setOpen(!open)}>
      {text ? <>{icon}<span>{text}</span><CaretDown size={12} weight="bold" className="export-trigger-caret" aria-hidden="true" /></> : <DotsThree size={ICON_MD} weight="bold" aria-hidden="true" />}
    </button>
    {error && !open && <p className="export-error finance-error" role="alert">{error}</p>}
    {open && <div className="export-dropdown-menu" role="menu" aria-label={heading ?? label} onKeyDown={onKey}>
      {heading && <strong className="dropdown-heading" aria-hidden="true">{heading}</strong>}
      {children(() => setOpen(false))}
    </div>}
  </div>;
}
