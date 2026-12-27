"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { NonRoutineItem } from "@/lib/analytics/types";
import { ROUTINE_ONLY, type RoutineScope } from "@/lib/analytics/presentation";
import { activityNote } from "@/lib/finance/activity-title";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { CategoryMark } from "../../shared/ui/category-mark";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { FormSheet } from "../../shared/ui/form-sheet";
import { SwitchRow } from "../../shared/ui/switch-row";
import { afterBackLayer } from "../../shared/ui/use-back-layer";

type Share = { title: string; items: readonly NonRoutineItem[]; totalMinor: string };

/** Di bawah Total belanja dan Pemasukan: bagian yang tidak rutin. Mengetuknya membuka daftarnya. */
export const NonRoutineShare = (share: Share) => share.items.length ? <ShareButton {...share} first={share.items[0]!} /> : null;

function ShareButton({ title, items, totalMinor, first }: Share & { first: NonRoutineItem }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const today = dayKey(new Date()), money = (value: string) => formatMinor(value, first.currency, first.exponent);
  // Lembarnya ditutup dulu, supaya tombol Kembali dari Transaksi langsung ke Analitik.
  const go = (href: string) => (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setOpen(false);
    afterBackLayer(() => router.push(href));
  };
  return <>
    <button type="button" className="text-link kpi-below" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span>termasuk tidak rutin <FinancialAmount as="span" value={money(totalMinor)} /> ({items.length} transaksi)</span>
    </button>
    {open && <FormSheet full title={title} onClose={() => setOpen(false)}>
      <ul className="list-rows form-sheet-rows">{items.map((item) => {
        const name = activityNote(item.note) || item.categoryName || (item.kind === "refund" ? "Refund" : item.kind === "income" ? "Pemasukan" : "Pengeluaran");
        const context = [dayText(dayKey(item.occurredAt), today), item.kind === "refund" && "Refund", item.categoryName !== name && item.categoryName, item.accountName].filter(Boolean).join(" · ");
        const href = `/transactions?detail=${item.id}`;
        return <li key={item.id}><Link className="list-row" href={href} onClick={go(href)} title={`${name}\n${context}`}>
          <CategoryMark rootId={item.categoryRootId} />
          <span className="list-copy"><span className="list-line"><strong>{name}</strong><FinancialAmount value={money(item.amountMinor)} /></span><small className="list-cut">{context}</small></span>
        </Link></li>;
      })}</ul>
    </FormSheet>}
  </>;
}

/** Satu pilihan untuk semua pola: rata-rata, tren, komposisi, dan perbandingan. Hanya ada bila memang ada transaksi tidak rutin. */
export function RoutineSwitch({ scope, disabled, onChange }: { scope: RoutineScope; disabled?: boolean; onChange: (include: boolean) => void }) {
  if (!scope.any) return null;
  return <div className="insight-routine">
    <SwitchRow label="Sertakan tidak rutin" checked={!scope.routineOnly} disabled={disabled} onChange={onChange}
      hint={`Untuk rata-rata, tren, komposisi, dan perbandingan. Sekarang ${scope.routineOnly ? ROUTINE_ONLY : "semua transaksi"}.`} />
  </div>;
}
