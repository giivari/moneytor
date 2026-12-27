"use client";

import { TrendUp, WarningCircle } from "@phosphor-icons/react";
import { formatMinor } from "@/lib/finance/format";
import { formatQuantity, percentText, unitName } from "@/lib/investments/display";
import type { Holding, InvestmentPendingOrder, InvestmentSnapshot } from "@/lib/investments/types";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { Mark } from "../shared/ui/category-mark";
import type { FormState, Workspace } from "./investment-shared";
import { PendingOrdersSection } from "./pending-orders-section";

export interface InvestmentHoldingsTabProps {
  workspace: Workspace;
  /** Belum ada posisi, transaksi, maupun pesanan. */ fresh: boolean;
  canTrade: boolean;
  sortedHoldings: Holding[];
  refreshing: boolean;
  identity: (holding: Holding) => {
    portfolio: InvestmentSnapshot["portfolios"][number];
    instrument: InvestmentSnapshot["instruments"][number];
  };
  onStart: () => void;
  onOpenHoldingInspector: (holding: Holding, trigger?: HTMLElement | null) => void;
  onOpenForm: (state: FormState) => void;
  onSettleOrder: (order: InvestmentPendingOrder) => void;
  onCancelOrder: (order: InvestmentPendingOrder) => void;
}

export function InvestmentHoldingsTab({ workspace, fresh, canTrade, sortedHoldings, refreshing, identity, onStart, onOpenHoldingInspector, onOpenForm, onSettleOrder, onCancelOrder }: InvestmentHoldingsTabProps) {
  if (fresh) return (
    <section className="surface inv-start" aria-labelledby="investment-start-title">
      <Mark tint="investments"><TrendUp size={ICON_SM} /></Mark>
      <h2 id="investment-start-title">Belum ada investasi</h2>
      <p>Catat saham, reksa dana, emas, atau obligasi untuk melihat nilai dan untung ruginya di sini. Anda dipandu memilih tempat investasi, instrumen, lalu pembelian pertama.</p>
      <button type="button" className="finance-secondary" disabled={refreshing} onClick={onStart}>Mulai investasi</button>
    </section>
  );
  return (
    <div className="inv-workspace">
      {canTrade && <button type="button" className="finance-secondary inv-trade-button phone-only" disabled={refreshing} onClick={() => onOpenForm({ mode: "trade" })}>Catat beli / jual</button>}

      <PendingOrdersSection workspace={workspace} refreshing={refreshing} onSettle={onSettleOrder} onCancel={onCancelOrder} />

      {!sortedHoldings.length ? (
        <section className="surface finance-empty">
          <h2>Tidak ada posisi saat ini</h2>
          <p>Semua unit sudah terjual atau masih dalam proses. Transaksinya ada di Riwayat.</p>
        </section>
      ) : (
        <section className="surface inv-list" aria-label="Posisi investasi">
          <header className="card-head phone-only"><h2>Posisi</h2><span>{sortedHoldings.length}</span></header>
          <div className="list-head inv-holding wide-only" aria-hidden="true">
            <span>Posisi</span><span>Jumlah</span><span>Nilai sekarang</span><span>Untung/rugi</span>
          </div>
          <ul className="list-rows">
            {sortedHoldings.map((holding) => {
              const { portfolio, instrument } = identity(holding);
              const money = (value: string) => formatMinor(value, instrument.currency, instrument.exponent);
              const units = `${formatQuantity(holding.quantity)} ${unitName(instrument)}`;
              const pnl = holding.unrealizedMinor === null ? null : BigInt(holding.unrealizedMinor), plus = pnl !== null && pnl > 0n ? "+" : "";
              const tone = pnl === null || pnl === 0n ? "" : pnl < 0n ? "pnl-negative" : "pnl-positive";
              const percent = holding.unrealizedPercent === null ? "" : percentText(holding.unrealizedPercent);
              const market = holding.marketMinor === null ? <span className="list-warn"><WarningCircle size={ICON_SM} aria-hidden="true" />Isi harga</span> : <FinancialAmount value={money(holding.marketMinor)} />;
              const about = [[instrument.typeName, instrument.symbol].filter(Boolean).join(" "), portfolio.displayName].join(" · ");
              return (
                <li key={`${portfolio.id}/${instrument.id}`} className="list-row inspector-row inv-holding" onClick={(event) => onOpenHoldingInspector(holding, event.currentTarget.querySelector("button"))}>
                  <Mark tint="investments"><TrendUp size={ICON_SM} /></Mark>
                  <span className="list-copy">
                    <button type="button" className="inspector-row-trigger list-cut" aria-haspopup="dialog" title={instrument.displayName}><strong>{instrument.displayName}</strong></button>
                    <small className="list-cut wide-only" title={about}>{about}</small>
                    <small className="list-cut phone-only">{units} · {portfolio.displayName}</small>
                  </span>
                  <span className="wide-only">{units}</span>
                  <span className="wide-only">{market}</span>
                  <span className="wide-only inv-side">{pnl === null ? "—" : <><FinancialAmount value={`${plus}${money(pnl.toString())}`} className={tone} /><small>{percent}</small></>}</span>
                  <span className="phone-only inv-side">{market}{pnl !== null && <small className={tone}>{plus}{money(pnl.toString())}{percent && pnl !== 0n && ` (${percent})`}</small>}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
