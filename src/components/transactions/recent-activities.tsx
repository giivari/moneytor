"use client";

import type { FinanceActivity } from "@/lib/finance/types";
import { useInspectorSync } from "../shared/ui/inspector";
import { ActivityTable } from "./activity-table";
import { useActivityDetails } from "./use-activity-details";

/** Transaksi terakhir di Beranda: baris, tanggal, dan panel rincian yang sama dengan halaman Transaksi. */
export function RecentActivities({ items, phoneCount }: { items: FinanceActivity[]; /** Di ponsel cukup sebanyak ini. */ phoneCount: number }) {
  const { openDetails, dialogs } = useActivityDetails();
  useInspectorSync("activity:", items, (id) => items.find((item) => `activity:${item.id}` === id), (item, update) => openDetails(item, null, update), true);
  return <>
    <ActivityTable items={items} byDay compact phoneCount={phoneCount} emptyText="Belum ada transaksi tercatat." onOpenDetails={openDetails} />
    {dialogs}
  </>;
}
