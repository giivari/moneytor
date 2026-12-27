"use client";

import { useState, type ReactNode } from "react";
import { CaretRight, Info } from "@phosphor-icons/react";
import type { ActivityTotals } from "@/lib/domain/activity-totals";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_SM } from "../shared/ui/icon-size";

type MonthExpense = { currency: string; exponent: number; expenseMinor: string };

function readSummary(totals: ActivityTotals, monthly: readonly MonthExpense[], currency: string) {
  const month = monthly.find((item) => item.currency === currency) ?? monthly[0];
  const overall = totals.currencies.find((item) => item.currency === currency) ?? totals.currencies[0];
  // Beberapa mata uang tidak dijumlahkan: sebutkan yang dihitung.
  const several = new Set([...totals.currencies, ...monthly].map((item) => item.currency)).size > 1;
  const { expense = 0, income = 0, transfer = 0 } = totals.counts;
  const others = totals.total - expense - income - transfer;
  const signed = (minor: bigint) => (overall ? formatSignedMinor(minor, overall.currency, overall.exponent) : "");
  const net = overall ? BigInt(overall.inMinor) - BigInt(overall.outMinor) : 0n;
  return {
    month: month ? formatMinor(BigInt(month.expenseMinor) < 0n ? "0" : month.expenseMinor, month.currency, month.exponent) : "Rp0",
    monthOnly: several && month ? `, hanya ${month.currency}` : "",
    overallOnly: several && overall ? `, hanya ${overall.currency}` : "",
    flows: overall ? [
      { label: "Masuk", value: signed(BigInt(overall.inMinor)), tone: "pnl-positive" },
      { label: "Keluar", value: signed(-BigInt(overall.outMinor)), tone: "pnl-negative" },
      { label: "Selisih", value: signed(net), tone: net < 0n ? "pnl-negative" : "pnl-positive" },
    ] : [],
    about: [
      `Sepanjang waktu ada ${totals.total} transaksi: ${expense} pengeluaran, ${income} pemasukan, ${transfer} transfer${others > 0 ? `, ${others} lainnya` : ""}.`,
      overall && BigInt(overall.feeMinor) > 0n ? `Keluar sudah termasuk biaya tambahan ${formatMinor(overall.feeMinor, overall.currency, overall.exponent)}.` : "",
      overall ? "Selisih adalah pemasukan dikurangi pengeluaran, bukan perubahan saldo." : "",
    ].filter(Boolean).join(" "),
  };
}
type SummaryProps = { totals: ActivityTotals; monthly: readonly MonthExpense[]; currency: string };

/** Laptop: satu baris, bulan ini lalu sepanjang waktu; penjelasannya di balik ikon info. */
export function ActivitySummaryRow(props: SummaryProps) {
  const { month, monthOnly, overallOnly, flows, about } = readSummary(props.totals, props.monthly, props.currency);
  const [explained, setExplained] = useState(false);
  return (
    <div className="mutasi-summary wide-only" role="group" aria-label="Ringkasan transaksi">
      <p>Belanja bulan ini{monthOnly} <FinancialAmount value={month} /></p>
      <p>
        <span>Sepanjang waktu{overallOnly}</span>
        {flows.map((flow) => <span key={flow.label}>{flow.label} <FinancialAmount value={flow.value} /></span>)}
        <button type="button" className="info-button" aria-label="Penjelasan ringkasan" aria-expanded={explained} aria-controls="mutasi-about" onClick={() => setExplained(!explained)}><Info size={ICON_SM} aria-hidden="true" /></button>
      </p>
      <p id="mutasi-about" className="mutasi-about" hidden={!explained}>{about}</p>
    </div>
  );
}

/** Ponsel: hanya belanja bulan ini; ringkasan lain satu ketukan. `children` tombol Filter. */
export function ActivitySummaryBar({ children, ...props }: SummaryProps & { children: ReactNode }) {
  const { month, monthOnly, overallOnly, flows, about } = readSummary(props.totals, props.monthly, props.currency);
  const [open, setOpen] = useState(false);
  return (
    <div className="mutasi-bar phone-only">
      <button type="button" className="mutasi-month" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>Belanja bulan ini{monthOnly}</span>
        <span><FinancialAmount value={month} /><CaretRight size={ICON_SM} aria-hidden="true" /></span>
      </button>
      {children}
      {open && (
        <FormSheet title="Ringkasan" onClose={() => setOpen(false)}>
          <div className="detail-sheet">
            <dl className="detail-facts">
              <div><dt>Belanja bulan ini{monthOnly}</dt><dd><FinancialAmount value={month} /></dd></div>
              {flows.map((flow) => <div key={flow.label}><dt>{flow.label} sepanjang waktu{overallOnly}</dt><dd><FinancialAmount value={flow.value} className={flow.tone} /></dd></div>)}
            </dl>
            <p className="inspector-note">{about}</p>
          </div>
        </FormSheet>
      )}
    </div>
  );
}
