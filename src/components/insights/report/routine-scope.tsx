"use client";

import { useId, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Info } from "@phosphor-icons/react";
import type { NonRoutineItem } from "@/lib/analytics/types";
import { ROUTINE_ONLY, type RoutineScope } from "@/lib/analytics/presentation";
import { activityNote } from "@/lib/finance/activity-title";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { CategoryMark } from "../../shared/ui/category-mark";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { FormSheet } from "../../shared/ui/form-sheet";
import { ICON_SM } from "../../shared/ui/icon-size";
import { afterBackLayer } from "../../shared/ui/use-back-layer";

/**
 * Satu baris di bawah angka ringkasan: berapa yang tidak rutin (mengetuknya membuka daftarnya) dan sakelar "Sertakan" untuk semua pola
 * sekaligus. Hanya di sini tertulis "hanya transaksi rutin". Tidak tampil bila memang tidak ada transaksi tidak rutin.
 */
export function RoutineRow({ scope, onChange }: { scope: RoutineScope; onChange: (include: boolean) => void }) {
  const id = useId();
  const [explained, setExplained] = useState(false);
  if (!scope.any) return null;
  const { spending, income } = scope, count = spending.items.length + income.items.length;
  return <div className="insight-routine">
    <div className="insight-routine-row">
      <div className="insight-routine-copy">
        {count > 0 ? <ShareButton scope={scope} count={count} /> : <span>Tidak rutin: tidak ada di periode ini</span>}
        {scope.routineOnly && <small>Pola: {ROUTINE_ONLY}</small>}
      </div>
      <button type="button" className="info-button" aria-label="Penjelasan tidak rutin" title="Penjelasan tidak rutin" aria-expanded={explained} aria-controls={id} onClick={() => setExplained(!explained)}><Info size={ICON_SM} aria-hidden="true" /></button>
      <label className="switch-row insight-routine-switch">
        <span aria-hidden="true">Sertakan</span>
        <input type="checkbox" role="switch" aria-label="Sertakan tidak rutin" aria-describedby={id} checked={!scope.routineOnly} onChange={(event) => onChange(event.target.checked)} />
      </label>
    </div>
    <p id={id} className="insight-routine-about" hidden={!explained}>Angka ringkasan selalu menghitung semuanya. &ldquo;Sertakan&rdquo; menentukan apakah yang tidak rutin ikut dihitung di rata-rata, tren, komposisi, dan perbandingan.</p>
  </div>;
}

function ShareButton({ scope: { spending, income }, count }: { scope: RoutineScope; count: number }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const first = (spending.items[0] ?? income.items[0])!, both = spending.items.length > 0 && income.items.length > 0;
  const today = dayKey(new Date()), money = (value: string) => formatMinor(value, first.currency, first.exponent);
  // Lembarnya ditutup dulu, supaya tombol Kembali dari Transaksi langsung ke Analitik.
  const go = (href: string) => (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setOpen(false);
    afterBackLayer(() => router.push(href));
  };
  const row = (item: NonRoutineItem) => {
    const name = activityNote(item.note) || item.categoryName || (item.kind === "refund" ? "Refund" : item.kind === "income" ? "Pemasukan" : "Pengeluaran");
    const context = [dayText(dayKey(item.occurredAt), today), item.kind === "refund" && "Refund", item.categoryName !== name && item.categoryName, item.accountName].filter(Boolean).join(" · ");
    const href = `/transactions?detail=${item.id}`;
    return <li key={item.id}><Link className="list-row" href={href} onClick={go(href)} title={`${name}\n${context}`}>
      <CategoryMark rootId={item.categoryRootId} />
      <span className="list-copy"><span className="list-line"><strong>{name}</strong><FinancialAmount value={money(item.amountMinor)} /></span><small className="list-cut">{context}</small></span>
    </Link></li>;
  };
  return <>
    <button type="button" className="text-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span>Tidak rutin {both
        ? <span className="wide-only">belanja <FinancialAmount as="span" value={money(spending.totalMinor)} />, pemasukan <FinancialAmount as="span" value={money(income.totalMinor)} /> </span>
        : <><FinancialAmount as="span" value={money((spending.items.length ? spending : income).totalMinor)} /> </>}· {count} transaksi</span>
    </button>
    {open && <FormSheet full title="Transaksi tidak rutin" onClose={() => setOpen(false)}>
      <div className="form-sheet-rows">{[{ name: "Belanja", ...spending }, { name: "Pemasukan", ...income }].filter((group) => group.items.length).map((group) => <section key={group.name}>
        <h3 className="list-band"><span>{group.name}</span><FinancialAmount value={money(group.totalMinor)} /></h3>
        <ul className="list-rows">{group.items.map(row)}</ul>
      </section>)}</div>
    </FormSheet>}
  </>;
}
