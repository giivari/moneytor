"use client";

import { useSyncExternalStore } from "react";
import { normalizeSearch } from "@/lib/finance/activity-search";

/**
 * Kata pencarian daftar Transaksi disimpan di bagian "#cari=" pada alamat. Browser tidak mengirim bagian itu ke server,
 * jadi katanya tidak masuk log, sedangkan muat ulang serta Kembali dan Maju tetap berfungsi.
 */
const TRANSACTIONS = "/transactions", KEY = "cari", CHANGED = "moneytor:search-location";

export function searchFromHash(hash: string): string {
  return normalizeSearch(new URLSearchParams(hash.replace(/^#/, "")).get(KEY) ?? "");
}

export function searchHash(query: string): string {
  const text = normalizeSearch(query);
  return text ? `#${new URLSearchParams({ [KEY]: text })}` : "";
}

/** Rincian transaksi di atas daftar yang sedang terbuka; saringan pencariannya ikut dipertahankan. */
export function activityHref(id: string): string {
  return `${TRANSACTIONS}?detail=${id}${window.location.pathname === TRANSACTIONS ? window.location.hash : ""}`;
}

/** Membuka semua hasil. Di halaman yang sama cukup mengganti alamat, karena router tidak memberi tahu perubahan "#". */
export function showSearch(query: string, push: (href: string) => void) {
  const href = TRANSACTIONS + searchHash(query);
  if (window.location.pathname !== TRANSACTIONS) { push(href); return; }
  if (href !== window.location.pathname + window.location.search + window.location.hash) window.history.pushState(null, "", href);
  window.dispatchEvent(new Event(CHANGED));
}

/** Menghapus ?detail= tanpa menambah riwayat, sehingga muat ulang tidak membuka rincian yang sudah ditutup. */
export function forgetDetail() {
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);
}

function subscribe(notify: () => void) {
  const events = ["hashchange", "popstate", CHANGED];
  events.forEach((name) => window.addEventListener(name, notify));
  return () => events.forEach((name) => window.removeEventListener(name, notify));
}

export function useSearchLocation(): string {
  return useSyncExternalStore(subscribe, () => searchFromHash(window.location.hash), () => "");
}
