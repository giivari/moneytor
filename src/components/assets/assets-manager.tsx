"use client";

import "../../app/assets/assets.css";
import { useState } from "react";
import { Archive, Plus } from "@phosphor-icons/react";
import { isEmoneyAccount, isSavingsOrDepositAccount } from "@/lib/domain/asset-classification";
import { summarizeAssetCarry } from "@/lib/domain/asset-terms";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { accountTypeText, isSettledReceivable } from "@/lib/domain/receivables";
import { financeRequest } from "@/lib/finance/client";
import { formatMinor } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { InvestmentTotal } from "@/lib/investments/types";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews, useFolderView } from "../shared/layout/page-views";
import { TransactionEditor } from "../transaction-editor";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { useInspectorActions, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { ICON_MD } from "../shared/ui/icon-size";
import { Kpis } from "../shared/ui/kpis";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { AssetForm } from "./asset-form-dialog";
import { AssetDetailDialog } from "./asset-detail-dialog";
import { PayCreditBillDialog } from "./pay-credit-bill-dialog";
import { AssetOpeningCorrection } from "./asset-opening-correction-dialog";
import { AccountGroups, monthlyAmount, TermsTable, type AccountGroup } from "./account-groups";
import { AssetInspector, topUpPreset } from "./asset-inspector";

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
    /** Dana siap pakai, sama dengan di Beranda. */ readyMinor?: string;
    eligibleMinor?: string;
    liabilitiesMinor?: string;
  }[];
  investmentTotals?: InvestmentTotal[];
}) {
  const { open } = useInspectorActions();
  useInspectorSync("asset:", assets, (id) => assets.find((item) => `asset:${item.id}` === id),
    (asset, update) => update(accountEntry(asset)));
  const [viewingAsset, setViewingAsset] = useState<FinanceAsset | null>(null);
  const [editing, setEditing] = useState<FinanceAsset | "new" | null>(null), [editingTerms, setEditingTerms] = useState(false);
  const [payingCredit, setPayingCredit] = useState<FinanceAsset | null>(null);
  const [settlingReceivable, setSettlingReceivable] = useState<FinanceAsset | null>(null);
  const [correcting, setCorrecting] = useState<FinanceAsset | null>(null);
  const [toppingUp, setToppingUp] = useState<FinanceAsset | null>(null);
  const { begin, finish } = useMutationPending();
  const { refresh, notify, refreshing } = useFinanceFeedback();
  const onTerms = useFolderView().selected === 1;
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");

  async function restore(id: string) {
    if (refreshing || !begin()) return;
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
      body: <AssetInspector asset={asset} onEdit={setEditing} onTerms={(item) => { setEditingTerms(true); setEditing(item); }} onRestore={(item) => void restore(item.id)} onHistory={setViewingAsset} onCorrect={setCorrecting} onTopUp={setToppingUp} onSettle={setSettlingReceivable} />,
    };
  }

  // Piutang di luar total tercatat dan dana likuid, jadi kelompoknya terpisah dan hanya ada bila ada piutang.
  const receivables = active.filter((item) => isReceivableAsset(item) && !isSettledReceivable(item));
  const settled = assets.filter(isSettledReceivable);
  const groups: AccountGroup[] = [
    { id: "kas", title: "Bank & dompet", items: kasBankAccounts },
    { id: "tabungan", title: "Tabungan & deposito", items: tabunganDepositoAccounts },
    { id: "emoney", title: "Kartu e-money", items: emoneyAccounts },
    { id: "piutang", title: "Piutang", note: "di luar total tercatat", items: receivables, settled },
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
      <AccountGroups groups={groups}
        onOpen={(asset, trigger) => open(accountEntry(asset), trigger)} onTopUp={setToppingUp} onSettle={setSettlingReceivable} />
      {archived.length > 0 && <label className="finance-history-toggle wide-only">
        <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
        Tampilkan akun yang diarsipkan ({archived.length})
      </label>}
      {showArchived && <AccountGroups groups={[{ id: "arsip", title: "Akun diarsipkan", items: archived }]}
        onOpen={(asset, trigger) => open(accountEntry(asset), trigger)} onTopUp={setToppingUp} onSettle={setSettlingReceivable} />}
    </div>
  );

  const openAccount = (asset: FinanceAsset, trigger: HTMLElement) => open(accountEntry(asset), trigger);
  const money = (minor: string | bigint) => formatMinor(minor, pCurr, pExp);
  const monthly = (minor: bigint) => monthlyAmount(minor, pCurr, pExp);
  const heading: PageHeaderProps = {
    title: "Aset",
    summary: onTerms ? <Kpis sets={[{
      id: pCurr, name: "Bunga dan biaya admin", suffix: totals.length > 1 ? ` · ${pCurr}` : "", figures: [
        { label: "Perkiraan bunga per bulan", ...monthly(totalEstInterestBig), about: "Perkiraan setelah pajak, dari saldo sekarang dan bunga yang diatur di tiap akun." },
        { label: "Biaya admin per bulan", ...monthly(-totalAdminBig), about: "Jumlah biaya admin yang diatur di tiap akun." },
        { label: "Selisih per bulan", ...monthly(netMonthlyCarryBig), about: "Perkiraan bunga dikurangi biaya admin." },
      ],
    }]} /> : <Kpis sets={[{
      id: pCurr, name: "Ringkasan aset", suffix: totals.length > 1 ? ` · ${pCurr}` : "", figures: [
        { label: "Total tercatat", value: money(totalBalanceBig), tone: totalBalanceBig < 0n ? "negative" : undefined, note: `${regularActive.length} akun`, about: "Saldo semua akun yang aktif. Kredit, piutang, dan investasi punya halamannya sendiri." },
        ...(primaryTotal?.readyMinor ? [{ label: "Dana siap pakai", value: money(primaryTotal.readyMinor), tone: BigInt(primaryTotal.readyMinor) < 0n ? "negative" as const : undefined, about: "Saldo yang bisa dipakai, setelah dikurangi cadangan dan kewajiban. Sama dengan di Beranda." }] : []),
        ...(primaryTotal?.liquidMinor ? [{ label: "Dana likuid", value: money(primaryTotal.liquidMinor), about: "Saldo akun yang bertanda mudah dicairkan." }] : []),
      ],
    }]} />,
    actions: [{ label: "Tambah akun", icon: <Plus size={ICON_MD} aria-hidden="true" />, onClick: openNewAsset, tour: "assets-add" },
      ...(archived.length && !onTerms ? [{ label: showArchived ? "Sembunyikan akun diarsipkan" : "Akun yang diarsipkan", icon: <Archive size={ICON_MD} aria-hidden="true" />, onClick: () => setShowArchived(!showArchived), phone: true }] : [])],
    exports: { dataset: "assets", label: "Ekspor Aset" },
  };

  return (
    <div className="page finance-assets-page">
      <PageViews heading={heading} panels={[daftarRekeningPanel, <TermsTable key="biaya" items={regularActive} onOpen={openAccount} />]} />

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
          atTerms={editingTerms}
          onClose={() => { setEditing(null); setEditingTerms(false); }}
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
