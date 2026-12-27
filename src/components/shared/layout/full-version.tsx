"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { CaretLeft } from "@phosphor-icons/react";
import { ICON_SM } from "../ui/icon-size";
import { AppLink } from "./app-link";
import { useActiveFolder } from "./folder-panel";
import { rememberFullVersion } from "./folder-preference";
import { activeArea, hasFullVersion } from "./navigation";

/**
 * Ponsel menampilkan versi ringkas. "Buka versi lengkap" memunculkan sisanya (`.full-only`) sampai pemilik kembali ke versi
 * ringkas atau menutup tab; laptop selalu lengkap (docs/FRONTEND.md, "Aturan halaman ponsel").
 */
function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-full"] });
  return () => observer.disconnect();
}
export const useFullVersion = () => useSyncExternalStore(subscribe, () => document.documentElement.hasAttribute("data-full"), () => false);

/** Tampilan yang hanya ada di versi lengkap, dibuka langsung dari alamat atau tautan: ponselnya ikut menjadi lengkap. */
export function FullVersionGuard() {
  const only = Boolean(useActiveFolder()?.active.full);
  useEffect(() => { if (only) rememberFullVersion(true); }, [only]);
  return null;
}

/** Kembali ke versi ringkas. Dari tampilan yang tidak ada di sana, sekaligus ke tampilan pertama modulnya. */
export function CompactVersionLink({ className = "text-link" }: { className?: string }) {
  const open = useActiveFolder(), home = open?.folder.home ?? open?.folder.views[0]?.href;
  const label = <><CaretLeft size={ICON_SM} aria-hidden="true" />Kembali ke versi ringkas</>;
  const leave = () => { rememberFullVersion(false); window.scrollTo(0, 0); };
  return open?.active.full && home ? <AppLink href={home} className={className} onClick={leave}>{label}</AppLink> : <button type="button" className={className} onClick={leave}>{label}</button>;
}

/** Di bawah setiap halaman ponsel yang punya bagian tersembunyi. */
export function FullVersionFoot() {
  const area = activeArea(usePathname() ?? "");
  if (!hasFullVersion(area)) return null;
  return <div className="full-version phone-only">
    <button type="button" className="text-link compact-only" onClick={() => { rememberFullVersion(true); window.scrollTo(0, 0); }}>Buka versi lengkap</button>
    <span className="full-only"><CompactVersionLink /></span>
  </div>;
}
