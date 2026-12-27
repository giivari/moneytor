"use client";

import { useState } from "react";
import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { isEmoneyAccount } from "@/lib/domain/asset-classification";
import { estimateAssetMonthlyYield, formatBpsRate, parseAssetTerms } from "@/lib/domain/asset-terms";
import { isReceivableAsset } from "@/lib/domain/credit";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { receivableMark, receivablePerson } from "@/lib/domain/receivables";
import { formatMinor } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { useInspector } from "../shared/ui/inspector";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { canSettle } from "./asset-inspector";

/** Bunga dan biaya admin per bulan, hanya yang ada. */
function termLines(asset: FinanceAsset): string[] {
  const terms = parseAssetTerms(asset.note);
  const money = (value: bigint) => formatMinor(value, asset.currency, asset.exponent);
  const interest = estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms).netInterestMonthlyMinor;
  return [
    ...(terms.interestRateBps > 0 ? [`Bunga ${formatBpsRate(terms.interestRateBps)}${interest > 0n ? ` · +${money(interest)}/bln` : ""}`] : []),
    ...(terms.adminFeeMinor > 0n ? [`Admin ${money(terms.adminFeeMinor)}/bln`] : []),
  ];
}

export type AccountGroup = Readonly<{ id: string; title: string; /** Keterangan kecil di samping judul. */ note?: string; items: readonly FinanceAsset[]; /** Piutang yang sudah lunas, di balik tautannya. */ settled?: readonly FinanceAsset[] }>;
type RowProps = { onOpen: (asset: FinanceAsset, trigger: HTMLElement) => void; onTopUp: (asset: FinanceAsset) => void; onSettle: (asset: FinanceAsset) => void };

function AccountRow({ asset, onOpen, onTopUp, onSettle }: RowProps & { asset: FinanceAsset }) {
  const { entry } = useInspector();
  const lines = termLines(asset);
  const receivable = isReceivableAsset(asset);
  const name = receivable ? receivablePerson(asset) : asset.displayName, suffix = asset.safeSuffix && `•••• ${asset.safeSuffix}`;
  const context = [asset.providerName, receivable ? "Piutang" : asset.assetTypeName, asset.isActive ? null : "Diarsipkan"].filter(Boolean).join(" · ");
  const brief = [receivable ? "Piutang" : asset.assetTypeName, suffix, lines[0]?.split(" · ")[0], asset.isActive ? null : "Diarsipkan"].filter(Boolean).join(" · ");
  const action = isEmoneyAccount(asset) ? { label: "Top-Up", run: onTopUp } : canSettle(asset) ? { label: "Terima pelunasan", run: onSettle } : null;
  return (
    <li className="list-row assets-row" data-selected={entry?.id === `asset:${asset.id}`}>
      <ProviderBrandMark mark={receivable ? receivableMark(asset) : resolveProviderMark(asset.providerName, asset.displayName, asset.normallySpendable ? "blue" : asset.normallyLiquid ? "cyan" : "violet")} />
      <div className="assets-name">
        {/* Tombolnya membentang ke seluruh baris (CSS). */}
        <button type="button" aria-haspopup="dialog" title={name} onClick={(event) => onOpen(asset, event.currentTarget)}>{name}</button>
        <small className="wide-only" title={context}>{[suffix, context].filter(Boolean).join(" · ")}</small>
        <small className="phone-only">{brief}</small>
      </div>
      {lines.length > 0 && <p className="assets-terms wide-only">{lines.map((line) => <span key={line}>{line}</span>)}</p>}
      {action && <button type="button" className="finance-secondary assets-row-action wide-only" aria-label={`${action.label} ${asset.displayName}`} onClick={() => action.run(asset)}>{action.label}</button>}
      <FinancialAmount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} className={BigInt(asset.balanceMinor) < 0n ? "pnl-negative" : ""} />
    </li>
  );
}

/** Jumlah per mata uang, urut dari akun pertamanya; mata uang berbeda tidak pernah dijumlahkan. */
function groupTotals(items: readonly FinanceAsset[]): string[] {
  const totals = new Map<string, { minor: bigint; exponent: number }>();
  for (const { currency, exponent, balanceMinor } of items) totals.set(currency, { exponent, minor: (totals.get(currency)?.minor ?? 0n) + BigInt(balanceMinor) });
  return [...totals].map(([currency, { minor, exponent }]) => formatMinor(minor, currency, exponent));
}

/** Piutang bersaldo nol: tidak tampil di daftar, tetapi rincian dan riwayatnya tetap bisa dibuka. */
function SettledAccounts({ title, items, ...row }: RowProps & { /** Judul kelompok bila hanya ini isinya. */ title?: string; items: readonly FinanceAsset[] }) {
  const [shown, setShown] = useState(false);
  return <>
    <div className="assets-settled">
      {title && <span>{title}</span>}
      <button type="button" className="text-link" aria-expanded={shown} onClick={() => setShown(!shown)}>Sudah lunas ({items.length})</button>
    </div>
    {shown && <ul className="list-rows">{items.map((asset) => <AccountRow key={asset.id} asset={asset} {...row} />)}</ul>}
  </>;
}

/** Kelompok akun yang bisa dilipat. Kolom biaya, tombol, dan saldo sejajar di semua kelompok; kelompok tanpa akun tidak tampil. */
export function AccountGroups({ groups, ...row }: RowProps & { groups: readonly AccountGroup[] }) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  return groups.map((group) => {
    const settled = group.settled?.length ? group.settled : null;
    if (settled && !group.items.length) return <section className="assets-group" key={group.id} aria-label={group.title}><SettledAccounts title={group.title} items={settled} {...row} /></section>;
    if (!group.items.length) return null;
    const closed = Boolean(collapsed[group.id]), Caret = closed ? CaretRight : CaretDown;
    return (
      <section className="assets-group" key={group.id}>
        <button type="button" className="list-band assets-group-header" aria-expanded={!closed} onClick={() => setCollapsed({ ...collapsed, [group.id]: !closed })}>
          <Caret size={ICON_SM} aria-hidden="true" />
          <span className="assets-group-title">{group.title}{group.note && <small>{group.note}</small>}</span>
          <span className="assets-group-totals">{groupTotals(group.items).map((total) => <FinancialAmount key={total} value={total} />)}</span>
        </button>
        {!closed && <ul className="list-rows">{group.items.map((asset) => <AccountRow key={asset.id} asset={asset} {...row} />)}</ul>}
        {!closed && settled && <SettledAccounts items={settled} {...row} />}
      </section>
    );
  });
}

/** Nominal per bulan: nol ditulis "Rp0" tanpa tanda dan warna. */
export function monthlyAmount(value: bigint, currency: string, exponent: number): { value: string; tone?: "positive" | "negative" } {
  if (value === 0n) return { value: formatMinor(0n, currency, exponent) };
  return { value: `${value > 0n ? "+" : "−"}${formatMinor(value < 0n ? -value : value, currency, exponent)}`, tone: value > 0n ? "positive" : "negative" };
}

function TermRow({ asset, onOpen }: Pick<RowProps, "onOpen"> & { asset: FinanceAsset }) {
  const { entry } = useInspector();
  const terms = parseAssetTerms(asset.note), interest = terms.interestRateBps > 0 ? estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms).netInterestMonthlyMinor : 0n;
  const show = (amount: bigint) => { const { value, tone } = monthlyAmount(amount, asset.currency, asset.exponent); return <FinancialAmount value={value} className={tone ? `pnl-${tone}` : ""} />; };
  const rate = terms.interestRateBps > 0 ? `${formatBpsRate(terms.interestRateBps)} per tahun` : "Tanpa bunga", tax = terms.interestRateBps > 0 ? `Pajak ${formatBpsRate(terms.interestTaxBps)}` : "";
  const context = [asset.providerName, asset.assetTypeName].filter(Boolean).join(" · ");
  return <li className="list-row inspector-row assets-term" data-selected={entry?.id === `asset:${asset.id}`} onClick={(event) => onOpen(asset, event.currentTarget.querySelector("button")!)}>
    <ProviderBrandMark mark={resolveProviderMark(asset.providerName, asset.displayName, asset.normallySpendable ? "blue" : asset.normallyLiquid ? "cyan" : "violet")} />
    <span className="list-copy">
      <button type="button" className="inspector-row-trigger list-cut" aria-haspopup="dialog" title={asset.displayName}><strong>{asset.displayName}</strong></button>
      <small className="list-cut wide-only" title={context}>{context}</small>
      <small className="list-cut phone-only">{rate}{terms.adminFeeMinor > 0n && ` · admin ${formatMinor(terms.adminFeeMinor, asset.currency, asset.exponent)}`}</small>
    </span>
    <span className="list-copy wide-only"><span className="list-cut">{rate}</span>{tax && <small className="list-cut">{tax}</small>}</span>
    <span className="wide-only">{show(interest)}</span>
    <span className="wide-only">{show(-terms.adminFeeMinor)}</span>
    <span className="wide-only assets-term-opening"><FinancialAmount value={formatMinor(asset.openingMinor, asset.currency, asset.exponent)} /></span>
    <FinancialAmount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} className={BigInt(asset.balanceMinor) < 0n ? "pnl-negative" : ""} />
  </li>;
}

/** Bunga dan biaya admin tiap akun. Mengaturnya, dan mengoreksi saldo awal, ada di rincian akunnya. */
export function TermsTable({ items, onOpen }: Pick<RowProps, "onOpen"> & { items: readonly FinanceAsset[] }) {
  return <section className="surface assets-terms-card" aria-label="Bunga dan biaya admin per akun">
    <div className="list-head assets-term wide-only" aria-hidden="true"><span>Akun</span><span>Bunga</span><span>Bunga per bulan</span><span>Admin per bulan</span><span className="assets-term-opening">Saldo awal</span><span>Saldo sekarang</span></div>
    <ul className="list-rows">{items.map((asset) => <TermRow key={asset.id} asset={asset} onOpen={onOpen} />)}</ul>
  </section>;
}
