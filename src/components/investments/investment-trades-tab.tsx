"use client";

import { ArrowDownLeft, ArrowUpRight } from "@phosphor-icons/react";
import { investmentCashMinor } from "@/lib/record-values";
import { formatMinor } from "@/lib/finance/format";
import { formatDateId } from "@/lib/format/date";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import type { InvestmentSnapshot, InvestmentTrade } from "@/lib/investments/types";
import type { useListSort } from "../shared/list/use-list-sort";
import { ListSortControl } from "../shared/list/list-sort-control";
import { Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";

export function InvestmentTradesTab({
  snapshot,
  trades,
  visibleTrades,
  tradeLimit,
  tradeSort,
  history,
  showMoreTrades,
  onHistoryChange,
  onToggleShowMore,
  onOpenTradeDetails,
}: {
  snapshot: InvestmentSnapshot;
  trades: InvestmentTrade[];
  visibleTrades: InvestmentTrade[];
  tradeLimit: number;
  tradeSort: ReturnType<typeof useListSort>;
  history: boolean;
  showMoreTrades: boolean;
  onHistoryChange: (checked: boolean) => void;
  onToggleShowMore: () => void;
  onOpenTradeDetails: (trade: InvestmentTrade, trigger?: HTMLElement | null) => void;
}) {
  const setHistory = onHistoryChange;
  const setShowMoreTrades = (val: boolean | ((prev: boolean) => boolean)) => {
    if (typeof val === "function") onToggleShowMore();
  };
  const openTradeDetails = onOpenTradeDetails;

  return (
    <div className="inv-workspace">
      <div className="inv-toolbar wide-only">
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => {
              setHistory(e.target.checked);
              setShowMoreTrades(false);
            }}
          />{" "}
          Tampilkan yang diubah dan dibatalkan
        </label>
        <ListSortControl {...tradeSort} />
      </div>

      {!trades.length ? (
        <section className="surface finance-empty">
          <h2>Belum ada riwayat transaksi investasi</h2>
          <p>Pembelian dan penjualan yang Anda catat tampil di sini.</p>
        </section>
      ) : (
        <section className="surface inv-list" aria-label="Riwayat transaksi investasi">
          <div className="list-head inv-trade wide-only" aria-hidden="true">
            <span>Instrumen</span><span>Tanggal</span><span>Unit</span><span className="inv-secondary">Harga per unit</span><span>Uang masuk atau keluar</span>
          </div>
          <ul className="list-rows">
            {visibleTrades.map((trade) => {
              const instrument = snapshot.instruments.find((i) => i.id === trade.instrumentId)!;
              const portfolio = snapshot.portfolios.find((p) => p.id === trade.portfolioId);
              const buy = trade.kind === "buy", date = formatDateId(trade.occurredAt), units = formatQuantity(trade.quantity);
              const status = trade.status === "posted" ? "" : trade.status === "voided" ? "Dibatalkan" : "Diubah";
              const cash = `${buy ? "−" : "+"}${formatMinor(investmentCashMinor(trade), trade.currency, instrument.exponent)}`;
              return (
                <li key={trade.id} className="list-row inspector-row inv-trade" onClick={(event) => openTradeDetails(trade, event.currentTarget.querySelector("button"))}>
                  <Mark>{buy ? <ArrowDownLeft size={ICON_SM} /> : <ArrowUpRight size={ICON_SM} />}</Mark>
                  <span className="list-copy">
                    <button type="button" className="inspector-row-trigger list-cut" aria-haspopup="dialog" title={instrument.displayName}><strong>{buy ? "Beli" : "Jual"} {instrument.displayName}</strong></button>
                    <small className="list-cut wide-only">{[status, portfolio?.displayName].filter(Boolean).join(" · ")}</small>
                    <small className="list-cut phone-only">{[status, date, `${units} unit`, portfolio?.displayName].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className="wide-only">{date}</span>
                  <span className="wide-only">{units}</span>
                  <span className="wide-only inv-secondary">{formatInvestmentPrice(trade.unitPrice, trade.currency, instrument.exponent)}</span>
                  <FinancialAmount value={cash} />
                </li>
              );
            })}
          </ul>
          {(trades.length > tradeLimit || showMoreTrades) && (
            <button
              type="button"
              className="text-link list-disclosure"
              aria-expanded={showMoreTrades}
              onClick={() => setShowMoreTrades((value) => !value)}
            >
              {showMoreTrades
                ? "Tampilkan lebih sedikit"
                : `Lihat riwayat lainnya (${trades.length - tradeLimit})`}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
