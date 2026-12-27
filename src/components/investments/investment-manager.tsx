"use client";

import { Plus } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { temporalSortOptions } from "@/lib/list-order";
import { signedPercent } from "@/lib/investments/display";
import type { InvestmentSnapshot } from "@/lib/investments/types";
import { ICON_MD } from "../shared/ui/icon-size";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews, useFolderView } from "../shared/layout/page-views";
import { FilterChoice, PhoneFilter } from "../shared/list/phone-filter";
import { SwitchRow } from "../shared/ui/switch-row";
import { InvestmentForm } from "./investment-form-dialog";
import { InvestmentHoldingsTab } from "./investment-holdings-tab";
import { InvestmentMarketTab } from "./investment-market-tab";
import type { Workspace } from "./investment-shared";
import { InvestmentConfirmation } from "./investment-trade-details-dialog";
import { InvestmentTradesTab } from "./investment-trades-tab";
import { SettlePendingOrderDialog } from "./settle-pending-order-dialog";
import { useInvestmentWorkspace } from "./use-investment-workspace";

export function InvestmentManager(workspace: Workspace) {
  const { snapshot } = workspace;
  const ws = useInvestmentWorkspace(workspace);

  const { canTrade, recorded } = ws.workflow, { selected } = useFolderView();
  const signed = (value: string, total: InvestmentSnapshot["totals"][number]) => `${BigInt(value) > 0n ? "+" : ""}${formatMinor(value, total.currency, total.exponent)}`;
  const toneOf = (value: string | null) => (value === null || BigInt(value) === 0n ? undefined : BigInt(value) < 0n ? "negative" as const : "positive" as const);
  const sets: KpiSet[] = snapshot.totals.map((total) => {
    const money = (value: string) => formatMinor(value, total.currency, total.exponent), pending = BigInt(total.pendingBuyMinor ?? "0");
    return {
      id: total.currency, name: `Ringkasan investasi ${total.currency}`, suffix: snapshot.totals.length > 1 ? ` · ${total.currency}` : "",
      figures: [
        { label: "Nilai sekarang", value: money(total.marketMinor), note: `${snapshot.holdings.filter((holding) => ws.identity(holding).instrument.currency === total.currency).length} posisi`,
          about: `Menurut harga terakhir yang tercatat.${pending > 0n ? ` ${money(total.pendingBuyMinor)} masih dalam proses dan belum termasuk.` : ""}` },
        total.unrealizedMinor === null ? { label: "Untung/rugi", value: "Belum ada harga", plain: true }
          : { label: "Untung/rugi", value: signed(total.unrealizedMinor, total), tone: toneOf(total.unrealizedMinor), note: signedPercent(total.unrealizedMinor, total.pricedCostBasisMinor), about: "Selisih nilai sekarang dan modal; belum dijual." },
        { label: "Modal", value: money(total.costBasisMinor), about: "Biaya beli unit yang masih dimiliki, dengan harga rata-rata." },
      ],
      more: [total.realizedMinor === null ? { label: "Untung dari penjualan", value: "—", plain: true }
        : { label: "Untung dari penjualan", value: signed(total.realizedMinor, total), tone: toneOf(total.realizedMinor), about: "Hasil semua penjualan yang tercatat." }],
    };
  });
  const unpriced = snapshot.totals.reduce((sum, total) => sum + total.unpricedCount, 0);
  const plus = <Plus size={ICON_MD} aria-hidden="true" />;
  const heading: PageHeaderProps = {
    title: "Investasi",
    summary: recorded && sets.length > 0 && <Kpis tour="investment-summary" sets={sets} />,
    // Sebelum ada catatan, satu-satunya tombol adalah "Mulai investasi" di badan halaman.
    actions: [
      ...(recorded && canTrade ? [{ label: "Catat beli / jual", icon: plus, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: "trade" }) }] : []),
      ...(ws.hasPair ? [{ label: "Posisi awal", icon: plus, more: true, laptop: true, disabled: ws.refreshing, detail: "Unit yang sudah dimiliki sebelum dicatat di sini.", onClick: () => ws.setForm({ mode: "opening" }) }] : []),
      { label: "Tambah instrumen", icon: plus, more: true, laptop: true, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: "instrument" }) },
      { label: "Tambah portofolio", icon: plus, more: true, laptop: true, disabled: ws.refreshing, onClick: () => ws.setForm({ mode: "portfolio" }) },
    ],
    filter: selected === 1 && <PhoneFilter count={ws.history ? 1 : 0} onReset={() => ws.setHistory(false)}>
      <FilterChoice label="Urutan" value={ws.tradeSort.direction} options={temporalSortOptions.history} onChange={ws.tradeSort.setDirection} />
      <SwitchRow label="Tampilkan yang diubah dan dibatalkan" checked={ws.history} onChange={ws.setHistory} />
    </PhoneFilter>,
    exports: { dataset: "investments", label: "Ekspor investasi" },
  };

  const holdingsPanel = (
    <InvestmentHoldingsTab
      workspace={workspace}
      fresh={!recorded}
      canTrade={canTrade}
      onStart={ws.start}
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

      {ws.form && (
        <InvestmentForm
          key={JSON.stringify(ws.form)}
          workspace={workspace}
          state={ws.form}
          onClose={ws.closeForm}
          onSwitch={ws.setForm}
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
