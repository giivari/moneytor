"use client";

import "../../app/assets/assets.css";
import { useState } from "react";
import { CaretDown, CaretRight, Plus } from "@phosphor-icons/react";
import { isEmoneyAccount, isSavingsOrDepositAccount } from "@/lib/domain/asset-classification";
import {
  estimateAssetMonthlyYield,
  formatBpsRate,
  parseAssetTerms,
  summarizeAssetCarry,
} from "@/lib/domain/asset-terms";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { financeRequest } from "@/lib/finance/client";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { InvestmentTotal } from "@/lib/investments/types";
import { PageTabs } from "../shared/layout/page-tabs";
import { TransactionEditor } from "../transaction-editor";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { PageHeading } from "../shared/ui/ui";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { ExportMenuButton } from "../shared/ui/export-menu-button";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { SectionHeading } from "../shared/ui/section-heading";
import { AssetForm } from "./asset-form-dialog";
import { ASSET_CLASS_LABEL, AssetDetailDialog } from "./asset-detail-dialog";
import { PayCreditBillDialog } from "./pay-credit-bill-dialog";
import { AssetOpeningCorrection } from "./asset-opening-correction-dialog";
import { openAssetInspectorEntry } from "./asset-inspector";

function shouldIgnoreRowClick(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("button, a, input, select, textarea, label, summary"));
}

export function AssetsManager({
  assets,
  totals,
}: {
  assets: FinanceAsset[];
  totals: {
    currency: string;
    exponent: number;
    amountMinor: string;
    unpricedCount: number;
    liquidMinor?: string;
    eligibleMinor?: string;
    liabilitiesMinor?: string;
  }[];
  investmentTotals?: InvestmentTotal[];
}) {
  const { open, close } = useInspector();
  useInspectorSync("asset:", assets, (id) => assets.find((item) => `asset:${item.id}` === id),
    (asset, update) => openAccountInspector(asset, null, update));
  const [viewingAsset, setViewingAsset] = useState<FinanceAsset | null>(null);
  const [editing, setEditing] = useState<FinanceAsset | "new" | null>(null);
  const [payingCredit, setPayingCredit] = useState<FinanceAsset | null>(null);
  const [settlingReceivable, setSettlingReceivable] = useState<FinanceAsset | null>(null);
  const [correcting, setCorrecting] = useState<FinanceAsset | null>(null);
  const [topUpPreset, setTopUpPreset] = useState<TransactionPreset | null>(null);
  const { pending, begin, finish } = useMutationPending();
  const { refresh, notify, refreshing } = useFinanceFeedback();
  const [restoringId, setRestoringId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");

  async function restore(id: string) {
    if (refreshing || !begin()) return;
    setRestoringId(id);
    setError("");
    try {
      await financeRequest("asset-restore", { id });
      refresh();
      notify("Aset berhasil dipulihkan.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Aset belum dapat dipulihkan.");
    } finally {
      finish();
    }
  }

  const openNewAsset = () => setEditing("new");

  // Filter murni rekening/aset kas milik sendiri (bebas dari kredit, piutang talangan, dan akun investasi)
  const active = assets.filter((item) => item.isActive);
  const regularActive = active.filter(
    (item) =>
      item.assetClass === "asset" &&
      !isCreditAsset(item) &&
      !isReceivableAsset(item)
  );
  const archived = assets.filter(
    (item) => !item.isActive && item.assetClass === "asset"
  );

  const liveViewingAsset = viewingAsset
    ? assets.find((item) => item.id === viewingAsset.id) ?? viewingAsset
    : null;

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const toggleGroup = (key: string) =>
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const emoneyAccounts = regularActive.filter(isEmoneyAccount);
  const tabunganDepositoAccounts = regularActive.filter(isSavingsOrDepositAccount);
  const kasBankAccounts = regularActive.filter(
    (a) => !emoneyAccounts.includes(a) && !tabunganDepositoAccounts.includes(a)
  );

  const primaryTotal = totals[0];
  const pCurr = primaryTotal?.currency ?? "IDR";
  const pExp = primaryTotal?.exponent ?? 0;

  // Totals are per currency (the primary one); summing minor units of different currencies would be meaningless.
  const {
    totalBalanceMinor: totalBalanceBig,
    totalEstInterestMinor: totalEstInterestBig,
    totalAdminMinor: totalAdminBig,
    netMonthlyCarryMinor: netMonthlyCarryBig,
  } = summarizeAssetCarry(regularActive, pCurr);

  function openAccountInspector(
    asset: FinanceAsset,
    trigger?: HTMLElement | null,
    emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void = open,
  ) {
    openAssetInspectorEntry(
      asset,
      { close, setTopUpPreset, setViewingAsset, setCorrecting, setEditing },
      emit,
      trigger,
    );
  }

  const renderAccountGroup = (
    id: string,
    title: string,
    items: FinanceAsset[],
    isEmoney = false,
    isTabungan = false
  ) => {
    const isCollapsed = Boolean(collapsedGroups[id]);
    const groupSubtotal = items.reduce((sum, a) => sum + BigInt(a.balanceMinor), 0n);

    return (
      <section className="assets-group-card" key={id}>
        <button
          type="button"
          onClick={() => toggleGroup(id)}
          className="assets-group-header"
          aria-expanded={!isCollapsed}
        >
          <div className="assets-group-title-wrap">
            {isCollapsed ? (
              <CaretRight size={14} weight="bold" aria-hidden="true" />
            ) : (
              <CaretDown size={14} weight="bold" aria-hidden="true" />
            )}
            <span className="assets-group-title">{title}</span>
            <span className="assets-group-count">{items.length} akun</span>
          </div>
          <span className="assets-group-subtotal">
            {formatMinor(groupSubtotal.toString(), pCurr, pExp)}
          </span>
        </button>

        {!isCollapsed && (
          <div className="assets-group-body">
            {!items.length ? (
              <div className="assets-group-empty">Belum ada rekening pada kelompok ini.</div>
            ) : (
              items.map((asset) => {
                const terms = parseAssetTerms(asset.note);
                const yieldVal =
                  terms.interestRateBps > 0
                    ? estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms)
                    : null;
                const mark = resolveProviderMark(
                  asset.providerName,
                  asset.displayName,
                  asset.normallySpendable ? "blue" : asset.normallyLiquid ? "cyan" : "violet"
                );
                const subText = [asset.providerName, asset.assetTypeName]
                  .filter(Boolean)
                  .join(" · ");
                const termLabel =
                  isTabungan && terms.interestRateBps > 0
                    ? `Bunga ${formatBpsRate(terms.interestRateBps)} p.a.${
                        yieldVal && yieldVal.netInterestMonthlyMinor > 0n
                          ? ` · +${formatMinor(
                              yieldVal.netInterestMonthlyMinor.toString(),
                              asset.currency,
                              asset.exponent
                            )}/bln`
                          : ""
                      }`
                    : isEmoney
                    ? "Chip NFC Prabayar"
                    : terms.adminFeeMinor > 0n
                    ? `Admin ${formatMinor(
                        terms.adminFeeMinor.toString(),
                        asset.currency,
                        asset.exponent
                      )}/bln`
                    : "Bebas biaya admin";

                return (
                  <div
                    key={asset.id}
                    className="assets-account-row"
                    onClick={(event) => {
                      if (!shouldIgnoreRowClick(event.target)) {
                        openAccountInspector(asset, event.currentTarget);
                      }
                    }}
                  >
                    {/* Left: Official Provider Brand Icon + Name + Institution */}
                    <div className="assets-account-left">
                      <ProviderBrandMark mark={mark} />
                      <div className="assets-account-identity">
                        <div className="assets-account-name-line">
                          <button
                            type="button"
                            className="assets-account-name-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              openAccountInspector(asset, e.currentTarget);
                            }}
                          >
                            {asset.displayName}
                          </button>
                          {asset.safeSuffix && (
                            <span className="assets-account-suffix">•••• {asset.safeSuffix}</span>
                          )}
                        </div>
                        <div className="assets-account-sub">{subText || "Rekening Aset"}</div>
                        <div className="assets-account-mobile-term">{termLabel}</div>
                      </div>
                    </div>

                    {/* Middle: Term Pill (Desktop) */}
                    <div className="assets-account-middle">
                      <span
                        className={`assets-term-pill${
                          terms.interestRateBps > 0
                            ? " assets-term-pill--yield"
                            : terms.adminFeeMinor > 0n
                            ? " assets-term-pill--fee"
                            : ""
                        }`}
                      >
                        {termLabel}
                      </span>
                    </div>

                    {/* Right: Balance + Quick Action */}
                    <div className="assets-account-right">
                      <div className="assets-balance-block">
                        <div
                          className="assets-balance-val"
                          data-negative={BigInt(asset.balanceMinor) < 0n}
                        >
                          {formatMinor(asset.balanceMinor, asset.currency, asset.exponent)}
                        </div>
                        <div className="assets-balance-caption">Saldo Tercatat</div>
                      </div>

                      {isEmoney && (
                        <button
                          type="button"
                          className="assets-topup-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTopUpPreset({
                              kind: "transfer",
                              destinationId: asset.id,
                              note: `Top-Up ${asset.displayName}`,
                            });
                          }}
                        >
                          <Plus size={12} weight="bold" aria-hidden="true" />
                          <span>Top-Up</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    );
  };

  // Tab 1: Daftar Rekening & Saldo (3 Collapsible Groups)
  const daftarRekeningPanel = !regularActive.length ? (
    <section className="surface finance-empty">
      <h2>{archived.length ? "Tidak ada rekening aktif" : "Belum ada rekening atau aset"}</h2>
      <p>
        {archived.length
          ? "Tampilkan yang diarsipkan untuk memulihkan rekening, atau tambahkan rekening baru."
          : "Tambahkan rekening bank, dompet tunai, e-wallet, atau kartu e-money pertama Anda."}
      </p>
      <button className="button-primary" type="button" onClick={openNewAsset}>
        <Plus size={16} weight="bold" aria-hidden="true" />
        <span>Tambah Rekening</span>
      </button>
    </section>
  ) : (
    <div className="assets-workspace">
      {renderAccountGroup("kas", "Kas, Bank Operasional & E-Wallet", kasBankAccounts)}
      {renderAccountGroup(
        "tabungan",
        "Tabungan Bunga Tinggi & Deposito",
        tabunganDepositoAccounts,
        false,
        true
      )}
      {renderAccountGroup("emoney", "Kartu Prabayar E-Money (Chip NFC)", emoneyAccounts, true)}
    </div>
  );

  // Tab 2: Bunga, Biaya Admin & Rekonsiliasi Saldo Awal (Functional Audit & Yield Comparison Tab)
  const rekonsiliasiPanel = (
    <div className="assets-workspace">
      <div className="assets-terms-summary-strip">
        <div className="assets-terms-stat-card">
          <span className="assets-terms-stat-label">Estimasi Bunga Bersih / Bulan</span>
          <strong className="assets-terms-stat-val pnl-positive">
            +{formatMinor(totalEstInterestBig.toString(), pCurr, pExp)}
          </strong>
        </div>
        <div className="assets-terms-stat-card">
          <span className="assets-terms-stat-label">Total Potongan Admin Bank / Bulan</span>
          <strong className="assets-terms-stat-val pnl-negative">
            −{formatMinor(totalAdminBig.toString(), pCurr, pExp)}
          </strong>
        </div>
        <div className="assets-terms-stat-card">
          <span className="assets-terms-stat-label">Dampak Bersih (Bunga − Admin) / Bulan</span>
          <strong
            className={`assets-terms-stat-val ${
              netMonthlyCarryBig >= 0n ? "pnl-positive" : "pnl-negative"
            }`}
          >
            {formatSignedMinor(netMonthlyCarryBig, pCurr, pExp)}
          </strong>
        </div>
      </div>

      {/* Desktop Evaluation & Reconciliation Table */}
      <div className="assets-reconcile-table-wrap">
        <table className="assets-reconcile-table">
          <thead>
            <tr>
              <th>Rekening &amp; Institusi</th>
              <th>Bunga Simpanan</th>
              <th>Est. Bunga Bersih / Bln</th>
              <th>Biaya Admin / Bln</th>
              <th>Saldo Awal → Saat Ini</th>
              <th style={{ textAlign: "right" }}>Rekonsiliasi &amp; Ketentuan</th>
            </tr>
          </thead>
          <tbody>
            {regularActive.map((asset) => {
              const terms = parseAssetTerms(asset.note);
              const yieldEst = estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms);
              const money = (v: string | bigint) => formatMinor(v, asset.currency, asset.exponent);
              return (
                <tr key={asset.id}>
                  <td>
                    <strong>{asset.displayName}</strong>
                    <div className="assets-account-sub">
                      {[asset.providerName, asset.assetTypeName].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td>
                    {terms.interestRateBps > 0
                      ? `${formatBpsRate(terms.interestRateBps)} p.a. (Pajak ${formatBpsRate(
                          terms.interestTaxBps
                        )})`
                      : "0%"}
                  </td>
                  <td className={yieldEst.netInterestMonthlyMinor > 0n ? "pnl-positive" : ""}>
                    {yieldEst.netInterestMonthlyMinor > 0n
                      ? `+${money(yieldEst.netInterestMonthlyMinor)}`
                      : "—"}
                  </td>
                  <td className={terms.adminFeeMinor > 0n ? "pnl-negative" : ""}>
                    {terms.adminFeeMinor > 0n ? `−${money(terms.adminFeeMinor)}` : "Gratis"}
                  </td>
                  <td>
                    {money(asset.openingMinor)} → <strong>{money(asset.balanceMinor)}</strong>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div className="assets-reconcile-actions">
                      <button
                        type="button"
                        className="row-action"
                        onClick={() => setCorrecting(asset)}
                      >
                        Koreksi Saldo
                      </button>
                      <button
                        type="button"
                        className="row-action"
                        onClick={() => setEditing(asset)}
                      >
                        Atur Bunga/Admin
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Evaluation & Reconciliation List */}
      <div className="assets-reconcile-mobile-list">
        {regularActive.map((asset) => {
          const terms = parseAssetTerms(asset.note);
          const yieldEst = estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms);
          const money = (v: string | bigint) => formatMinor(v, asset.currency, asset.exponent);
          return (
            <div key={asset.id} className="assets-reconcile-mobile-item">
              <div className="assets-reconcile-mobile-top">
                <strong>{asset.displayName}</strong>
                <span>{money(asset.balanceMinor)}</span>
              </div>
              <div className="assets-account-sub">
                Bunga:{" "}
                {terms.interestRateBps > 0
                  ? `${formatBpsRate(terms.interestRateBps)} (+${money(
                      yieldEst.netInterestMonthlyMinor
                    )}/bln)`
                  : "0%"}{" "}
                · Admin: {terms.adminFeeMinor > 0n ? `−${money(terms.adminFeeMinor)}/bln` : "Gratis"}
              </div>
              <div className="assets-reconcile-actions">
                <button type="button" className="row-action" onClick={() => setCorrecting(asset)}>
                  Koreksi Saldo
                </button>
                <button type="button" className="row-action" onClick={() => setEditing(asset)}>
                  Atur Bunga/Admin
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const heading = (
    <PageHeading
      title="Rekening & Aset"
      summary={
        <>
          <span>
            Total Tercatat:{" "}
            <strong>{formatMinor(totalBalanceBig.toString(), pCurr, pExp)}</strong>
          </span>
          {primaryTotal?.liquidMinor && (
            <>
              <span aria-hidden="true">|</span>
              <span>
                Dana Likuid:{" "}
                <strong>{formatMinor(primaryTotal.liquidMinor, pCurr, pExp)}</strong>
              </span>
            </>
          )}
        </>
      }
      actions={
        <>
          <ExportMenuButton dataset="assets" label="Ekspor Aset" />
          <button className="button-primary" data-tour="assets-add" type="button" onClick={openNewAsset}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            <span>Tambah Rekening</span>
          </button>
        </>
      }
    />
  );

  return (
    <div className="page finance-assets-page">
      <PageTabs
        label="Lembar Kerja Rekening & Aset"
        heading={heading}
        tabs={[
          {
            id: "rekening",
            label: "Daftar Rekening & Saldo",
            panel: daftarRekeningPanel,
          },
          {
            id: "rekonsiliasi",
            label: "Bunga, Admin & Rekonsiliasi",
            panel: rekonsiliasiPanel,
          },
        ]}
      />

      {archived.length > 0 && (
        <>
          <label className="finance-history-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
            />{" "}
            Tampilkan rekening yang diarsipkan ({archived.length})
          </label>
          {showArchived && (
            <section className="surface finance-archived">
              <SectionHeading title="Rekening diarsipkan" />
              <div className="asset-list">
                {archived.map((asset) => {
                  const mark = resolveProviderMark(
                    asset.providerName,
                    asset.displayName,
                    asset.normallySpendable ? "blue" : asset.normallyLiquid ? "cyan" : "violet"
                  );
                  return (
                    <div
                      className="asset-row asset-row--interactive data-list-row data-list-row--entity"
                      key={asset.id}
                      onClick={(event) => {
                        if (!shouldIgnoreRowClick(event.target)) setViewingAsset(asset);
                      }}
                    >
                      <div className="data-list-identity">
                        <ProviderBrandMark mark={mark} />
                        <div className="asset-copy">
                          <button
                            type="button"
                            className="asset-title-trigger"
                            onClick={() => setViewingAsset(asset)}
                          >
                            <strong>{asset.displayName}</strong>
                          </button>
                          <small>{ASSET_CLASS_LABEL[asset.assetClass]} · Diarsipkan</small>
                        </div>
                      </div>
                      <div className="data-list-management">
                        <strong className="asset-amount financial-value financial-value--entity">
                          {formatMinor(asset.balanceMinor, asset.currency, asset.exponent)}
                        </strong>
                        <div className="data-list-actions">
                          <button
                            type="button"
                            className="row-action"
                            onClick={() => setCorrecting(asset)}
                          >
                            Riwayat saldo awal
                          </button>
                          <button
                            type="button"
                            className="row-action"
                            disabled={pending || refreshing}
                            aria-busy={pending && restoringId === asset.id}
                            onClick={() => void restore(asset.id)}
                          >
                            {pending && restoringId === asset.id ? (
                              <LoadingIndicator>Memulihkan...</LoadingIndicator>
                            ) : (
                              "Pulihkan"
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      <ExcelStatusBar
        rowCount={regularActive.length}
        totalIn={formatMinor(totalEstInterestBig.toString(), pCurr, pExp)}
        totalOut={formatMinor(totalAdminBig.toString(), pCurr, pExp)}
        customNetLabel="Total Nilai Tercatat"
        customNetValue={formatMinor(totalBalanceBig.toString(), pCurr, pExp)}
      />

      {liveViewingAsset && (
        <AssetDetailDialog
          key={liveViewingAsset.id}
          asset={liveViewingAsset}
          onClose={() => setViewingAsset(null)}
          onEdit={() => setEditing(liveViewingAsset)}
          onCorrectOpening={() => setCorrecting(liveViewingAsset)}
          onPayBill={() => setPayingCredit(liveViewingAsset)}
          onSettleReceivable={() => setSettlingReceivable(liveViewingAsset)}
        />
      )}
      {editing && (
        <AssetForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {payingCredit && (
        <PayCreditBillDialog
          key={payingCredit.id}
          creditAsset={payingCredit}
          regularAssets={regularActive}
          onClose={() => setPayingCredit(null)}
        />
      )}
      {settlingReceivable && (
        <SettleReceivableDialog
          key={settlingReceivable.id}
          receivableAssetId={settlingReceivable.id}
          assets={regularActive}
          onClose={() => setSettlingReceivable(null)}
        />
      )}
      {correcting && (
        <AssetOpeningCorrection
          key={correcting.id}
          asset={correcting}
          onClose={() => setCorrecting(null)}
        />
      )}
      {topUpPreset && (
        <TransactionEditor
          key={`topup:${topUpPreset.destinationId}`}
          preset={topUpPreset}
          onClose={() => setTopUpPreset(null)}
        />
      )}
    </div>
  );
}
