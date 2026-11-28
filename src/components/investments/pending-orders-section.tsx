"use client";

import { ClockCountdown } from "@phosphor-icons/react";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import type { InvestmentPendingOrder } from "@/lib/investments/types";
import { Chip } from "../ui";
import { tickerBadgeText, type Workspace } from "./investment-shared";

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
  for (const order of activeOrders) {
    if (order.kind !== "buy" || order.grossMinor === null) continue;
    const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
    const exponent = instrument?.exponent ?? 0;
    const current = totalsByCurrency.get(order.currency) ?? { exponent, grossMinor: 0n };
    current.grossMinor += BigInt(order.grossMinor);
    totalsByCurrency.set(order.currency, current);
  }

  return (
    <section className="surface inv-pending-section" aria-labelledby="inv-pending-orders-title">
      <div className="inv-pending-header">
        <div className="inv-pending-title-wrap">
          <ClockCountdown size={18} aria-hidden="true" />
          <div>
            <h2 id="inv-pending-orders-title">Order dalam proses</h2>
            <p className="inv-pending-summary">
              {activeOrders.length} order menunggu konfirmasi NAB
              {totalsByCurrency.size > 0 && (
                <>
                  {" · Total dana "}
                  <strong>
                    {[...totalsByCurrency.entries()]
                      .map(([currency, info]) => formatMinor(info.grossMinor, currency, info.exponent))
                      .join(" + ")}
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>
        <Chip tone="warning">Kas sudah terpotong</Chip>
      </div>

      <div className="inv-pending-list" role="list" aria-label="Daftar order dalam proses">
        {activeOrders.map((order) => {
          const instrument = snapshot.instruments.find((i) => i.id === order.instrumentId);
          const portfolio = snapshot.portfolios.find((p) => p.id === order.portfolioId);
          const cashAsset = assets.find((a) => a.id === order.cashAssetId);
          const exponent = instrument?.exponent ?? 0;
          const ticker = tickerBadgeText(instrument?.symbol, instrument?.displayName);
          const hasFee = BigInt(order.feeMinor) > 0n;

          return (
            <div key={order.id} role="listitem" className="inv-pending-row">
              <div className="inv-pending-info">
                <span className="inv-ticker-badge">{ticker}</span>
                <div className="inv-instrument-copy">
                  <strong className="inv-truncate">
                    {instrument?.displayName ?? "Instrumen"}
                  </strong>
                  <span className="inv-sub-truncate">
                    {portfolio?.displayName ?? "Portofolio"} · {cashAsset?.displayName ?? "Aset kas"} · {formatDateTimeWib(order.orderedAt)}
                  </span>
                  {order.note && <span className="inv-sub-truncate">{order.note}</span>}
                </div>
              </div>

              <div className="inv-pending-right">
                <div className="inv-pending-amount inv-tabular">
                  <strong>
                    {order.grossMinor !== null
                      ? formatMinor(order.grossMinor, order.currency, exponent)
                      : "—"}
                  </strong>
                  {hasFee && (
                    <span className="inv-sub-truncate">
                      Biaya {formatMinor(order.feeMinor, order.currency, exponent)}
                    </span>
                  )}
                </div>
                <div className="inv-pending-actions">
                  <button
                    type="button"
                    className="button-primary inv-btn-sm"
                    disabled={refreshing}
                    onClick={() => onSettle(order)}
                  >
                    Selesaikan
                  </button>
                  <button
                    type="button"
                    className="row-action"
                    data-tone="danger"
                    disabled={refreshing}
                    onClick={() => onCancel(order)}
                  >
                    Batalkan
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
