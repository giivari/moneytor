"use client";

import { ClockCountdown, X } from "@phosphor-icons/react";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { formatQuantity } from "@/lib/investments/display";
import type { InvestmentPendingOrder } from "@/lib/investments/types";
import { Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import type { Workspace } from "./investment-shared";

export interface PendingOrdersSectionProps {
  workspace: Workspace;
  refreshing: boolean;
  onSettle: (order: InvestmentPendingOrder) => void;
  onCancel: (order: InvestmentPendingOrder) => void;
}

export function PendingOrdersSection({
  workspace,
  refreshing,
  onSettle,
  onCancel,
}: PendingOrdersSectionProps) {
  const { snapshot, assets } = workspace;
  const activeOrders = (snapshot.pendingOrders ?? []).filter((o) => o.status === "pending");
  if (!activeOrders.length) return null;

  const totalsByCurrency = new Map<string, { exponent: number; grossMinor: bigint }>();
  let pendingSellCount = 0;
  for (const order of activeOrders) {
    if (order.kind === "sell") {
      pendingSellCount++;
      continue;
    }
    if (order.grossMinor === null) continue;
    const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
    const exponent = instrument?.exponent ?? 0;
    const current = totalsByCurrency.get(order.currency) ?? { exponent, grossMinor: 0n };
    current.grossMinor += BigInt(order.grossMinor);
    totalsByCurrency.set(order.currency, current);
  }

  return (
    <section className="mutasi-list" aria-labelledby="inv-pending-orders-title">
      <h2 id="inv-pending-orders-title" className="list-band">Dalam proses
        <span>{activeOrders.length} pesanan{totalsByCurrency.size > 0 && ` · beli ${[...totalsByCurrency.entries()].map(([currency, info]) => formatMinor(info.grossMinor, currency, info.exponent)).join(" + ")}`}{pendingSellCount > 0 && ` · ${pendingSellCount} penjualan`}</span>
      </h2>
      <ul className="list-rows">
        {activeOrders.map((order) => {
          const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
          const portfolio = snapshot.portfolios.find((p) => p.id === order.portfolioId);
          const cashAsset = assets.find((a) => a.id === order.cashAssetId);
          const exponent = instrument?.exponent ?? 0, sell = order.kind === "sell", name = instrument?.displayName ?? "Instrumen";
          const about = [formatDateTimeWib(order.orderedAt), portfolio?.displayName, `${sell ? "ke" : "dari"} ${cashAsset?.displayName ?? "aset kas"}`,
            BigInt(order.feeMinor) > 0n && `biaya ${formatMinor(order.feeMinor, order.currency, exponent)}`, sell ? "unitnya terkunci" : "kasnya sudah terpotong", order.note].filter(Boolean).join(" · ");
          return (
            <li key={order.id} className="list-row inv-pending">
              <Mark><ClockCountdown size={ICON_SM} /></Mark>
              <span className="list-copy">
                <strong className="list-cut" title={name}>{sell ? "Jual" : "Beli"} {name}</strong>
                <small className="list-cut" title={about}>{about}</small>
              </span>
              {sell ? <strong>{order.quantity !== null ? `${formatQuantity(order.quantity)} unit` : "—"}</strong>
                : order.grossMinor !== null ? <FinancialAmount value={formatMinor(order.grossMinor, order.currency, exponent)} /> : <strong>—</strong>}
              <button type="button" className="finance-secondary" disabled={refreshing} onClick={() => onSettle(order)}>Selesaikan</button>
              <button type="button" className="icon-button" aria-label={`Batalkan pesanan ${name}`} title="Batalkan pesanan" disabled={refreshing} onClick={() => onCancel(order)}><X size={ICON_SM} aria-hidden="true" /></button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
