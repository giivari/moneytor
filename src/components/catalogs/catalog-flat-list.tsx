"use client";

import { Tag } from "@phosphor-icons/react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import type { CatalogRecord } from "@/lib/finance/types";
import { Mark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { CatalogItemRow, type CatalogRowState } from "./catalog-item-row";

export function CatalogFlatList({ visibleItems, showMarks, ...state }: { visibleItems: CatalogRecord[]; showMarks: boolean } & CatalogRowState) {
  return <div className="list-rows">{visibleItems.map((item) => <CatalogItemRow
    key={item.id}
    item={item}
    mark={showMarks ? <ProviderBrandMark mark={resolveProviderMark(item.displayName)} /> : <Mark><Tag size={ICON_SM} /></Mark>}
    context={item.isBuiltIn ? "Bawaan" : item.isActive ? "Buatan sendiri" : "Dinonaktifkan"}
    lockable={!item.isBuiltIn}
    state={state}
  />)}</div>;
}
