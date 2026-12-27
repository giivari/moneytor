"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { CatalogManager } from "../catalog-manager";
import { PHONE_QUERY } from "../shared/ui/phone-query";

function subscribeWide(notify: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/** Halaman /settings: di laptop Kategori, di ponsel daftar semua setelan (children). Ratusan kontrol kategori baru dibuat di layar yang menampilkannya, lalu tetap terpasang supaya isian tidak hilang. */
export function SettingsCategories({ items, title, children }: { items: CatalogRecord[]; title: ReactNode; children: ReactNode }) {
  const shown = useSyncExternalStore(subscribeWide, () => !window.matchMedia(PHONE_QUERY).matches, () => false);
  const [opened, setOpened] = useState(false);
  if (shown && !opened) setOpened(true);
  return <CatalogManager catalog="transactionCategories" items={items} title={title} home shown={opened}>{children}</CatalogManager>;
}
