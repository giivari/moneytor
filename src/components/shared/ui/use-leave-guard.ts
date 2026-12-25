"use client";

import { useEffect } from "react";

/** Pertanyaan yang berlaku selama ada isian yang akan hilang; null berarti boleh pergi. */
let question: string | null = null;

/** Untuk pindah halaman lewat kode (router.push). Tautan biasa sudah dijaga oleh hook di bawah. */
export function confirmLeave(): boolean {
  return question === null || window.confirm(question);
}

/** Tautan yang mengganti halaman di tab ini, bukan yang membuka tab baru, mengunduh, atau tetap di halaman yang sama. */
export function leavesPage(event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "target">, here: Pick<Location, "origin" | "pathname">): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
  if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return false;
  // Alamat di luar aplikasi memuat ulang tab, jadi sudah ditanyakan oleh beforeunload.
  return link.origin === here.origin && link.pathname !== here.pathname;
}

/**
 * Meminta konfirmasi sebelum isian hilang: tautan di dalam aplikasi, Kembali, menutup tab, dan muat ulang.
 * Browser menentukan sendiri kalimat untuk menutup tab dan muat ulang.
 */
export function useLeaveGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    question = message;
    let leaving = false;
    const path = window.location.pathname;
    // Kembali tidak bisa dicegah, jadi satu entri tambahan di alamat yang sama menahannya sampai dijawab.
    const hold = () => { if (!window.history.state?.leaveGuard) window.history.pushState({ leaveGuard: true }, "", window.location.href); };
    hold();
    const onClick = (event: MouseEvent) => {
      if (!leavesPage(event, window.location) || confirmLeave()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onPop = () => {
      if (leaving || window.location.pathname !== path || window.history.state?.leaveGuard) return;
      if (confirmLeave()) { leaving = true; window.history.back(); } else hold();
    };
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      question = null;
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [active, message]);
}
