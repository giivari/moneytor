"use client";

import { useState } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { categoryTree, searchCategories } from "./category-search";
import type { CategoryUse } from "./last-used";

export const NO_CATEGORY = "none";

/** Daftar kategori yang dipakai semua tampilan pemilih, termasuk yang baru saja dibuat dan belum ada di data halaman. */
export function useCategoryChoices({ kind, value, items, history, savedName }: {
  kind: "expense" | "income"; value: string; items: readonly CatalogRecord[]; history: readonly CategoryUse[]; savedName?: string | null;
}) {
  const [created, setCreated] = useState<CatalogRecord[]>([]);
  const all = [...items, ...created.filter((item) => item.appliesTo === kind && !items.some((known) => known.id === item.id))];
  const tree = categoryTree(all, history);
  const homeOf = (id: string) => tree.find(({ item, children }) => item.id === id || children.some((child) => child.id === id));
  const selected = all.find((item) => item.id === value);
  const home = homeOf(value);
  return {
    all, tree, homeOf,
    parentName: home && home.item.id !== value ? home.item.displayName : null,
    label: value === NO_CATEGORY ? "Tanpa kategori" : selected?.displayName ?? (value ? savedName ?? "Kategori tersimpan" : ""),
    /** Kategori utama yang punya isi ditulis "Makanan (umum)" saat ia sendiri yang bisa dipilih. */
    nameToPick: (item: CatalogRecord) => (tree.some((branch) => branch.item.id === item.id && branch.children.length) ? `${item.displayName} (umum)` : item.displayName),
    search: (query: string) => searchCategories(all, history, query),
    addCreated: (item: CatalogRecord) => setCreated((previous) => [...previous, item]),
  };
}
export type CategoryChoices = ReturnType<typeof useCategoryChoices>;
