"use client";

import { useState, useSyncExternalStore } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { CatalogManager } from "../catalog-manager";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { PHONE_QUERY } from "../shared/ui/phone-query";

function subscribeWide(notify: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/** Kategori di /settings. Ratusan kontrolnya baru dibuat di layar yang menampilkannya, jadi ponsel hanya memuat daftar. Sesudah itu tetap terpasang supaya isian tidak hilang. */
export function SettingsCategories({ items }: { items: CatalogRecord[] }) {
  const shown = useSyncExternalStore(subscribeWide, () => !window.matchMedia(PHONE_QUERY).matches, () => false);
  const [opened, setOpened] = useState(false);
  if (shown && !opened) setOpened(true);
  return opened ? <CatalogManager catalog="transactionCategories" items={items} /> : <LoadingIndicator>Memuat kategori…</LoadingIndicator>;
}
