"use client";

import { useState, useSyncExternalStore } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { CatalogManager } from "../catalog-manager";
import { LoadingIndicator } from "../shared/ui/loading-indicator";

const WIDE = "(min-width: 768px)";
function subscribeWide(notify: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/** Kategori di /settings. Ratusan kontrolnya baru dibuat di layar yang menampilkannya, jadi ponsel hanya memuat daftar. Sesudah itu tetap terpasang supaya isian tidak hilang. */
export function SettingsCategories({ items }: { items: CatalogRecord[] }) {
  const shown = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
  const [opened, setOpened] = useState(false);
  if (shown && !opened) setOpened(true);
  return opened ? <CatalogManager catalog="transactionCategories" items={items} /> : <LoadingIndicator>Memuat kategori…</LoadingIndicator>;
}
