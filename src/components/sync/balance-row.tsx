"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CaretRight, Plus } from "@phosphor-icons/react";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { activityTitle } from "@/lib/finance/activity-title";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import type { FinanceActivity, FinanceAsset } from "@/lib/finance/types";
import { AmountInput, KIND_LABELS } from "../entry-fields";
import { AppLink as Link } from "../shared/layout/app-link";
import { BusyLabel } from "../shared/ui/busy-label";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_SM } from "../shared/ui/icon-size";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { Chip } from "../shared/ui/ui";
import { effectOnAccount, readBalance, type BalanceEntry } from "./balance-session";

const ADJUSTMENT_NOTE = "Penyesuaian hanya mengubah saldo, tidak dihitung sebagai pemasukan atau pengeluaran.";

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

/** Yang dipakai bersama oleh baris laptop dan halaman ponsel satu akun. */
export type BalanceWork = Readonly<{
  asset: FinanceAsset;
  entry: BalanceEntry;
  /** Draft email akun ini yang masih menunggu. */
  draftCount: number;
  error: string | undefined;
  busy: boolean;
  disabled: boolean;
  onChange: (amount: string) => void;
  onAdd: () => void;
  onAdjust: () => void;
  onEdit: (activityId: string) => void;
  onOpenDrafts: () => void;
}>;

/** Versi terbaru tiap transaksi yang ditambahkan; dibaca ulang setiap kali saldo disegarkan. `null` berarti belum dapat dimuat. */
function useAddedActivities(ids: readonly string[], freshness: unknown) {
  const [items, setItems] = useState<Readonly<Record<string, FinanceActivity | null>>>({});
  const [loading, setLoading] = useState(false);
  const list = ids.join();
  useEffect(() => {
    if (!list) return;
    let current = true;
    setLoading(true);
    void Promise.all(list.split(",").map(async (id) => [id, await requestJson<{ item: FinanceActivity }>(`/api/finance/activities/${id}`, { cache: "no-store" }).then(({ item }) => item, () => null)] as const))
      .then((loaded) => { if (current) { setItems(Object.fromEntries(loaded)); setLoading(false); } });
    return () => { current = false; };
  }, [list, freshness]);
  return { items, loading };
}

function AddedTransactions({ asset, entry, disabled, onEdit, phone = false }: Pick<BalanceWork, "asset" | "entry" | "disabled" | "onEdit"> & { phone?: boolean }) {
  const { items, loading } = useAddedActivities(entry.added, asset);
  if (!entry.added.length) return null;
  return (
    <section className="balance-added" aria-label={`Baru ditambahkan untuk ${asset.displayName}`}>
      {phone && <h3>Baru ditambahkan</h3>}
      <ul data-activity-list aria-busy={loading}>
        {entry.added.map((id) => {
          const item = items[id];
          const canceled = item?.status === "voided";
          const effect = item && effectOnAccount(item, asset.id);
          const title = item ? activityTitle(item, KIND_LABELS[item.kind]) : item === undefined ? "Memuat transaksi…" : "Rinciannya belum dapat dimuat";
          const amount = !item ? null : effect === null || effect === undefined
            ? <span className="balance-other">di akun lain</span>
            : <FinancialAmount value={formatSignedMinor(effect, item.currency, item.exponent)} className={canceled ? "balance-other" : item.kind === "adjustment" ? "" : effect < 0n ? "pnl-negative" : "pnl-positive"} />;
          const kind = item && (canceled ? "Dibatalkan" : KIND_LABELS[item.kind]);
          return (
            <li key={id} data-activity-id={item?.id ?? id}>
              {phone ? (
                <button type="button" disabled={disabled || canceled} onClick={() => onEdit(id)}>
                  <span><strong className="sync-draft-cut">{title}</strong><small>{[kind, !canceled && "ketuk untuk mengubah"].filter(Boolean).join(" · ")}</small></span>
                  {amount}{!canceled && <CaretRight size={ICON_SM} aria-hidden="true" />}
                </button>
              ) : <>
                {item && <Chip tone={!canceled && (item.kind === "income" || item.kind === "refund") ? "positive" : "neutral"}>{kind}</Chip>}
                <strong className="sync-draft-cut">{title}</strong>
                <small>baru ditambahkan</small>
                {amount}
                {!canceled && <button type="button" className="finance-secondary" aria-label={`Ubah ${title}`} disabled={disabled} onClick={() => onEdit(id)}>Ubah</button>}
              </>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DraftWarning({ asset, draftCount, onOpenDrafts }: Pick<BalanceWork, "asset" | "draftCount" | "onOpenDrafts">) {
  if (!draftCount) return null;
  return (
    <div className="balance-warning">
      <p>{`Ada ${draftCount} draft ${asset.displayName} yang belum dicatat. Selesaikan dulu supaya tidak tercatat dua kali.`}</p>
      <Link href={`/transactions/sync?account=${asset.id}`} className="finance-secondary" onClick={onOpenDrafts}>Buka draft {asset.displayName}</Link>
    </div>
  );
}

/** Sisa selisih dengan arahnya dalam kalimat, supaya tetap jelas saat tandanya berbalik. */
function Remainder({ asset, amount }: { asset: FinanceAsset; amount: string }) {
  const plan = readBalance(asset, amount);
  if (!plan) return null;
  if (plan.status === "balanced") return <p className="balance-rest" role="status"><strong className="pnl-positive">Cocok</strong><small>Saldo tercatat sudah sama dengan saldo sebenarnya.</small></p>;
  const more = plan.suggestedKind === "income";
  return (
    <p className="balance-rest" role="status">
      <span>Belum terjelaskan: <FinancialAmount value={formatSignedMinor(plan.differenceMinor, asset.currency, asset.exponent)} className={more ? "pnl-positive" : "pnl-negative"} /></span>
      <small>Saldo sebenarnya {more ? "lebih besar" : "lebih kecil"} dari yang tercatat.</small>
    </p>
  );
}

function AdjustButton({ asset, busy, disabled, onAdjust }: Pick<BalanceWork, "asset" | "busy" | "disabled" | "onAdjust">) {
  return (
    <button type="button" className="finance-secondary" aria-describedby={`balance-note-${asset.id}`} disabled={disabled} onClick={onAdjust}>
      <BusyLabel busy={busy} busyText="Mencatat…">Catat sisanya sebagai penyesuaian</BusyLabel>
    </button>
  );
}

/** Laptop: satu akun satu baris; rinciannya terbuka selama ada selisih atau transaksi yang ditambahkan dari sini. */
export function BalanceRow(work: BalanceWork) {
  const { asset, entry, error, busy, disabled } = work;
  const plan = readBalance(asset, entry.amount);
  const different = plan !== null && plan.status !== "balanced";
  const expanded = different || entry.added.length > 0;
  return (
    <li id={`balance-${asset.id}`} className="balance-item" data-open={expanded || undefined}>
      <form aria-label={asset.displayName} aria-busy={busy} onSubmit={(event) => event.preventDefault()}>
        <div className="balance-row">
          <AccountName name={asset.displayName} asset={asset} />
          <span className="balance-recorded"><FinancialAmount as="span" value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} /></span>
          <MoneyBox currency={asset.currency}>
            <AmountInput aria-label={`Saldo sebenarnya ${asset.displayName}`} placeholder="Saldo sebenarnya" exponent={asset.exponent} value={entry.amount} disabled={busy} onChange={work.onChange} />
          </MoneyBox>
          <span className="balance-result" data-match={plan?.status === "balanced" || undefined}>
            {plan ? (different ? "Ada selisih" : "Cocok") : entry.amount.trim() && "Periksa angka"}
          </span>
        </div>
        {expanded && (
          <div className="balance-details">
            <div className="balance-work">
              <Remainder asset={asset} amount={entry.amount} />
              {different && <div className="balance-actions">
                <button type="button" className="finance-secondary" disabled={disabled} onClick={work.onAdd}><Plus size={ICON_SM} aria-hidden="true" /><span>Tambah transaksi</span></button>
                <AdjustButton {...work} />
                <small id={`balance-note-${asset.id}`}>{ADJUSTMENT_NOTE}</small>
              </div>}
            </div>
            {error && different && <p className="finance-error" role="alert">{error}</p>}
            <AddedTransactions {...work} />
            {different && <DraftWarning {...work} />}
          </div>
        )}
      </form>
    </li>
  );
}

/** Ponsel: satu akun satu halaman. */
export function BalancePage({ onClose, ...work }: BalanceWork & { onClose: () => void }) {
  const { asset, entry, error, disabled } = work;
  const plan = readBalance(asset, entry.amount);
  const different = plan !== null && plan.status !== "balanced";
  return (
    <FormSheet title={asset.displayName} full onClose={onClose}>
      <div className="balance-page">
        <div className="balance-line-row"><span>Saldo tercatat</span><FinancialAmount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} /></div>
        <label className="balance-line-row">
          <span>Saldo sebenarnya</span>
          <MoneyBox currency={asset.currency}>
            <AmountInput enterKeyHint="done" placeholder="0" exponent={asset.exponent} value={entry.amount} disabled={work.busy} onChange={work.onChange}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
          </MoneyBox>
        </label>
        {!plan && <p className="balance-hint">{entry.amount.trim() ? "Periksa angka saldonya." : "Isi saldo yang Anda lihat di aplikasi bank atau dompet."}</p>}
        <Remainder asset={asset} amount={entry.amount} />
        {error && different && <p className="finance-error" role="alert">{error}</p>}
        <AddedTransactions {...work} phone />
        {different && <DraftWarning {...work} />}
      </div>
      {different && (
        <div className="form-sheet-foot balance-foot">
          <button type="button" className="button-primary" disabled={disabled} onClick={work.onAdd}>Tambah transaksi</button>
          <AdjustButton {...work} />
          <small id={`balance-note-${asset.id}`}>{ADJUSTMENT_NOTE}</small>
        </div>
      )}
    </FormSheet>
  );
}
