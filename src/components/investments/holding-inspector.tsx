"use client";

import { ArrowClockwise } from "@phosphor-icons/react";
import { formatDateId } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import { decimal } from "@/lib/investments/math";
import { priceSourceDetailLabel } from "@/lib/investments/trade-form";
import type { Holding, InvestmentSnapshot } from "@/lib/investments/types";
import type { InspectorEntry } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount, Chip } from "../shared/ui/ui";
import { OpeningHistory } from "./opening-history";
import { Pnl, tickerBadgeText, type FormState, type Workspace } from "./investment-shared";

export interface HoldingInspectorContext {
  workspace: Workspace;
  identity: (holding: Holding) => {
    portfolio: InvestmentSnapshot["portfolios"][number];
    instrument: InvestmentSnapshot["instruments"][number];
  };
  close: () => void;
  setForm: (state: FormState) => void;
  refreshPrice: (instrumentId: string) => Promise<void>;
  pending: boolean;
  refreshing: boolean;
}

export function openHoldingInspectorEntry(
  holding: Holding,
  ctx: HoldingInspectorContext,
  emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void,
  trigger?: HTMLElement | null,
) {
  const { workspace, identity, close, setForm, refreshPrice, pending, refreshing } = ctx;
  const { snapshot } = workspace;
    const { portfolio, instrument } = identity(holding);
    const money = (v: string) => formatMinor(v, instrument.currency, instrument.exponent);
    const ticker = tickerBadgeText(instrument.symbol, instrument.displayName);
    const canTradeInstrument =
      portfolio.isActive &&
      instrument.isActive &&
      workspace.assets.some((a) => a.currency === instrument.currency);
    const canSellInstrument = canTradeInstrument && decimal(holding.availableQuantity ?? holding.quantity, true) > 0n;
    const hasPendingSell = (holding.pendingSellQuantity ?? "0") !== "0";
    const pnlBig = holding.unrealizedMinor !== null ? BigInt(holding.unrealizedMinor) : null;
    const pnlSign = pnlBig !== null ? (pnlBig > 0n ? "+" : pnlBig < 0n ? "−" : "") : "";
    const pnlAbs =
      pnlBig !== null ? (pnlBig < 0n ? (-pnlBig).toString() : pnlBig.toString()) : null;

    emit(
      {
        id: `holding:${portfolio.id}:${instrument.id}`,
        title: "Rincian Portofolio",
        subtitle: `${instrument.displayName} · ${portfolio.displayName}`,
        body: (
          <div className="inspector-cards">
            {/* Kartu 1: Ringkasan Hero Posisi */}
            <section className="inspector-card inspector-card--hero">
              <div className="inspector-card-top">
                <span className="inspector-ref-badge">{ticker}</span>
                <Chip tone="info">{instrument.typeName}</Chip>
              </div>
              <div className="inspector-hero-metric">
                <span className="inspector-hero-caption">Nilai Pasar Saat Ini (Market Value)</span>
                <div className="inspector-hero-amount">
                  <Amount
                    value={
                      holding.marketMinor === null
                        ? "Belum ada harga"
                        : money(holding.marketMinor)
                    }
                    level="summary"
                    tone={
                      pnlBig !== null && pnlBig < 0n
                        ? "negative"
                        : pnlBig !== null && pnlBig > 0n
                        ? "positive"
                        : ""
                    }
                  />
                </div>
              </div>
              <p className="inspector-hero-title">{instrument.displayName}</p>
              <div className="inspector-meta-grid">
                <div>
                  <span className="inspector-meta-label">Platform / Sekuritas</span>
                  <strong className="inspector-meta-value">{portfolio.displayName}</strong>
                </div>
                <div>
                  <span className="inspector-meta-label">Kepemilikan Aktif</span>
                  <strong className="inspector-meta-value">
                    {formatQuantity(holding.quantity)} unit
                  </strong>
                </div>
                {hasPendingSell && (
                  <div>
                    <span className="inspector-meta-label">Tersedia Dijual (Dikunci Jual)</span>
                    <strong className="inspector-meta-value">
                      {formatQuantity(holding.availableQuantity)} unit ({formatQuantity(holding.pendingSellQuantity)} terkunci)
                    </strong>
                  </div>
                )}
              </div>
            </section>

            {/* Kartu 2: Bedah Valuasi & Harga Pasar */}
            <section className="inspector-card inspector-card--breakdown">
              <h3 className="inspector-card-heading">Bedah Valuasi &amp; Harga Pasar</h3>
              <InspectorFacts
                items={[
                  {
                    label: "Biaya perolehan tersisa (Modal Pokok)",
                    value: <Amount value={money(holding.costBasisMinor)} />,
                  },
                  {
                    label: "Harga beli rata-rata / unit",
                    value: formatInvestmentPrice(
                      holding.averageCost,
                      instrument.currency,
                      instrument.exponent
                    ),
                  },
                  {
                    label: "Harga pasar terakhir / unit",
                    value: holding.price
                      ? formatInvestmentPrice(
                          holding.price.price,
                          instrument.currency,
                          instrument.exponent
                        )
                      : "Belum diatur",
                  },
                  ...(holding.price
                    ? [
                        {
                          label: "Sumber & tanggal NAB / harga",
                          value: `${priceSourceDetailLabel(holding.price)} · ${formatDateId(holding.price.asOf)}`,
                        },
                      ]
                    : []),
                  {
                    label: "Laba/rugi belum terealisasi",
                    value:
                      pnlAbs !== null ? (
                        <Amount
                          value={`${pnlSign}${money(pnlAbs)}${
                            holding.unrealizedPercent !== null
                              ? ` (${pnlBig! > 0n ? "+" : ""}${holding.unrealizedPercent}%)`
                              : ""
                          }`}
                          tone={pnlBig! < 0n ? "negative" : pnlBig! > 0n ? "positive" : ""}
                        />
                      ) : (
                        "Belum ada harga"
                      ),
                  },
                  {
                    label: "Laba/rugi terealisasi",
                    value: (
                      <Pnl
                        value={holding.realizedMinor}
                        currency={instrument.currency}
                        exponent={instrument.exponent}
                      />
                    ),
                  },
                ]}
              />
              {holding.opening && (
                <OpeningHistory
                  opening={holding.opening}
                  currency={instrument.currency}
                  exponent={instrument.exponent}
                />
              )}
            </section>

            {/* Kartu 3: Tindakan Transaksi & Harga */}
            <section className="inspector-card inspector-card--actions">
              <div className="inv-inspector-actions">
                <button
                  type="button"
                  className="button-primary"
                  disabled={!canTradeInstrument || refreshing}
                  onClick={() => {
                    close();
                    setForm({
                      mode: "trade",
                      kind: "buy",
                      portfolioId: portfolio.id,
                      instrumentId: instrument.id,
                    });
                  }}
                >
                  Beli
                </button>
                <button
                  type="button"
                  className="finance-secondary"
                  disabled={!canSellInstrument || refreshing}
                  onClick={() => {
                    close();
                    setForm({
                      mode: "trade",
                      kind: "sell",
                      portfolioId: portfolio.id,
                      instrumentId: instrument.id,
                    });
                  }}
                >
                  Jual
                </button>
                <button
                  type="button"
                  className="finance-secondary"
                  disabled={!instrument.isActive || refreshing}
                  onClick={() => {
                    close();
                    setForm({ mode: "price", instrumentId: instrument.id });
                  }}
                >
                  {holding.price ? "Ubah Harga / NAB" : "Tambah Harga"}
                </button>
                {holding.price?.sourceType === "manual" && instrument.isActive && (
                  <button
                    type="button"
                    className="finance-secondary"
                    disabled={refreshing}
                    onClick={() => {
                      close();
                      setForm({ mode: "price-correct", instrumentId: instrument.id, price: holding.price! });
                    }}
                  >
                    Koreksi NAB Manual
                  </button>
                )}
                {snapshot.providerConfigured &&
                  instrument.isActive &&
                  Boolean(instrument.priceSymbol || instrument.symbol) && (
                    <button
                      type="button"
                      className="finance-secondary"
                      disabled={pending || refreshing}
                      onClick={() => {
                        close();
                        void refreshPrice(instrument.id);
                      }}
                    >
                      <ArrowClockwise size={14} aria-hidden="true" />
                      <span>Harga Otomatis</span>
                    </button>
                  )}
                {holding.opening && (
                  <button
                    type="button"
                    className="finance-secondary"
                    disabled={!portfolio.isActive || !instrument.isActive || refreshing}
                    onClick={() => {
                      close();
                      setForm({
                        mode: "opening-correct",
                        portfolioId: portfolio.id,
                        instrumentId: instrument.id,
                        opening: holding.opening!,
                      });
                    }}
                  >
                    Koreksi Posisi Awal
                  </button>
                )}
              </div>
            </section>
          </div>
        ),
      },
      trigger ?? (document.activeElement as HTMLElement | null)
    );
  }
