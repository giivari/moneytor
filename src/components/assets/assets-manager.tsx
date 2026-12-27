"use client";

import "../../app/assets/assets.css";
import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { isEmoneyAccount, isSavingsOrDepositAccount } from "@/lib/domain/asset-classification";
import {
  estimateAssetMonthlyYield,
  formatBpsRate,
  parseAssetTerms,
  summarizeAssetCarry,
} from "@/lib/domain/asset-terms";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { accountTypeText, isSettledReceivable } from "@/lib/domain/receivables";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { financeRequest } from "@/lib/finance/client";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { InvestmentTotal } from "@/lib/investments/types";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews } from "../shared/layout/page-views";
import { TransactionEditor } from "../transaction-editor";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { ExportMenuButton } from "../shared/ui/export-menu-button";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";
import { SectionHeading } from "../shared/ui/section-heading";
import { AssetForm } from "./asset-form-dialog";
import { ASSET_CLASS_LABEL, AssetDetailDialog } from "./asset-detail-dialog";
import { PayCreditBillDialog } from "./pay-credit-bill-dialog";
import { AssetOpeningCorrection } from "./asset-opening-correction-dialog";
import { AccountGroups, type AccountGroup } from "./account-groups";
import { AssetInspector, topUpPreset } from "./asset-inspector";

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
  const { open } = useInspector();
  useInspectorSync("asset:", assets, (id) => assets.find((item) => `asset:${item.id}` === id),
    (asset, update) => update(accountEntry(asset)));
  const [viewingAsset, setViewingAsset] = useState<FinanceAsset | null>(null);
  const [editing, setEditing] = useState<FinanceAsset | "new" | null>(null);
  const [payingCredit, setPayingCredit] = useState<FinanceAsset | null>(null);
  const [settlingReceivable, setSettlingReceivable] = useState<FinanceAsset | null>(null);
  const [correcting, setCorrecting] = useState<FinanceAsset | null>(null);
  const [toppingUp, setToppingUp] = useState<FinanceAsset | null>(null);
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
      notify("Akun dipulihkan.");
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

  function accountEntry(asset: FinanceAsset): InspectorEntry {
    return {
      id: `asset:${asset.id}`,
      title: asset.displayName,
      subtitle: asset.providerName || accountTypeText(asset),
      body: <AssetInspector asset={asset} onEdit={setEditing} onHistory={setViewingAsset} onCorrect={setCorrecting} onTopUp={setToppingUp} onSettle={setSettlingReceivable} />,
    };
  }

  // Piutang di luar total tercatat dan dana likuid, jadi kelompoknya terpisah dan hanya ada bila ada piutang.
  const receivables = active.filter((item) => isReceivableAsset(item) && !isSettledReceivable(item));
  const settled = assets.filter(isSettledReceivable);
  const groups: AccountGroup[] = [
    ...(regularActive.length ? [
      { id: "kas", title: "Kas, Bank Operasional & E-Wallet", items: kasBankAccounts },
      { id: "tabungan", title: "Tabungan Bunga Tinggi & Deposito", items: tabunganDepositoAccounts },
      { id: "emoney", title: "Kartu Prabayar E-Money", items: emoneyAccounts },
    ] : []),
    ...(receivables.length || settled.length ? [{ id: "piutang", title: "Piutang", note: "di luar total tercatat", items: receivables, settled }] : []),
  ];

  // Tab 1: Daftar akun dan saldonya
  const daftarRekeningPanel = (
    <div className="assets-workspace">
      {!regularActive.length && (
        <section className="surface finance-empty">
          <h2>{archived.length ? "Tidak ada akun aktif" : "Belum ada akun atau aset"}</h2>
          <p>
            {archived.length
              ? "Tampilkan yang diarsipkan untuk memulihkan akun, atau tambahkan akun baru."
              : "Tambahkan rekening bank, dompet tunai, e-wallet, atau kartu e-money pertama Anda."}
          </p>
          <button className="finance-secondary" type="button" onClick={openNewAsset}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            <span>Tambah akun</span>
          </button>
        </section>
      )}
      <AccountGroups groups={groups} currency={pCurr} exponent={pExp}
        onOpen={(asset, trigger) => (asset.isActive ? open(accountEntry(asset), trigger) : setViewingAsset(asset))} onTopUp={setToppingUp} onSettle={setSettlingReceivable} />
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
              <th>Akun &amp; institusi</th>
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

  const heading: PageHeaderProps = {
    title: "Aset",
    summary: (
      <div className="assets-summary">
        <p>
          <span>Total tercatat<span className="phone-only">, {regularActive.length} akun</span></span>
          <FinancialAmount value={formatMinor(totalBalanceBig.toString(), pCurr, pExp)} />
        </p>
        {primaryTotal?.liquidMinor && (
          <p>
            <span>Dana likuid</span>
            <FinancialAmount value={formatMinor(primaryTotal.liquidMinor, pCurr, pExp)} />
          </p>
        )}
        <p className="wide-only"><span><strong>{regularActive.length}</strong> akun</span></p>
      </div>
    ),
    actions: (
      <>
        <button className="finance-secondary" data-tour="assets-add" type="button" onClick={openNewAsset}>
          <Plus size={16} weight="bold" aria-hidden="true" />
          <span>Tambah akun</span>
        </button>
        <ExportMenuButton dataset="assets" label="Ekspor Aset" more />
      </>
    ),
  };

  return (
    <div className="page finance-assets-page">
      <PageViews heading={heading} panels={[daftarRekeningPanel, rekonsiliasiPanel]} />

      {archived.length > 0 && (
        <>
          <label className="finance-history-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
            />{" "}
            Tampilkan akun yang diarsipkan ({archived.length})
          </label>
          {showArchived && (
            <section className="surface finance-archived">
              <SectionHeading title="Akun diarsipkan" />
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
                            <BusyLabel busy={pending && restoringId === asset.id} busyText="Memulihkan...">Pulihkan</BusyLabel>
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
          assets={assets}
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
      {toppingUp && (
        <TransactionEditor
          key={`topup:${toppingUp.id}`}
          preset={topUpPreset(toppingUp)}
          onClose={() => setToppingUp(null)}
        />
      )}
    </div>
  );
}
