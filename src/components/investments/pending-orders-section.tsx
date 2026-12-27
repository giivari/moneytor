"use client";

import { ClockCountdown, X } from "@phosphor-icons/react";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { formatQuantity } from "@/lib/investments/display";
import type { InvestmentPendingOrder } from "@/lib/investments/types";
import { Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { DetailPanel } from "../shared/ui/detail-panel";
import { InspectorRow, InspectorRowButton, useInspectorActions } from "../shared/ui/inspector";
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
          const title = `${sell ? "Jual" : "Beli"} ${name}`;
          const value = sell ? order.quantity !== null ? `${formatQuantity(order.quantity)} unit` : "—" : order.grossMinor !== null ? formatMinor(order.grossMinor, order.currency, exponent) : "—";
          return (
            <InspectorRow key={order.id} id={`order:${order.id}`} title={title} subtitle="Dalam proses" className="list-row inv-pending" detail={
              <OrderPanel caption={sell ? "Unit yang dijual" : "Nilai pesanan"} amount={value} facts={[
                { label: "Dipesan", value: formatDateTimeWib(order.orderedAt) },
                { label: "Portofolio", value: portfolio?.displayName ?? "Portofolio tersimpan" },
                { label: sell ? "Uang masuk ke" : "Uang keluar dari", value: cashAsset?.displayName ?? "Akun tersimpan" },
                { label: "Biaya", value: formatMinor(order.feeMinor, order.currency, exponent) },
                { label: "Status", value: sell ? "Unit terkunci sampai selesai" : "Kas sudah terpotong" },
                ...(order.note ? [{ label: "Catatan", value: order.note }] : []),
              ]} disabled={refreshing} onSettle={() => onSettle(order)} onCancel={() => onCancel(order)} />}>
              <Mark><ClockCountdown size={ICON_SM} /></Mark>
              <span className="list-copy">
                <InspectorRowButton className="list-cut"><strong title={name}>{title}</strong></InspectorRowButton>
                <small className="list-cut" title={about}>{about}</small>
              </span>
              {sell ? <strong className="wide-only">{value}</strong> : <span className="wide-only"><FinancialAmount value={value} /></span>}
              <button type="button" className="finance-secondary" disabled={refreshing} onClick={() => onSettle(order)}>Selesaikan</button>
              <button type="button" className="icon-button wide-only" aria-label={`Batalkan pesanan ${name}`} title="Batalkan pesanan" disabled={refreshing} onClick={() => onCancel(order)}><X size={ICON_SM} aria-hidden="true" /></button>
            </InspectorRow>
          );
        })}
      </ul>
    </section>
  );
}

/** Menutup panel sebelum membuka dialognya. Terpisah dari daftarnya: daftar yang ikut membaca panel akan terus membangun ulang isinya. */
function OrderPanel({ caption, amount, facts, disabled, onSettle, onCancel }: Pick<Parameters<typeof DetailPanel>[0], "caption" | "amount" | "facts"> & { disabled: boolean; onSettle: () => void; onCancel: () => void }) {
  const { close } = useInspectorActions(), leave = (action: () => void) => () => { close(); action(); };
  return <DetailPanel caption={caption} amount={amount} facts={facts} disabled={disabled} primary={{ label: "Selesaikan", onClick: leave(onSettle) }} quiet={[{ label: "Batalkan pesanan", onClick: leave(onCancel) }]} />;
}
