"use client";

import { ChartLineUp, Check, PencilSimple, Plus } from "@phosphor-icons/react";
import { AppLink as Link } from "@/components/shared/layout/app-link";
import { formatMinor } from "@/lib/finance/format";
import { formatShortDateId } from "@/lib/format/date";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import { priceSourceShortLabel } from "@/lib/investments/trade-form";
import type { investmentWorkflow } from "@/lib/investments/workflow";
import type { Holding, InvestmentPendingOrder, InvestmentSnapshot } from "@/lib/investments/types";
import { Chip } from "../shared/ui/ui";
import { tickerBadgeText, type FormState, type Workspace } from "./investment-shared";
import { PendingOrdersSection } from "./pending-orders-section";

export interface InvestmentHoldingsTabProps {
  workspace: Workspace;
  workflow: ReturnType<typeof investmentWorkflow>;
  hasPair: boolean;
  sortedHoldings: Holding[];
  refreshing: boolean;
  identity: (holding: Holding) => {
    portfolio: InvestmentSnapshot["portfolios"][number];
    instrument: InvestmentSnapshot["instruments"][number];
  };
  onOpenHoldingInspector: (holding: Holding, trigger?: HTMLElement | null) => void;
  onOpenForm: (state: FormState) => void;
  onSettleOrder: (order: InvestmentPendingOrder) => void;
  onCancelOrder: (order: InvestmentPendingOrder) => void;
}

export function InvestmentHoldingsTab({
  workspace,
  workflow,
  hasPair,
  sortedHoldings,
  refreshing,
  identity,
  onOpenHoldingInspector,
  onOpenForm,
  onSettleOrder,
  onCancelOrder,
}: InvestmentHoldingsTabProps) {
  return (
    <div className="inv-workspace">
      {workflow.stage !== "ready" && workflow.stage !== "price" && (
        <section className="surface investment-onboarding" aria-labelledby="investment-start-title">
          <span className="eyebrow">MULAI DARI SINI</span>
          <h2 id="investment-start-title">
            {workflow.stage === "portfolio"
              ? "Di mana investasi Anda disimpan?"
              : workflow.stage === "instrument"
              ? "Apa yang Anda miliki?"
              : workflow.stage === "ownership"
              ? "Sudah dimiliki atau pembelian baru?"
              : "Lengkapi nilai pasar"}
          </h2>
          <ol className="investment-steps">
            {(["portfolio", "instrument", "ownership", "price"] as const).map((step, index) => {
              const current = ["portfolio", "instrument", "ownership", "price"].indexOf(
                workflow.stage
              );
              return (
                <li
                  key={step}
                  aria-current={workflow.stage === step ? "step" : undefined}
                  data-complete={index < current}
                >
                  <span>{index < current ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
                  {["Portofolio", "Instrumen", "Kepemilikan", "Harga pasar"][index]}
                </li>
              );
            })}
          </ol>
          <div className="investment-row-actions">
            {workflow.stage === "portfolio" && (
              <button
                className="finance-secondary"
                type="button"
                disabled={refreshing}
                onClick={() => onOpenForm({ mode: "portfolio" })}
              >
                <Plus size={16} /> Buat portofolio
              </button>
            )}
            {workflow.stage === "instrument" && (
              <button
                className="finance-secondary"
                type="button"
                disabled={refreshing}
                onClick={() =>
                  onOpenForm({ mode: "instrument", portfolioId: workflow.portfolio?.id })
                }
              >
                <Plus size={16} /> Tambah instrumen
              </button>
            )}
            {workflow.stage === "ownership" && (
              <>
                <button
                  className="finance-secondary"
                  type="button"
                  disabled={refreshing}
                  onClick={() =>
                    onOpenForm({
                      mode: "opening",
                      portfolioId: workflow.portfolio?.id,
                      instrumentId: workflow.instrument?.id,
                    })
                  }
                >
                  Sudah saya miliki (Posisi Awal)
                </button>
                {workflow.canTrade ? (
                  <button
                    className="finance-secondary"
                    type="button"
                    disabled={refreshing}
                    onClick={() =>
                      onOpenForm({
                        mode: "trade",
                        kind: "buy",
                        portfolioId: workflow.portfolio?.id,
                        instrumentId: workflow.instrument?.id,
                      })
                    }
                  >
                    Beli baru
                  </button>
                ) : (
                  <Link className="finance-secondary" href="/assets">
                    Siapkan aset kas untuk membeli
                  </Link>
                )}
              </>
            )}
            {workflow.stage === "price" && (
              <button
                className="finance-secondary"
                type="button"
                disabled={refreshing}
                onClick={() =>
                  onOpenForm({ mode: "price", instrumentId: workflow.unpriced?.instrumentId })
                }
              >
                Tambahkan harga manual
              </button>
            )}
          </div>
        </section>
      )}

      <PendingOrdersSection
        workspace={workspace}
        refreshing={refreshing}
        onSettle={onSettleOrder}
        onCancel={onCancelOrder}
      />

      <div className="inv-toolbar-bar">
        <span className="inv-toolbar-caption">
          Klik baris instrumen untuk membuka rincian valuasi, ubah harga pasar, atau mencatat beli/jual.
        </span>
        <div className="inv-toolbar-actions">
          <button
            type="button"
            className="finance-secondary inv-btn-sm"
            disabled={!hasPair || refreshing}
            onClick={() => onOpenForm({ mode: "opening" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Posisi Awal</span>
          </button>
          <button
            type="button"
            className="finance-secondary inv-btn-sm"
            disabled={refreshing}
            onClick={() => onOpenForm({ mode: "instrument" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Tambah Instrumen</span>
          </button>
        </div>
      </div>

      {!sortedHoldings.length ? (
        <section className="surface finance-empty">
          <ChartLineUp size={26} />
          <h2>Belum ada posisi instrumen aktif</h2>
          <p>
            Mulai dengan membuat portofolio dan instrumen di tampilan Portofolio &amp; instrumen, lalu catat posisi awal atau transaksi pembelian.
          </p>
        </section>
      ) : (
        <>
          {/* Desktop Adaptive 7->5 Column Table (Zero Horizontal Scroll) */}
          <div className="inv-table-wrap inv-desktop-only">
            <table className="inv-table">
              <thead>
                <tr>
                  <th className="inv-col-name">Instrumen &amp; Platform</th>
                  <th className="inv-col-class inv-col-secondary">Kelas Aset</th>
                  <th className="inv-col-unit inv-text-right">Unit</th>
                  <th className="inv-col-avg inv-col-secondary inv-text-right">Harga Rata-Rata</th>
                  <th className="inv-col-price inv-text-right">Harga Pasar</th>
                  <th className="inv-col-market inv-text-right">Nilai Pasar</th>
                  <th className="inv-col-pnl inv-text-right">Unrealized P/L</th>
                </tr>
              </thead>
              <tbody>
                {sortedHoldings.map((holding) => {
                  const { portfolio, instrument } = identity(holding);
                  const ticker = tickerBadgeText(instrument.symbol, instrument.displayName);
                  const money = (v: string) =>
                    formatMinor(v, instrument.currency, instrument.exponent);
                  const pnlBig =
                    holding.unrealizedMinor !== null ? BigInt(holding.unrealizedMinor) : null;
                  const pnlSign =
                    pnlBig !== null ? (pnlBig > 0n ? "+" : pnlBig < 0n ? "−" : "") : "";
                  const pnlAbs =
                    pnlBig !== null
                      ? pnlBig < 0n
                        ? (-pnlBig).toString()
                        : pnlBig.toString()
                      : null;

                  return (
                    <tr
                      key={`${portfolio.id}/${instrument.id}`}
                      onClick={(e) => onOpenHoldingInspector(holding, e.currentTarget)}
                      title="Klik untuk membuka rincian portofolio & aksi"
                    >
                      <td className="inv-col-name">
                        <div className="inv-instrument-cell">
                          <span className="inv-ticker-badge">{ticker}</span>
                          <div className="inv-instrument-copy">
                            <strong className="inv-truncate">{instrument.displayName}</strong>
                            <span className="inv-sub-truncate">
                              {portfolio.displayName} · Pokok {money(holding.costBasisMinor)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="inv-col-class inv-col-secondary">
                        <Chip tone="info">{instrument.typeName}</Chip>
                      </td>
                      <td className="inv-col-unit inv-text-right inv-tabular">
                        {formatQuantity(holding.quantity)}
                      </td>
                      <td className="inv-col-avg inv-col-secondary inv-text-right inv-tabular">
                        {formatInvestmentPrice(
                          holding.averageCost,
                          instrument.currency,
                          instrument.exponent
                        )}
                      </td>
                      <td className="inv-col-price inv-text-right inv-tabular">
                        {holding.price ? (
                          <div className="inv-price-cell">
                            <span className="inv-price-top">
                              <span className="inv-price-val">
                                {formatInvestmentPrice(
                                  holding.price.price,
                                  instrument.currency,
                                  instrument.exponent
                                )}
                              </span>
                              {instrument.isActive && (
                                <button
                                  type="button"
                                  className="inv-price-edit-btn"
                                  aria-label={`Ubah NAB manual ${instrument.displayName}`}
                                  title="Ubah harga / NAB manual"
                                  disabled={refreshing}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenForm({ mode: "price", instrumentId: instrument.id });
                                  }}
                                >
                                  <PencilSimple size={12} aria-hidden="true" />
                                </button>
                              )}
                            </span>
                            <span className="inv-price-meta">
                              {formatShortDateId(holding.price.asOf)} · {priceSourceShortLabel(holding.price)}
                            </span>
                          </div>
                        ) : (
                          <span className="inv-unpriced-tag">Set Harga</span>
                        )}
                      </td>
                      <td className="inv-col-market inv-text-right inv-tabular">
                        <strong>
                          {holding.marketMinor === null
                            ? "Belum ada harga"
                            : money(holding.marketMinor)}
                        </strong>
                      </td>
                      <td className="inv-col-pnl inv-text-right inv-tabular">
                        {pnlAbs !== null ? (
                          <div className="inv-pnl-inline">
                            <strong
                              className={
                                pnlBig! < 0n
                                  ? "pnl-negative"
                                  : pnlBig! > 0n
                                  ? "pnl-positive"
                                  : ""
                              }
                            >
                              {pnlSign}
                              {money(pnlAbs)}
                            </strong>
                            {holding.unrealizedPercent !== null && (
                              <span
                                className={`inv-pct-pill ${
                                  pnlBig! < 0n
                                    ? "inv-pct-pill--neg"
                                    : pnlBig! > 0n
                                    ? "inv-pct-pill--pos"
                                    : ""
                                }`}
                              >
                                {pnlBig! > 0n ? "+" : ""}
                                {holding.unrealizedPercent}%
                              </span>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile 2-Sided Compact Holding List */}
          <div className="inv-mobile-list inv-mobile-only" role="list" aria-label="Daftar kepemilikan investasi">
            {sortedHoldings.map((holding) => {
              const { portfolio, instrument } = identity(holding);
              const ticker = tickerBadgeText(instrument.symbol, instrument.displayName);
              const money = (v: string) =>
                formatMinor(v, instrument.currency, instrument.exponent);
              const pnlBig =
                holding.unrealizedMinor !== null ? BigInt(holding.unrealizedMinor) : null;
              const pnlSign =
                pnlBig !== null ? (pnlBig > 0n ? "+" : pnlBig < 0n ? "−" : "") : "";
              const pnlAbs =
                pnlBig !== null
                  ? pnlBig < 0n
                    ? (-pnlBig).toString()
                    : pnlBig.toString()
                  : null;

              return (
                <div
                  key={`${portfolio.id}/${instrument.id}`}
                  role="listitem"
                  className="inv-mobile-row"
                  onClick={(e) => onOpenHoldingInspector(holding, e.currentTarget)}
                >
                  <div className="inv-mobile-left">
                    <span className="inv-ticker-badge">{ticker}</span>
                    <div className="inv-instrument-copy">
                      <strong className="inv-truncate">{instrument.displayName}</strong>
                      <span className="inv-sub-truncate">
                        {formatQuantity(holding.quantity)} unit · Avg{" "}
                        {formatInvestmentPrice(
                          holding.averageCost,
                          instrument.currency,
                          instrument.exponent
                        )}
                      </span>
                      <span className="inv-sub-truncate">
                        {portfolio.displayName}
                        {holding.price
                          ? ` · NAB ${formatShortDateId(holding.price.asOf)} (${priceSourceShortLabel(holding.price)})`
                          : ""}
                      </span>
                    </div>
                  </div>
                  <div className="inv-mobile-right">
                    <strong className="inv-tabular">
                      {holding.marketMinor === null
                        ? "Belum ada harga"
                        : money(holding.marketMinor)}
                    </strong>
                    {pnlAbs !== null ? (
                      <span
                        className={`inv-mobile-pnl inv-tabular ${
                          pnlBig! < 0n ? "pnl-negative" : pnlBig! > 0n ? "pnl-positive" : ""
                        }`}
                      >
                        {pnlSign}
                        {money(pnlAbs)}
                        {holding.unrealizedPercent !== null
                          ? ` (${pnlBig! > 0n ? "+" : ""}${holding.unrealizedPercent}%)`
                          : ""}
                      </span>
                    ) : (
                      <span className="inv-unpriced-tag">Ketuk set harga</span>
                    )}
                    {holding.price && instrument.isActive && (
                      <button
                        type="button"
                        className="text-link inv-inline-reset"
                        disabled={refreshing}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenForm({ mode: "price", instrumentId: instrument.id });
                        }}
                      >
                        Ubah NAB
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
