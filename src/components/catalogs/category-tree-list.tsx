"use client";

import { useState } from "react";
import { CaretDown, CaretRight } from "@phosphor-icons/react";
import type { CatalogRecord } from "@/lib/finance/types";
import { sortNamed } from "@/lib/list-order";
import { CategoryMark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { CategoryDetails, natureName } from "./category-details";

const byName = (items: CatalogRecord[]) => sortNamed(items, (item) => item.displayName, (item) => item.id);

/** Kategori utama saja; mengetuknya membuka subkategorinya. Semua tindakan ada di rincian (panel samping). */
export function CategoryTreeList({ visibleItems, scopeFilter }: { visibleItems: CatalogRecord[]; scopeFilter: "all" | "expense" | "income" }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpen((previous) => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });

  function row(item: CatalogRecord, children: readonly CatalogRecord[], root?: CatalogRecord) {
    const shown = open.has(item.id), fold = children.length > 0;
    const context = [fold && `${children.length} subkategori`, item.appliesTo === "expense" && `${natureName(item)}${item.natureOverride ? " (diubah)" : ""}`, !item.isBuiltIn && "Buatan sendiri"].filter(Boolean).join(" · ");
    const copy = <span className="list-copy"><strong className="list-cut" title={item.displayName}>{item.displayName}</strong>{context && <small className="list-cut" title={context}>{context}</small>}</span>;
    const Caret = fold && shown ? CaretDown : CaretRight;
    return <InspectorRow key={item.id} id={`category:${item.id}`} as="div" className="list-row settings-category-row" title={item.displayName} subtitle={root ? "Subkategori" : "Kategori"}
      detail={<CategoryDetails key={item.id} item={item} parent={root} childCount={children.length} />}>
      <CategoryMark rootId={item.parentId ?? item.id} />
      {fold ? <button type="button" className="settings-category-open" aria-expanded={shown} onClick={() => toggle(item.id)}>{copy}</button>
        : <InspectorRowButton className="settings-category-open">{copy}</InspectorRowButton>}
      {fold && shown && <InspectorRowButton className="row-action settings-category-detail"><span className="sr-only">{item.displayName}: </span>Rincian</InspectorRowButton>}
      <Caret size={ICON_SM} aria-hidden="true" />
    </InspectorRow>;
  }

  return <>{(["expense", "income"] as const).filter((scope) => scopeFilter === "all" || scopeFilter === scope).map((scope) => {
    const items = visibleItems.filter((item) => item.appliesTo === scope), ids = new Set(items.map((item) => item.id));
    const roots = byName(items.filter((item) => !item.parentId || !ids.has(item.parentId)));
    return roots.length > 0 && <section key={scope}>
      <h2 className="list-band"><span>{scope === "expense" ? "Pengeluaran" : "Pemasukan"}</span><span>{roots.length} kategori</span></h2>
      <div className="list-rows settings-catalog-tree">{roots.map((root) => {
        const children = byName(items.filter((item) => item.parentId === root.id));
        return <div key={root.id}>{row(root, children)}{open.has(root.id) && <div className="settings-category-children">{children.map((child) => row(child, [], root))}</div>}</div>;
      })}</div>
    </section>;
  })}</>;
}
