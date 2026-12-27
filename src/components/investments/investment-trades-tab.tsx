"use client";

import { Receipt } from "@phosphor-icons/react";
import { investmentCashMinor } from "@/lib/record-values";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import type { InvestmentSnapshot, InvestmentTrade } from "@/lib/investments/types";
import type { useListSort } from "../shared/list/use-list-sort";
import { ListSortControl } from "../shared/list/list-sort-control";
import { ExportMenuButton } from "../shared/ui/export-menu-button";
import { Chip } from "../shared/ui/ui";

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
  onOpenTradeDetails: (trade: InvestmentTrade) => void;
}) {
  const setHistory = onHistoryChange;
  const setShowMoreTrades = (val: boolean | ((prev: boolean) => boolean)) => {
    if (typeof val === "function") onToggleShowMore();
  };
  const openTradeDetails = onOpenTradeDetails;

  return (
    <div className="inv-workspace">
      <div className="inv-toolbar-bar">
        <div className="inv-toolbar-actions">
          <ListSortControl {...tradeSort} />
          <label className="finance-history-toggle">
            <input
              type="checkbox"
              checked={history}
              onChange={(e) => {
                setHistory(e.target.checked);
                setShowMoreTrades(false);
              }}
            />{" "}
            Tampilkan koreksi &amp; pembatalan
          </label>
        </div>
        <ExportMenuButton dataset="investments" label="Ekspor Riwayat" />
      </div>

      {!trades.length ? (
        <section className="surface finance-empty">
          <Receipt size={26} />
          <h2>Belum ada riwayat transaksi investasi</h2>
          <p>Transaksi pembelian dan penjualan instrumen akan tercatat secara kronologis di sini.</p>
        </section>
      ) : (
        <>
          {/* Desktop History Table */}
          <div className="inv-table-wrap inv-desktop-only">
            <table className="inv-table">
              <thead>
                <tr>
                  <th className="inv-col-date">Tanggal</th>
                  <th className="inv-col-name">Instrumen &amp; Portofolio</th>
                  <th className="inv-col-kind">Aksi</th>
                  <th className="inv-col-unit inv-text-right">Unit</th>
                  <th className="inv-col-price inv-col-secondary inv-text-right">Harga / Unit</th>
                  <th className="inv-col-market inv-text-right">Arus Kas</th>
                  <th className="inv-col-status inv-col-secondary">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleTrades.map((trade) => {
                  const instrument = snapshot.instruments.find(
                    (i) => i.id === trade.instrumentId
                  )!;
                  const portfolio = snapshot.portfolios.find((p) => p.id === trade.portfolioId);
                  const cash = investmentCashMinor(trade);
                  const dateStr = new Date(trade.occurredAt).toLocaleDateString("id-ID", {
                    timeZone: "Asia/Jakarta",
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });
                  return (
                    <tr key={trade.id} onClick={() => openTradeDetails(trade)}>
                      <td className="inv-col-date">{dateStr}</td>
                      <td className="inv-col-name">
                        <strong className="inv-truncate">{instrument.displayName}</strong>
                        <span className="inv-sub-truncate">{portfolio?.displayName}</span>
                      </td>
                      <td className="inv-col-kind">
                        <Chip tone={trade.kind === "buy" ? "info" : "positive"}>
                          {trade.kind === "buy" ? "Beli" : "Jual"}
                        </Chip>
                      </td>
                      <td className="inv-col-unit inv-text-right inv-tabular">
                        {formatQuantity(trade.quantity)}
                      </td>
                      <td className="inv-col-price inv-col-secondary inv-text-right inv-tabular">
                        {formatInvestmentPrice(
                          trade.unitPrice,
                          trade.currency,
                          instrument.exponent
                        )}
                      </td>
                      <td className="inv-col-market inv-text-right inv-tabular">
                        <strong className={trade.kind === "buy" ? "pnl-negative" : "pnl-positive"}>
                          {trade.kind === "buy" ? "−" : "+"}
                          {formatMinor(cash, trade.currency, instrument.exponent)}
                        </strong>
                      </td>
                      <td className="inv-col-status inv-col-secondary">
                        {trade.status === "posted"
                          ? "Aktif"
                          : trade.status === "voided"
                          ? "Dibatalkan"
                          : "Dikoreksi"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile 2-Sided History List (Fixes 095900.png & 095532.png padding/squishing) */}
          <div className="inv-mobile-list inv-mobile-only" role="list" aria-label="Riwayat transaksi investasi">
            {visibleTrades.map((trade) => {
              const instrument = snapshot.instruments.find((i) => i.id === trade.instrumentId)!;
              const portfolio = snapshot.portfolios.find((p) => p.id === trade.portfolioId);
              const cash = investmentCashMinor(trade);
              const dateStr = new Date(trade.occurredAt).toLocaleDateString("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "2-digit",
                month: "short",
                year: "numeric",
              });
              return (
                <div
                  key={trade.id}
                  role="listitem"
                  className="inv-mobile-row"
                  onClick={() => openTradeDetails(trade)}
                >
                  <div className="inv-mobile-left">
                    <span className="ui-chip" data-tone="neutral">
                      {trade.kind === "buy" ? "BELI" : "JUAL"}
                    </span>
                    <div className="inv-instrument-copy">
                      <strong className="inv-truncate">{instrument.displayName}</strong>
                      <span className="inv-sub-truncate">
                        {dateStr} · {formatQuantity(trade.quantity)} unit
                      </span>
                      <span className="inv-sub-truncate">{portfolio?.displayName}</span>
                    </div>
                  </div>
                  <div className="inv-mobile-right">
                    <strong
                      className={`inv-tabular ${
                        trade.kind === "buy" ? "pnl-negative" : "pnl-positive"
                      }`}
                    >
                      {trade.kind === "buy" ? "−" : "+"}
                      {formatMinor(cash, trade.currency, instrument.exponent)}
                    </strong>
                    <span className="inv-sub-truncate">
                      Kas {trade.kind === "buy" ? "keluar" : "masuk"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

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
        </>
      )}
    </div>
  );
}
