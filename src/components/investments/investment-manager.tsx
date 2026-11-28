"use client";

import { Plus } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { ExportMenuButton } from "../shared/ui/export-menu-button";
import { PageTabs } from "../shared/layout/page-tabs";
import { PageHeading } from "../shared/ui/ui";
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

  const primaryTotal = snapshot.totals[0];
  const pCurr = primaryTotal?.currency ?? "IDR";

  const heading = (
    <PageHeading
      title="Portofolio Investasi"
      summary={
        primaryTotal ? (
          <>
            <span>
              Nilai Pasar:{" "}
              <strong>
                {formatMinor(primaryTotal.marketMinor, primaryTotal.currency, primaryTotal.exponent)}
              </strong>
            </span>
            <span aria-hidden="true">|</span>
            <span>
              Modal Pokok:{" "}
              <strong>
                {formatMinor(
                  primaryTotal.costBasisMinor,
                  primaryTotal.currency,
                  primaryTotal.exponent
                )}
              </strong>
            </span>
          </>
        ) : undefined
      }
      actions={
        <>
          <ExportMenuButton dataset="investments" label="Ekspor Portofolio" />
          <button
            type="button"
            className="button-primary"
            disabled={ws.refreshing}
            onClick={() =>
              ws.setForm({
                mode: ws.workflow.canTrade
                  ? "trade"
                  : !snapshot.portfolios.length
                  ? "portfolio"
                  : !snapshot.instruments.length
                  ? "instrument"
                  : "opening",
              })
            }
          >
            <Plus size={16} weight="bold" aria-hidden="true" />
            <span>{ws.workflow.canTrade ? "Catat Beli / Jual" : "Mulai Investasi"}</span>
          </button>
        </>
      }
    />
  );

  // Strip Ringkasan Kompak (2x2 pada Mobile)
  const summaryStrip =
    snapshot.totals.length > 0 ? (
      <div className="investment-kpis">
        {snapshot.totals.map((total) => {
          const money = (value: string) => formatMinor(value, total.currency, total.exponent);
          const unrealizedBig =
            total.unrealizedMinor !== null ? BigInt(total.unrealizedMinor) : null;
          const realizedBig = total.realizedMinor !== null ? BigInt(total.realizedMinor) : null;
          return (
            <div key={total.currency} className="inv-summary-wrap">
              <section
                className="inv-summary-strip"
                aria-label={`Ringkasan investasi ${total.currency}`}
              >
                <div className="inv-summary-cell">
                  <span className="inv-summary-label">Modal Pokok Investasi</span>
                  <strong className="inv-summary-val">{money(total.costBasisMinor)}</strong>
                  <small className="inv-summary-sub">Rata-rata tertimbang · {total.currency}</small>
                </div>
                <div className="inv-summary-cell">
                  <span className="inv-summary-label">Nilai Pasar Saat Ini</span>
                  <strong className="inv-summary-val">{money(total.marketMinor)}</strong>
                  <small className="inv-summary-sub">
                    {snapshot.holdings.length} posisi aktif
                    {BigInt(total.pendingBuyMinor ?? "0") > 0n
                      ? ` · +${money(total.pendingBuyMinor)} dalam proses`
                      : ""}
                  </small>
                </div>
                <div className="inv-summary-cell">
                  <span className="inv-summary-label">Unrealized Profit / Loss</span>
                  <strong
                    className={`inv-summary-val ${
                      unrealizedBig !== null && unrealizedBig < 0n
                        ? "pnl-negative"
                        : unrealizedBig !== null && unrealizedBig > 0n
                        ? "pnl-positive"
                        : ""
                    }`}
                  >
                    {total.unrealizedMinor === null
                      ? "Belum ada harga"
                      : `${unrealizedBig! > 0n ? "+" : ""}${money(total.unrealizedMinor)}`}
                  </strong>
                  <small className="inv-summary-sub">Selisih nilai pasar vs modal</small>
                </div>
                <div className="inv-summary-cell">
                  <span className="inv-summary-label">Realized Profit / Loss</span>
                  <strong
                    className={`inv-summary-val ${
                      realizedBig !== null && realizedBig < 0n
                        ? "pnl-negative"
                        : realizedBig !== null && realizedBig > 0n
                        ? "pnl-positive"
                        : ""
                    }`}
                  >
                    {total.realizedMinor === null
                      ? "—"
                      : `${realizedBig! > 0n ? "+" : ""}${money(total.realizedMinor)}`}
                  </strong>
                  <small className="inv-summary-sub">Hasil penjualan tercatat</small>
                </div>
              </section>
              {total.unpricedCount > 0 && (
                <p className="ui-notice" data-tone="warning">
                  {total.unpricedCount} posisi belum memiliki harga pasar. Klik baris instrumen untuk memperbarui harga.
                </p>
              )}
            </div>
          );
        })}
      </div>
    ) : undefined;

  const holdingsPanel = (
    <InvestmentHoldingsTab
      workspace={workspace}
      workflow={ws.workflow}
      hasPair={ws.hasPair}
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
      <PageTabs
        label="Tampilan Portofolio Investasi"
        heading={heading}
        shared={summaryStrip}
        tabs={[
          { id: "holdings", label: "Posisi & Valuasi", panel: holdingsPanel },
          { id: "history", label: "Riwayat Transaksi", panel: historyPanel },
          { id: "market", label: "Platform & Instrumen", panel: marketPanel },
        ]}
      />

      {ws.error && (
        <p className="finance-error" role="alert">
          {ws.error}
        </p>
      )}

      <ExcelStatusBar
        rowCount={snapshot.holdings.length}
        totalIn={
          primaryTotal
            ? formatMinor(primaryTotal.marketMinor, primaryTotal.currency, primaryTotal.exponent)
            : undefined
        }
        totalOut={
          primaryTotal
            ? formatMinor(primaryTotal.costBasisMinor, primaryTotal.currency, primaryTotal.exponent)
            : undefined
        }
        customNetLabel="Unrealized P/L"
        customNetValue={
          primaryTotal?.unrealizedMinor
            ? formatMinor(
                primaryTotal.unrealizedMinor,
                primaryTotal.currency,
                primaryTotal.exponent
              )
            : undefined
        }
        isNetNegative={
          primaryTotal?.unrealizedMinor ? BigInt(primaryTotal.unrealizedMinor) < 0n : false
        }
        extraLabel={`${pCurr} Mark-to-Market`}
      />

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
