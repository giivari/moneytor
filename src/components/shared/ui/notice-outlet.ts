"use client";

import { useSyncExternalStore } from "react";

/** Dialog yang sedang terbuka; yang terakhir paling atas. Selama ada, pesan kecil tampil di kepalanya, karena halaman di belakangnya tidak bisa disentuh. */
let open: readonly HTMLElement[] = [];
const listeners = new Set<() => void>();

function change(next: readonly HTMLElement[]) {
  open = next;
  listeners.forEach((listener) => listener());
}

export function trackDialog(node: HTMLElement) {
  change([...open, node]);
  return () => change(open.filter((item) => item !== node));
}

/** Kepala dialog teratas, atau null bila tidak ada dialog terbuka. */
export function noticeHeading(): Element | null {
  return open.at(-1)?.querySelector(":scope > .dialog-heading, :scope > .inspector-header") ?? null;
}

export function useNoticeHeading(): Element | null {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    noticeHeading,
    () => null,
  );
}
