"use client";

import { Check, Plus, TrendUp, WarningCircle } from "@phosphor-icons/react";
import { AppLink as Link } from "@/components/shared/layout/app-link";
import { formatMinor } from "@/lib/finance/format";
import { formatShortDateId } from "@/lib/format/date";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import { priceSourceShortLabel } from "@/lib/investments/trade-form";
import type { investmentWorkflow } from "@/lib/investments/workflow";
import type { Holding, InvestmentPendingOrder, InvestmentSnapshot } from "@/lib/investments/types";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { Mark } from "../shared/ui/category-mark";
import { tickerBadgeText, type FormState, type Workspace } from "./investment-shared";
import { PendingOrdersSection } from "./pending-orders-section";

export interface InvestmentHoldingsTabProps {
  workspace: Workspace;
  workflow: ReturnType<typeof investmentWorkflow>;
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

      {!sortedHoldings.length ? (
        <section className="surface finance-empty">
          <h2>Belum ada posisi instrumen aktif</h2>
          <p>
            Mulai dengan membuat portofolio dan instrumen di tampilan Portofolio &amp; instrumen, lalu catat posisi awal atau transaksi pembelian.
          </p>
        </section>
      ) : (
        <section className="mutasi-list" aria-label="Posisi investasi">
          <div className="list-head inv-holding wide-only" aria-hidden="true">
            <span>Instrumen</span><span>Unit</span><span className="inv-secondary">Harga rata-rata</span><span>Harga pasar</span><span>Nilai pasar</span><span>Untung rugi</span>
          </div>
          <ul className="list-rows">
            {sortedHoldings.map((holding) => {
              const { portfolio, instrument } = identity(holding);
              const money = (value: string) => formatMinor(value, instrument.currency, instrument.exponent);
              const price = (value: string) => formatInvestmentPrice(value, instrument.currency, instrument.exponent);
              const units = `${formatQuantity(holding.quantity)} unit`;
              const pnl = holding.unrealizedMinor === null ? null : BigInt(holding.unrealizedMinor), plus = pnl !== null && pnl > 0n ? "+" : "";
              const tone = pnl === null || pnl === 0n ? "" : pnl < 0n ? "pnl-negative" : "pnl-positive";
              const percent = holding.unrealizedPercent === null ? "" : `${plus}${holding.unrealizedPercent}%`;
              const market = holding.marketMinor === null ? <span className="list-warn"><WarningCircle size={14} weight="fill" aria-hidden="true" />Isi harga</span> : <FinancialAmount value={money(holding.marketMinor)} />;
              const about = [tickerBadgeText(instrument.symbol, instrument.displayName), instrument.typeName, portfolio.displayName].join(" · ");
              return (
                <li key={`${portfolio.id}/${instrument.id}`} className="list-row inspector-row inv-holding" onClick={(event) => onOpenHoldingInspector(holding, event.currentTarget.querySelector("button"))}>
                  <Mark tint="investments"><TrendUp size={ICON_SM} /></Mark>
                  <span className="list-copy">
                    <button type="button" className="inspector-row-trigger list-cut" aria-haspopup="dialog" title={instrument.displayName}><strong>{instrument.displayName}</strong></button>
                    <small className="list-cut wide-only" title={about}>{about}</small>
                    <small className="list-cut phone-only">{units} · {portfolio.displayName}</small>
                  </span>
                  <span className="wide-only">{formatQuantity(holding.quantity)}</span>
                  <span className="wide-only inv-secondary">{price(holding.averageCost)}</span>
                  <span className="wide-only" title={holding.price ? `${formatShortDateId(holding.price.asOf)} · ${priceSourceShortLabel(holding.price)}` : undefined}>{holding.price ? price(holding.price.price) : "—"}</span>
                  <span className="wide-only">{market}</span>
                  <span className="wide-only">{pnl === null ? "—" : <><FinancialAmount value={`${plus}${money(pnl.toString())}`} className={tone} /><small>{percent}</small></>}</span>
                  <span className="phone-only inv-side">{market}{pnl !== null && <small className={tone}>{plus}{money(pnl.toString())}{percent && ` (${percent})`}</small>}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
