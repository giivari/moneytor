"use client";

import { sortTemporal, sortNamed } from "@/lib/list-order";
import { useListSort } from "../use-list-sort";
import { AppLink as Link } from "@/components/app-link";
import { PageTabs } from "../page-tabs";
import { useState } from "react";
import { ExportMenuButton } from "../export-menu-button";
import { SectionHeading } from "../section-heading";
import { useMobileViewport } from "../use-mobile-viewport";
import { ChartLineUp, Check, PencilSimple, Plus } from "@phosphor-icons/react";
import { Chip, PageHeading } from "../ui";
import { ExcelStatusBar } from "../excel-status-bar";
import { useInspector, useInspectorSync, type InspectorEntry } from "../inspector";
import { useFinanceFeedback, useMutationPending } from "../finance-feedback";
import { LoadingIndicator } from "../loading-indicator";
import { formatMinor } from "@/lib/finance/format";
import { formatShortDateId } from "@/lib/format/date";
import { investmentWorkflow } from "@/lib/investments/workflow";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import { priceSourceShortLabel } from "@/lib/investments/trade-form";
import type { Holding, InvestmentPendingOrder, InvestmentTrade } from "@/lib/investments/types";
import {
  investmentRequest as request,
  tickerBadgeText,
  type Confirmation,
  type FormState,
  type Workspace,
} from "./investment-shared";
import { InvestmentForm } from "./investment-form-dialog";
import { InvestmentConfirmation, InvestmentTradeDetails } from "./investment-trade-details-dialog";
import { openHoldingInspectorEntry } from "./holding-inspector";
import { InvestmentTradesTab } from "./investment-trades-tab";
import { PendingOrdersSection } from "./pending-orders-section";
import { SettlePendingOrderDialog } from "./settle-pending-order-dialog";

export function InvestmentManager(workspace: Workspace) {
  const { snapshot } = workspace;
  const { open, close } = useInspector();
  useInspectorSync("holding:", snapshot, (id) => snapshot.holdings.find((item) => `holding:${item.portfolioId}:${item.instrumentId}` === id),
    (holding, update) => openHoldingInspector(holding, null, update));
  const [form, setForm] = useState<FormState | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<InvestmentTrade | null>(null);
  const [settlingOrder, setSettlingOrder] = useState<InvestmentPendingOrder | null>(null);
  const [history, setHistory] = useState(false);
  const tradeSort = useListSort("investments.history");
  const [showMoreTrades, setShowMoreTrades] = useState(false);
  const mobile = useMobileViewport();
  const [showArchived, setShowArchived] = useState(false);
  const [pendingTarget, setPendingTarget] = useState("");
  const { pending, begin, finish } = useMutationPending();
  const { notify, refresh, refreshing } = useFinanceFeedback();
  const [error, setError] = useState("");

  const workflow = investmentWorkflow(
    snapshot,
    workspace.assets.map((asset) => asset.currency)
  );
  const hasPair = snapshot.portfolios.some(
    (p) => p.isActive && snapshot.instruments.some((i) => i.isActive && i.currency === p.currency)
  );
  const trades = sortTemporal(
    snapshot.trades.filter((trade) => history || trade.status === "posted"),
    tradeSort.direction,
    (item) => item.occurredAt,
    (item) => item.id
  );
  const tradeLimit = mobile ? 8 : 15;
  const visibleTrades = showMoreTrades ? trades : trades.slice(0, tradeLimit);

  function openTradeDetails(trade: InvestmentTrade) {
    if (!refreshing) setSelectedTrade(trade);
  }

  const identity = (holding: Holding) => ({
    portfolio: snapshot.portfolios.find((p) => p.id === holding.portfolioId)!,
    instrument: snapshot.instruments.find((i) => i.id === holding.instrumentId)!,
  });

  async function restore(kind: "portfolio" | "instrument", id: string) {
    if (refreshing || !begin()) return;
    setError("");
    setPendingTarget(id);
    try {
      await request("restore", { kind, id });
      refresh();
      notify("Data investasi berhasil dipulihkan.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Data belum dapat dipulihkan.");
    } finally {
      finish();
    }
  }

  function restoreButton(kind: "portfolio" | "instrument", id: string, label = "Pulihkan") {
    return (
      <button
        type="button"
        className="row-action"
        disabled={pending || refreshing}
        aria-busy={pending && pendingTarget === id}
        onClick={() => void restore(kind, id)}
      >
        {pending && pendingTarget === id ? <LoadingIndicator>Memulihkan...</LoadingIndicator> : label}
      </button>
    );
  }

  function deleteButton(
    kind: "portfolio" | "instrument",
    item: { id: string; displayName: string; canDelete?: boolean }
  ) {
    return item.canDelete ? (
      <button
        type="button"
        className="row-action"
        data-tone="danger"
        disabled={pending || refreshing}
        onClick={() =>
          setConfirmation({
            operation: "delete",
            kind,
            id: item.id,
            title: `Hapus permanen ${item.displayName}?`,
            description:
              "Data ini belum memiliki referensi atau riwayat. Penghapusan tidak dapat dibatalkan. Server akan memeriksa ulang sebelum menghapus.",
          })
        }
      >
        Hapus permanen
      </button>
    ) : (
      <small className="finance-hint">Memiliki riwayat / referensi; tidak dapat dihapus.</small>
    );
  }

  async function refreshPrice(instrumentId: string) {
    if (!begin()) return;
    setError("");
    setPendingTarget(instrumentId);
    try {
      await request("price-refresh", { instrumentId, idempotencyKey: crypto.randomUUID() });
      refresh();
      notify("Harga berhasil diperbarui.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Harga belum dapat dimuat. Gunakan harga manual."
      );
    } finally {
      finish();
    }
  }

  function openHoldingInspector(
    holding: Holding,
    trigger?: HTMLElement | null,
    emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void = open,
  ) {
    openHoldingInspectorEntry(
      holding,
      { workspace, identity, close, setForm, refreshPrice, pending, refreshing },
      emit,
      trigger,
    );
  }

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
            disabled={refreshing}
            onClick={() =>
              setForm({
                mode: workflow.canTrade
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
            <span>{workflow.canTrade ? "Catat Beli / Jual" : "Mulai Investasi"}</span>
          </button>
        </>
      }
    />
  );

  // Strip Ringkasan Kompak (Menggantikan 4 Kartu KPI Raksasa & Tidak Terjepit 3 Kolom di Mobile)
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

  const sortedHoldings = sortNamed(
    snapshot.holdings,
    (holding) =>
      `${snapshot.portfolios.find((p) => p.id === holding.portfolioId)?.displayName ?? ""} ${
        snapshot.instruments.find((i) => i.id === holding.instrumentId)?.displayName ?? ""
      }`,
    (holding) => `${holding.portfolioId}/${holding.instrumentId}`
  );

  // Tab 1: Posisi & Valuasi (Tabel 7->5 Kolom Desktop & Daftar Baris Ajaib/Bibit Mobile)
  const holdingsPanel = (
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
                className="button-primary"
                type="button"
                disabled={refreshing}
                onClick={() => setForm({ mode: "portfolio" })}
              >
                <Plus size={16} /> Buat portofolio
              </button>
            )}
            {workflow.stage === "instrument" && (
              <button
                className="button-primary"
                type="button"
                disabled={refreshing}
                onClick={() =>
                  setForm({ mode: "instrument", portfolioId: workflow.portfolio?.id })
                }
              >
                <Plus size={16} /> Tambah instrumen
              </button>
            )}
            {workflow.stage === "ownership" && (
              <>
                <button
                  className="button-primary"
                  type="button"
                  disabled={refreshing}
                  onClick={() =>
                    setForm({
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
                      setForm({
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
                className="button-primary"
                type="button"
                disabled={refreshing}
                onClick={() =>
                  setForm({ mode: "price", instrumentId: workflow.unpriced?.instrumentId })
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
        onSettle={setSettlingOrder}
        onCancel={(order) => {
          const inst = snapshot.instruments.find((i) => i.id === order.instrumentId);
          const cashAsset = workspace.assets.find((a) => a.id === order.cashAssetId);
          if (order.kind === "sell") {
            setConfirmation({
              operation: "pending-order-cancel",
              id: order.id,
              title: `Batalkan order jual ${inst?.displayName ?? "instrumen"}?`,
              description: `Kunci sebesar ${order.quantity ? formatQuantity(order.quantity) : "0"} unit akan dilepas kembali. Tidak ada perubahan saldo kas karena dana pencairan belum masuk.`,
              successMessage: "Order jual dibatalkan dan unit kembali tersedia.",
            });
            return;
          }
          const totalRefund = BigInt(order.grossMinor ?? "0") + BigInt(order.feeMinor);
          setConfirmation({
            operation: "pending-order-cancel",
            id: order.id,
            title: `Batalkan order beli ${inst?.displayName ?? "instrumen"}?`,
            description: `Dana sebesar ${formatMinor(totalRefund, order.currency, inst?.exponent ?? 0)} akan dikembalikan ke ${cashAsset?.displayName ?? "rekening asal"} melalui jurnal pembalik (reversal).`,
            successMessage: "Order beli dibatalkan dan dana dikembalikan ke rekening asal.",
          });
        }}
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
            onClick={() => setForm({ mode: "opening" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Posisi Awal</span>
          </button>
          <button
            type="button"
            className="finance-secondary inv-btn-sm"
            disabled={refreshing}
            onClick={() => setForm({ mode: "instrument" })}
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
            Mulai dengan membuat portofolio dan instrumen di tab Platform &amp; Instrumen, lalu catat posisi awal atau transaksi pembelian.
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
                      onClick={(e) => openHoldingInspector(holding, e.currentTarget)}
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
                                    setForm({ mode: "price", instrumentId: instrument.id });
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

          {/* Mobile 2-Sided Compact Holding List (Ajaib / Bibit style from 095853.png) */}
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
                  onClick={(e) => openHoldingInspector(holding, e.currentTarget)}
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
                          setForm({ mode: "price", instrumentId: instrument.id });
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

  const historyPanel = (
    <InvestmentTradesTab
      snapshot={snapshot}
      trades={trades}
      visibleTrades={visibleTrades}
      tradeLimit={tradeLimit}
      tradeSort={tradeSort}
      history={history}
      showMoreTrades={showMoreTrades}
      onHistoryChange={(checked) => {
        setHistory(checked);
        setShowMoreTrades(false);
      }}
      onToggleShowMore={() => setShowMoreTrades((value) => !value)}
      onOpenTradeDetails={openTradeDetails}
    />
  );

  // Tab 3: Platform & Instrumen (Pengelolaan Master Portofolio & Ticker Harga Pasar)
  const marketPanel = (
    <div className="inv-workspace">
      <div className="inv-toolbar-bar">
        <label className="finance-history-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />{" "}
          Tampilkan yang diarsipkan (
          {snapshot.portfolios.filter((p) => !p.isActive).length +
            snapshot.instruments.filter((i) => !i.isActive).length}
          )
        </label>
        <div className="inv-toolbar-actions">
          <button
            type="button"
            className="finance-secondary inv-btn-sm"
            disabled={refreshing}
            onClick={() => setForm({ mode: "portfolio" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Tambah Portofolio</span>
          </button>
          <button
            type="button"
            className="button-primary inv-btn-sm"
            disabled={refreshing}
            onClick={() => setForm({ mode: "instrument" })}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>Tambah Instrumen</span>
          </button>
        </div>
      </div>

      <div className="investment-management-grid">
        <section className="surface inv-master-card">
          <SectionHeading
            title="Tempat Investasi (Portofolio / RDN)"
            action={
              <button
                type="button"
                className="row-action"
                disabled={refreshing}
                onClick={() => setForm({ mode: "portfolio" })}
              >
                <Plus size={14} /> Tambah
              </button>
            }
          />
          {!snapshot.portfolios.some((p) => showArchived || p.isActive) ? (
            <p className="finance-hint">Belum ada portofolio pada tampilan ini.</p>
          ) : (
            <div className="inv-master-list">
              {snapshot.portfolios
                .filter((p) => showArchived || p.isActive)
                .map((p) => (
                  <div className="inv-master-item" key={p.id}>
                    <div className="inv-master-info">
                      <strong>{p.displayName}</strong>
                      <small>
                        {p.providerName ?? "Tanpa penyedia"} · {p.currency}
                        {!p.isActive ? " · Diarsipkan" : ""}
                      </small>
                    </div>
                    <div className="investment-row-actions">
                      <button
                        type="button"
                        className="row-action"
                        disabled={refreshing}
                        onClick={() =>
                          setForm({
                            mode: "rename",
                            rename: { kind: "portfolio", id: p.id, displayName: p.displayName },
                          })
                        }
                      >
                        <PencilSimple size={14} /> Ubah
                      </button>
                      {!p.isActive && (
                        <>
                          {restoreButton("portfolio", p.id)}
                          {deleteButton("portfolio", p)}
                        </>
                      )}
                      {p.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          data-tone="warning"
                          disabled={refreshing}
                          onClick={() =>
                            setConfirmation({
                              operation: "archive",
                              kind: "portfolio",
                              id: p.id,
                              title: `Arsipkan ${p.displayName}?`,
                              description:
                                "Transaksi baru akan ditolak. Posisi terbuka dan seluruh riwayat tetap terlihat.",
                            })
                          }
                        >
                          Arsipkan
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="surface inv-master-card">
          <SectionHeading
            title="Daftar Instrumen &amp; Harga Pasar"
            action={
              <button
                type="button"
                className="row-action"
                disabled={refreshing}
                onClick={() => setForm({ mode: "instrument" })}
              >
                <Plus size={14} /> Tambah
              </button>
            }
          />
          {!snapshot.instruments.some((i) => showArchived || i.isActive) ? (
            <p className="finance-hint">Belum ada instrumen pada tampilan ini.</p>
          ) : (
            <div className="inv-master-list">
              {snapshot.instruments
                .filter((i) => showArchived || i.isActive)
                .map((i) => (
                  <div className="inv-master-item" key={i.id}>
                    <div className="inv-master-info">
                      <strong>{i.displayName}</strong>
                      <small>
                        {[i.symbol, i.market, i.typeName, i.currency, !i.isActive ? "Diarsipkan" : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <div className="investment-row-actions">
                      {i.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          disabled={refreshing}
                          onClick={() => setForm({ mode: "price", instrumentId: i.id })}
                        >
                          Ubah Harga
                        </button>
                      )}
                      <button
                        type="button"
                        className="row-action"
                        disabled={refreshing}
                        onClick={() =>
                          setForm({
                            mode: "rename",
                            rename: {
                              kind: "instrument",
                              id: i.id,
                              displayName: i.displayName,
                              symbol: i.symbol ?? "",
                              market: i.market ?? "",
                              priceSymbol: i.priceSymbol ?? "",
                            },
                          })
                        }
                      >
                        <PencilSimple size={14} /> Ubah
                      </button>
                      {!i.isActive && (
                        <>
                          {restoreButton("instrument", i.id)}
                          {deleteButton("instrument", i)}
                        </>
                      )}
                      {i.isActive && (
                        <button
                          type="button"
                          className="row-action"
                          data-tone="warning"
                          disabled={refreshing}
                          onClick={() =>
                            setConfirmation({
                              operation: "archive",
                              kind: "instrument",
                              id: i.id,
                              title: `Arsipkan ${i.displayName}?`,
                              description:
                                "Transaksi baru akan ditolak. Posisi yang masih dimiliki tetap dihitung.",
                            })
                          }
                        >
                          Arsipkan
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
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

      {error && (
        <p className="finance-error" role="alert">
          {error}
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

      {selectedTrade && (
        <InvestmentTradeDetails
          workspace={workspace}
          trade={selectedTrade}
          refreshing={refreshing}
          onClose={() => setSelectedTrade(null)}
          onCorrect={() => {
            setSelectedTrade(null);
            setForm({ mode: "trade", trade: selectedTrade });
          }}
          onVoid={() => {
            setSelectedTrade(null);
            setConfirmation({
              operation: "void",
              id: selectedTrade.id,
              title: "Batalkan transaksi investasi?",
              description:
                "Pergerakan kas akan dibalik dan riwayat posisi dihitung ulang. Pembatalan ditolak bila penjualan berikutnya akan kekurangan unit.",
            });
          }}
        />
      )}

      {form && (
        <InvestmentForm
          key={JSON.stringify(form)}
          workspace={workspace}
          state={form}
          onClose={() => setForm(null)}
        />
      )}

      {settlingOrder && (
        <SettlePendingOrderDialog
          key={settlingOrder.id}
          workspace={workspace}
          order={settlingOrder}
          onClose={() => setSettlingOrder(null)}
        />
      )}

      {confirmation && (
        <InvestmentConfirmation action={confirmation} onClose={() => setConfirmation(null)} />
      )}
    </div>
  );
}
