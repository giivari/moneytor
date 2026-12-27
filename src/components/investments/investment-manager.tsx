"use client";

import { Plus } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import type { InvestmentSnapshot } from "@/lib/investments/types";
import { ICON_MD } from "../shared/ui/icon-size";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews } from "../shared/layout/page-views";
import { InvestmentForm } from "./investment-form-dialog";
import { InvestmentHoldingsTab } from "./investment-holdings-tab";
import { InvestmentMarketTab } from "./investment-market-tab";
import type { Workspace } from "./investment-shared";
import { InvestmentConfirmation, InvestmentTradeDetails } from "./investment-trade-details-dialog";
import { InvestmentTradesTab } from "./investment-trades-tab";
import { SettlePendingOrderDialog } from "./settle-pending-order-dialog";
import { useInvestmentWorkspace } from "./use-investment-workspace";

export function InvestmentManager(workspace: Workspace) {
  const { snapshot } = workspace;
  const ws = useInvestmentWorkspace(workspace);

  const { canTrade } = ws.workflow, start = !snapshot.portfolios.length ? "portfolio" : !snapshot.instruments.length ? "instrument" : "opening";
  const signed = (value: string, total: InvestmentSnapshot["totals"][number]) => `${BigInt(value) > 0n ? "+" : ""}${formatMinor(value, total.currency, total.exponent)}`;
  const toneOf = (value: string | null) => (value === null || BigInt(value) === 0n ? undefined : BigInt(value) < 0n ? "negative" as const : "positive" as const);
  const sets: KpiSet[] = snapshot.totals.map((total) => {
    const money = (value: string) => formatMinor(value, total.currency, total.exponent), pending = BigInt(total.pendingBuyMinor ?? "0");
    return {
      id: total.currency, name: `Ringkasan investasi ${total.currency}`, suffix: snapshot.totals.length > 1 ? ` · ${total.currency}` : "",
      figures: [
        { label: "Nilai pasar", value: money(total.marketMinor), note: `${snapshot.holdings.length} posisi`, about: `Menurut harga terakhir yang tercatat.${pending > 0n ? ` ${money(total.pendingBuyMinor)} masih dalam proses dan belum termasuk.` : ""}` },
        { label: "Modal", value: money(total.costBasisMinor), about: "Biaya beli unit yang masih dimiliki, dengan harga rata-rata." },
        total.unrealizedMinor === null ? { label: "Untung rugi berjalan", value: "Belum ada harga", plain: true }
          : { label: "Untung rugi berjalan", value: signed(total.unrealizedMinor, total), tone: toneOf(total.unrealizedMinor), about: "Selisih nilai pasar dan modal; belum dijual." },
        total.realizedMinor === null ? { label: "Untung rugi terjual", value: "—", plain: true }
          : { label: "Untung rugi terjual", value: signed(total.realizedMinor, total), tone: toneOf(total.realizedMinor), about: "Hasil semua penjualan yang tercatat." },
      ],
    };
  });
  const unpriced = snapshot.totals.reduce((sum, total) => sum + total.unpricedCount, 0);
  const heading: PageHeaderProps = {
    title: "Investasi",
    summary: sets.length > 0 && <Kpis tour="investment-summary" sets={sets} />,
    actions: [
      { label: canTrade ? "Catat beli / jual" : "Mulai investasi", icon: <Plus size={ICON_MD} aria-hidden="true" />, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: canTrade ? "trade" : start }) },
      { label: "Posisi awal", icon: <Plus size={ICON_MD} aria-hidden="true" />, more: true, laptop: true, disabled: !ws.hasPair || ws.refreshing, detail: "Unit yang sudah dimiliki sebelum dicatat di sini.", onClick: () => ws.setForm({ mode: "opening" }) },
      { label: "Tambah instrumen", icon: <Plus size={ICON_MD} aria-hidden="true" />, more: true, laptop: true, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: "instrument" }) },
      { label: "Tambah portofolio", icon: <Plus size={ICON_MD} aria-hidden="true" />, more: true, laptop: true, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: "portfolio" }) },
    ],
    exports: { dataset: "investments", label: "Ekspor investasi" },
  };

  const holdingsPanel = (
    <InvestmentHoldingsTab
      workspace={workspace}
      workflow={ws.workflow}
      sortedHoldings={ws.sortedHoldings}
      refreshing={ws.refreshing}
      identity={ws.identity}
      onOpenHoldingInspector={(holding, trigger) => ws.openHoldingInspector(holding, trigger)}
      onOpenForm={ws.setForm}
      onSettleOrder={ws.setSettlingOrder}
      onCancelOrder={ws.confirmCancelOrder}
    />
  );

  const historyPanel = (
    <InvestmentTradesTab
      snapshot={snapshot}
      trades={ws.trades}
      visibleTrades={ws.visibleTrades}
      tradeLimit={ws.tradeLimit}
      tradeSort={ws.tradeSort}
      history={ws.history}
      showMoreTrades={ws.showMoreTrades}
      onHistoryChange={(checked) => {
        ws.setHistory(checked);
        ws.setShowMoreTrades(false);
      }}
      onToggleShowMore={() => ws.setShowMoreTrades((value) => !value)}
      onOpenTradeDetails={ws.openTradeDetails}
    />
  );

  const marketPanel = (
    <InvestmentMarketTab
      snapshot={snapshot}
      showArchived={ws.showArchived}
      onShowArchivedChange={ws.setShowArchived}
      pending={ws.pending}
      pendingTarget={ws.pendingTarget}
      refreshing={ws.refreshing}
      onOpenForm={ws.setForm}
      onConfirm={ws.setConfirmation}
      onRestore={ws.restore}
    />
  );

  return (
    <div className="page investment-page">
      <PageViews heading={heading} shared={unpriced > 0 && <p className="ui-notice" data-tone="warning">{unpriced} posisi belum punya harga pasar. Buka barisnya untuk mengisi harga.</p>} panels={[holdingsPanel, historyPanel, marketPanel]} />

      {ws.error && (
        <p className="finance-error" role="alert">
          {ws.error}
        </p>
      )}

      {ws.selectedTrade && (
        <InvestmentTradeDetails
          workspace={workspace}
          trade={ws.selectedTrade}
          refreshing={ws.refreshing}
          onClose={() => ws.setSelectedTrade(null)}
          onCorrect={() => {
            const target = ws.selectedTrade!;
            ws.setSelectedTrade(null);
            ws.setForm({ mode: "trade", trade: target });
          }}
          onVoid={() => {
            const target = ws.selectedTrade!;
            ws.setSelectedTrade(null);
            ws.setConfirmation({
              operation: "void",
              id: target.id,
              title: "Batalkan transaksi investasi?",
              description:
                "Pergerakan kas akan dibalik dan riwayat posisi dihitung ulang. Pembatalan ditolak bila penjualan berikutnya akan kekurangan unit.",
            });
          }}
        />
      )}

      {ws.form && (
        <InvestmentForm
          key={JSON.stringify(ws.form)}
          workspace={workspace}
          state={ws.form}
          onClose={() => ws.setForm(null)}
        />
      )}

      {ws.settlingOrder && (
        <SettlePendingOrderDialog
          key={ws.settlingOrder.id}
          workspace={workspace}
          order={ws.settlingOrder}
          onClose={() => ws.setSettlingOrder(null)}
        />
      )}

      {ws.confirmation && (
        <InvestmentConfirmation action={ws.confirmation} onClose={() => ws.setConfirmation(null)} />
      )}
    </div>
  );
}
