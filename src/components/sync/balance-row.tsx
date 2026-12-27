"use client";

import { useEffect, useState, type ReactNode } from "react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { formatMinor, formatSignedMinor, inputToMinor } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import { planWalletRecap } from "@/lib/sync/merge";
import type { WalletRecapPlan } from "@/lib/sync/types";
import { AmountInput, CategoryCombobox, NO_CATEGORY, cachedLastUsed, loadLastUsed, type LastUsed } from "../entry-fields";
import { AppLink as Link } from "../shared/layout/app-link";
import { BusyLabel } from "../shared/ui/busy-label";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";

type FlowKind = "expense" | "income";
/** Isian satu akun. Kategori diingat bersama jenisnya: selisih kurang dan lebih memakai daftar kategori yang berbeda. */
export type BalanceEntry = Readonly<{ amount: string; adjustment: boolean; category: { kind: FlowKind; id: string } | null; note: string }>;
export const EMPTY_ENTRY: BalanceEntry = { amount: "", adjustment: false, category: null, note: "" };

export function readBalance(asset: FinanceAsset, entry: BalanceEntry): { plan: WalletRecapPlan | null; mode: FlowKind | "adjustment"; flow: FlowKind; categoryId: string } {
  let plan: WalletRecapPlan | null = null;
  try {
    if (entry.amount.trim()) plan = planWalletRecap(BigInt(asset.balanceMinor), BigInt(inputToMinor(entry.amount, asset.exponent)));
  } catch { /* belum berupa nominal yang benar */ }
  const flow: FlowKind = plan?.suggestedKind === "income" ? "income" : "expense";
  return { plan, flow, mode: entry.adjustment ? "adjustment" : flow, categoryId: !entry.adjustment && entry.category?.kind === flow ? entry.category.id : "" };
}

export function AccountName({ name, provider, asset }: { name: string; provider?: string | null; asset?: FinanceAsset }) {
  return (
    <span className="balance-name">
      <ProviderBrandMark size="sm" mark={resolveProviderMark(provider ?? asset?.providerName, name, asset?.normallySpendable === false ? asset.normallyLiquid ? "cyan" : "violet" : "blue")} />
      <strong className="sync-draft-cut">{name}</strong>
    </span>
  );
}

export function MoneyBox({ currency, children }: { currency: string; children: ReactNode }) {
  return <span className="balance-money"><span aria-hidden="true">{currency === "IDR" ? "Rp" : currency}</span>{children}</span>;
}

/** Satu akun satu baris. Baris yang terbuka menjelaskan akibatnya; hanya dari sana selisih bisa dicatat. */
export function BalanceRow({ asset, assets, categories, entry, open, matched, draftCount, error, busy, disabled, onChange, onSubmit }: {
  asset: FinanceAsset;
  assets: readonly FinanceAsset[];
  categories: readonly CatalogRecord[];
  entry: BalanceEntry;
  open: boolean;
  /** Baru saja dicatat dan belum diisi lagi. */
  matched: boolean;
  /** Draft email akun ini yang masih menunggu. */
  draftCount: number;
  error: string | undefined;
  busy: boolean;
  disabled: boolean;
  onChange: (patch: Partial<BalanceEntry>) => void;
  onSubmit: () => void;
}) {
  const { plan, flow, mode, categoryId } = readBalance(asset, entry);
  const hasDifference = plan !== null && plan.status !== "balanced";
  const expanded = open && hasDifference;
  const money = (minor: string) => formatMinor(minor, asset.currency, asset.exponent);

  const [history, setHistory] = useState<Partial<Record<FlowKind, LastUsed["categoryUses"]>>>({});
  const needsHistory = expanded && mode !== "adjustment" && !history[flow] && !cachedLastUsed(flow)?.categoryUses.length;
  useEffect(() => {
    if (!needsHistory) return;
    let current = true;
    loadLastUsed(flow, assets)
      .then((value) => { if (current) setHistory((previous) => ({ ...previous, [flow]: value.categoryUses })); })
      // Tanpa riwayat, daftar kategori tetap lengkap; hanya "Sering dipakai" yang tidak ada.
      .catch(() => undefined);
    return () => { current = false; };
  }, [needsHistory, flow, assets]);

  const amount = plan ? money(plan.absDifferenceMinor) : "";
  const consequence = mode === "adjustment"
    ? `Saldo ${asset.displayName} akan ${flow === "income" ? "ditambah" : "dikurangi"} ${amount} sebagai penyesuaian, bukan ${flow === "income" ? "pemasukan" : "pengeluaran"}.`
    : flow === "income" ? `Akan dicatat pemasukan ${amount} ke ${asset.displayName}.` : `Akan dicatat pengeluaran ${amount} dari ${asset.displayName}.`;

  return (
    <li id={`balance-${asset.id}`} className="balance-item" data-open={expanded || undefined}>
      <form aria-label={asset.displayName} aria-busy={busy} onSubmit={(event) => { event.preventDefault(); if (hasDifference) onSubmit(); }}>
        <fieldset className="balance-fields" disabled={busy}>
          <div className="balance-row">
            <AccountName name={asset.displayName} asset={asset} />
            <span className="balance-recorded"><span className="balance-tag">Tercatat </span><FinancialAmount as="span" value={money(asset.balanceMinor)} /></span>
            <span className="balance-line" data-wide={entry.amount.length > 8 || undefined}>
              <MoneyBox currency={asset.currency}>
                <AmountInput id={`balance-input-${asset.id}`} aria-label={`Saldo sebenarnya ${asset.displayName}`} placeholder="Saldo sebenarnya" exponent={asset.exponent} value={entry.amount} onChange={(value) => onChange({ amount: value })} />
              </MoneyBox>
              <span className="balance-result" data-empty={(!entry.amount.trim() && !matched) || undefined}>
                <span className="balance-difference" aria-live="polite">
                  {plan && (hasDifference
                    ? <FinancialAmount value={formatSignedMinor(plan.differenceMinor, asset.currency, asset.exponent)} className={flow === "income" ? "pnl-positive" : "pnl-negative"} />
                    : <strong className="pnl-positive">Cocok</strong>)}
                  {!plan && matched && <strong className="pnl-positive">Cocok</strong>}
                  {!plan && entry.amount.trim() && <span className="balance-invalid">Periksa angka</span>}
                </span>
                {hasDifference && (
                  <button type="submit" className="finance-secondary" aria-label={`${expanded ? "Catat" : "Buka"} selisih ${asset.displayName}`} aria-expanded={expanded} disabled={disabled}>
                    <BusyLabel busy={busy} busyText="Mencatat…">{expanded ? "Catat" : "Buka"}</BusyLabel>
                  </button>
                )}
              </span>
            </span>
          </div>
          {error && <p className="finance-error balance-error" role="alert">{error}</p>}
          {expanded && (
            <div className="balance-details">
              <p>{consequence}</p>
              {draftCount > 0 && (
                <p className="balance-warning">
                  {`Ada ${draftCount} draft dari akun ini yang belum dicatat. Selesaikan dulu supaya tidak tercatat dua kali. `}
                  <Link href="/transactions/sync">Buka Draft email</Link>
                </p>
              )}
              <div className="balance-options">
                <div className="balance-option">
                  <span id={`balance-mode-${asset.id}`}>Catat sebagai</span>
                  <div className="entry-kinds" role="group" aria-labelledby={`balance-mode-${asset.id}`}>
                    <button type="button" id={`balance-first-${asset.id}`} aria-pressed={!entry.adjustment} onClick={() => onChange({ adjustment: false })}>{flow === "income" ? "Pemasukan" : "Pengeluaran"}</button>
                    <button type="button" aria-pressed={entry.adjustment} onClick={() => onChange({ adjustment: true })}>Penyesuaian saldo</button>
                  </div>
                </div>
                {mode !== "adjustment" && (
                  <div className="balance-option balance-category">
                    <CategoryCombobox key={flow} kind={flow} items={categories.filter((item) => item.isActive && item.appliesTo === flow)}
                      history={history[flow] ?? cachedLastUsed(flow)?.categoryUses ?? []} value={categoryId || NO_CATEGORY}
                      onCreated={() => undefined} onChange={(value) => onChange({ category: value === NO_CATEGORY ? null : { kind: flow, id: value } })} />
                  </div>
                )}
                <label className="balance-option balance-note">
                  <span>Catatan</span>
                  <input type="text" value={entry.note} maxLength={250} placeholder="Boleh kosong" autoComplete="off" onChange={(event) => onChange({ note: event.target.value })} />
                </label>
              </div>
            </div>
          )}
        </fieldset>
      </form>
    </li>
  );
}
