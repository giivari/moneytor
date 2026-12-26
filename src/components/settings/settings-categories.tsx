"use client";

import { useState } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { CatalogManager } from "../catalog-manager";
import { useFolderPanelShown } from "../shared/layout/folder-panel";
import { LoadingIndicator } from "../shared/ui/loading-indicator";

/** Kategori di /settings. Ratusan kontrolnya baru dibuat saat panel terlihat, jadi ponsel hanya memuat daftar. Sesudah itu tetap terpasang supaya isian tidak hilang. */
export function SettingsCategories({ items }: { items: CatalogRecord[] }) {
  const shown = useFolderPanelShown();
  const [opened, setOpened] = useState(false);
  if (shown && !opened) setOpened(true);
  return opened ? <CatalogManager catalog="transactionCategories" items={items} /> : <LoadingIndicator>Memuat kategori…</LoadingIndicator>;
}
