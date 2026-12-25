"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { activeArea } from "./navigation";
import { QuickAdd } from "./quick-add";

/**
 * Satu baris aksi di atas halaman: Catat di kiri, lalu aksi halaman, lalu "⋯" di kanan. Tetap terlihat saat digulir.
 * Di ponsel Catat ada di dock, jadi baris ini hanya memuat aksi halaman di samping judul (page-header.css).
 */
export function CommandBar({ quiet, children }: { /** Halaman ini punya tombol utama sendiri. */ quiet?: boolean; children?: ReactNode }) {
  const settings = activeArea(usePathname() ?? "") === "settings";
  if (settings && !children) return null;
  return <div className="command-bar" role="group" aria-label="Aksi halaman" data-actions={children ? "yes" : "no"}>
    {!settings && <QuickAdd quiet={quiet} />}
    {children && <div className="page-heading-actions">{children}</div>}
  </div>;
}
