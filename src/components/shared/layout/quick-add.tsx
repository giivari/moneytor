"use client";

import { useEffect, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { TransactionEditor } from "@/components/transaction-editor";
import type { AnyActivityKind } from "@/lib/finance/types";
import { ICON_MD } from "../ui/icon-size";
import { opensQuickAdd } from "./quick-add-shortcut";

/**
 * The Catat button. With `kind` the editor opens on "Akun & nominal" with that type chosen; without it, on "Jenis".
 * `quiet` is for pages whose own main action is the one dark button on screen.
 */
export function QuickAdd({ compact = false, quiet = false, kind, label = "Catat" }: { compact?: boolean; quiet?: boolean; kind?: AnyActivityKind; label?: string }) {
  const [open, setOpen] = useState(false);
  const shortcut = kind || compact ? undefined : { title: "Catat transaksi (N)", "aria-keyshortcuts": "N" };
  return <>
    <button className={compact ? "dock-add" : quiet ? "finance-secondary" : "button-primary"} data-tour="quick-add" type="button" onClick={() => setOpen(true)} aria-label={kind ? label : "Catat transaksi"} {...shortcut}>
      {compact ? <><span className="dock-add-glyph"><Plus size={ICON_MD} weight="bold" aria-hidden="true" /></span><span>{label}</span></> : <><Plus size={ICON_MD} weight="bold" aria-hidden="true" /><span>{label}</span></>}
    </button>
    {open && <TransactionEditor onClose={() => setOpen(false)} preset={kind ? { kind } : undefined} />}
  </>;
}

/** Pintasan `N` untuk semua halaman, termasuk Setelan yang tidak menampilkan tombol Catat. */
export function QuickAddShortcut() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!opensQuickAdd(event, document)) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return open ? <TransactionEditor onClose={() => setOpen(false)} /> : null;
}
