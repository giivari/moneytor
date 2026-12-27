"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CaretRight, Tag, Wallet } from "@phosphor-icons/react";
import type { AnalyticsExpenseItem, DimensionRow } from "@/lib/analytics/types";
import { plotPercent, wholePercent } from "@/lib/analytics/presentation";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { activityNote } from "@/lib/finance/activity-title";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { AppLink } from "../../shared/layout/app-link";
import { CategoryMark, Mark } from "../../shared/ui/category-mark";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { FormSheet } from "../../shared/ui/form-sheet";
import { ICON_SM } from "../../shared/ui/icon-size";
import { ProviderBrandMark } from "../../shared/ui/provider-brand-mark";
import { Chip } from "../../shared/ui/ui";
import { afterBackLayer } from "../../shared/ui/use-back-layer";
import { clampSpendingMinor } from "../insights-visuals";
import { AccountMutationTable } from "./account-mutation-table";

/** Hanya untuk ikon: kategori utama tiap kategori, dan penyedia tiap akun. Tidak ikut di laporan. */
export type InsightsLooks = Readonly<{ categoryRoots: Record<string, string>; providers: Record<string, string> }>;
const TOP = 8, ACCOUNTS = 5;

/** Lembarnya ditutup dulu, supaya tombol Kembali dari Transaksi langsung ke Analitik. */
export function useSheetLink(close: () => void) {
  const router = useRouter();
  return (href: string) => (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    close();
    afterBackLayer(() => router.push(href));
  };
}

const bySize = (a: AnalyticsExpenseItem, b: AnalyticsExpenseItem) => {
  const gap = BigInt(b.spendingMinor) - BigInt(a.spendingMinor);
  return gap > 0n ? 1 : gap < 0n ? -1 : b.occurredAt.localeCompare(a.occurredAt);
};

function ExpenseRow({ item, looks, onClick }: { item: AnalyticsExpenseItem; looks?: InsightsLooks; onClick?: (event: MouseEvent) => void }) {
  const name = activityNote(item.note) || item.categoryName || "Pengeluaran", money = (value: string) => formatMinor(value, item.currency, item.exponent);
  const context = [dayText(dayKey(item.occurredAt), dayKey(new Date())), item.categoryName ?? "Tanpa kategori", item.sourceName].join(" · ");
  return <li><Link className="list-row insight-expense" href={`/transactions?detail=${item.id}`} title={`${name}\n${context}`} onClick={onClick}>
    <CategoryMark rootId={item.categoryId && (looks?.categoryRoots[item.categoryId] ?? item.categoryId)} />
    <span className="list-copy"><span className="insight-expense-name"><strong>{name}</strong>{item.nonRoutine && <Chip tone="neutral">Tidak rutin</Chip>}</span><small className="list-cut">{context}</small></span>
    <span className="insight-expense-value"><FinancialAmount value={money(item.spendingMinor)} />
      {BigInt(item.refundedMinor ?? "0") > 0n && <small>Setelah refund {money(clampSpendingMinor(item.netMinor ?? item.spendingMinor))}</small>}</span>
  </Link></li>;
}

/** Tampilan Rincian: pengeluaran terbesar di kiri, belanja per akun dan pintu ke rincian lain di kanan. */
export function SpendingDetails({ expenses, accounts, totalMinor, currency, exponent, looks }: {
  expenses: readonly AnalyticsExpenseItem[]; accounts: DimensionRow[]; /** Total belanja periode ini. */ totalMinor: string; currency: string; exponent: number; looks?: InsightsLooks;
}) {
  const [open, setOpen] = useState<"expenses" | "uncategorized" | "accounts" | null>(null);
  const close = () => setOpen(null), go = useSheetLink(close);
  const sorted = [...expenses].sort(bySize), uncategorized = sorted.filter((item) => item.categoryId === null);
  const total = BigInt(clampSpendingMinor(totalMinor));
  const payers = accounts.filter((row) => BigInt(row.spendingMinor) > 0n).sort((a, b) => BigInt(b.spendingMinor) > BigInt(a.spendingMinor) ? 1 : BigInt(b.spendingMinor) < BigInt(a.spendingMinor) ? -1 : a.key.localeCompare(b.key));
  const rows = (items: readonly AnalyticsExpenseItem[]) => <ul className="list-rows">{items.map((item) => <ExpenseRow key={item.id} item={item} looks={looks} onClick={go(`/transactions?detail=${item.id}`)} />)}</ul>;
  const sheet = (title: string, content: ReactNode) => <FormSheet full title={title} onClose={close}><div className="form-sheet-rows">{content}</div></FormSheet>;
  return <div className="insight-two">
    <section className="surface insight-list-card" aria-label="Pengeluaran terbesar">
      <header className="card-head"><h2>Pengeluaran terbesar</h2>{sorted.length > TOP && <button type="button" className="text-link" aria-haspopup="dialog" onClick={() => setOpen("expenses")}>Lihat semua ({sorted.length})</button>}</header>
      {sorted.length ? <ul className="list-rows">{sorted.slice(0, TOP).map((item) => <ExpenseRow key={item.id} item={item} looks={looks} />)}</ul> : <p className="finance-empty-inline">Belum ada pengeluaran pada periode ini.</p>}
    </section>
    <div className="insight-column">
      <section className="surface insight-list-card" aria-label="Belanja per akun">
        <header className="card-head"><h2>Belanja per akun</h2>{accounts.length > 0 && <button type="button" className="text-link" aria-haspopup="dialog" onClick={() => setOpen("accounts")}>Mutasi akun</button>}</header>
        {payers.length ? <ul className="list-rows">{payers.slice(0, ACCOUNTS).map((row) => <li key={row.key} className="list-row insight-payer">
          <ProviderBrandMark mark={resolveProviderMark(looks?.providers[row.id ?? ""] ?? null, row.name, "blue")} />
          <span className="list-copy"><strong className="list-cut" title={row.name}>{row.name}{row.archived && " · Diarsipkan"}</strong><span className="ui-meter" aria-hidden="true"><span style={{ width: `${plotPercent(row.spendingMinor, total)}%` }} /></span></span>
          <FinancialAmount value={formatMinor(row.spendingMinor, currency, exponent)} /><small>{wholePercent(BigInt(row.spendingMinor), total)}</small>
        </li>)}</ul> : <p className="finance-empty-inline">Belum ada belanja pada periode ini.</p>}
      </section>
      <section className="surface insight-list-card insight-doors" aria-label="Rincian lain">
        <ul className="list-rows">
          {uncategorized.length > 0 && <li className="list-row"><Mark><Tag size={ICON_SM} /></Mark><strong className="list-cut">{uncategorized.length} pengeluaran tanpa kategori</strong>
            <button type="button" className="finance-secondary" aria-haspopup="dialog" onClick={() => setOpen("uncategorized")}>Lengkapi</button></li>}
          <li><AppLink href="/assets" className="list-row"><Mark><Wallet size={ICON_SM} /></Mark><strong className="list-cut">Posisi aset &amp; investasi</strong><CaretRight size={ICON_SM} aria-hidden="true" /></AppLink></li>
        </ul>
      </section>
    </div>
    {open === "expenses" && sheet("Pengeluaran terbesar", rows(sorted))}
    {open === "uncategorized" && sheet("Tanpa kategori", rows(uncategorized))}
    {open === "accounts" && sheet("Mutasi akun", <div className="insight-sheet-table"><AccountMutationTable rows={accounts} /><p className="insight-note">Mutasi bersih = pemasukan + transfer masuk − belanja dan biaya − transfer keluar, pada periode terpilih.</p></div>)}
  </div>;
}
