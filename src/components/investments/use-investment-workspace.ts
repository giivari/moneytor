"use client";

import { useState } from "react";
import { sortNamed, sortTemporal } from "@/lib/list-order";
import { formatMinor } from "@/lib/finance/format";
import { formatQuantity } from "@/lib/investments/display";
import { investmentWorkflow } from "@/lib/investments/workflow";
import type { Holding, InvestmentPendingOrder, InvestmentTrade } from "@/lib/investments/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { useListSort } from "../shared/list/use-list-sort";
import { useMobileViewport } from "../shared/list/use-mobile-viewport";
import { openHoldingInspectorEntry } from "./holding-inspector";
import {
  investmentRequest as request,
  type Confirmation,
  type FormState,
  type Workspace,
} from "./investment-shared";

export function useInvestmentWorkspace(workspace: Workspace) {
  const { snapshot } = workspace;
  const { open, close } = useInspector();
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

  const identity = (holding: Holding) => ({
    portfolio: snapshot.portfolios.find((p) => p.id === holding.portfolioId)!,
    instrument: snapshot.instruments.find((i) => i.id === holding.instrumentId)!,
  });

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

  useInspectorSync(
    "holding:",
    snapshot,
    (id) => snapshot.holdings.find((item) => `holding:${item.portfolioId}:${item.instrumentId}` === id),
    (holding, update) => openHoldingInspector(holding, null, update),
  );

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

  function openTradeDetails(trade: InvestmentTrade) {
    if (!refreshing) setSelectedTrade(trade);
  }

  function confirmCancelOrder(order: InvestmentPendingOrder) {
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
  }

  const workflow = investmentWorkflow(
    snapshot,
    workspace.assets.map((asset) => asset.currency),
  );
  const hasPair = snapshot.portfolios.some(
    (p) => p.isActive && snapshot.instruments.some((i) => i.isActive && i.currency === p.currency),
  );
  const trades = sortTemporal(
    snapshot.trades.filter((trade) => history || trade.status === "posted"),
    tradeSort.direction,
    (item) => item.occurredAt,
    (item) => item.id,
  );
  const tradeLimit = mobile ? 8 : 15;
  const visibleTrades = showMoreTrades ? trades : trades.slice(0, tradeLimit);
  const sortedHoldings = sortNamed(
    snapshot.holdings,
    (holding) =>
      `${snapshot.portfolios.find((p) => p.id === holding.portfolioId)?.displayName ?? ""} ${
        snapshot.instruments.find((i) => i.id === holding.instrumentId)?.displayName ?? ""
      }`,
    (holding) => `${holding.portfolioId}/${holding.instrumentId}`,
  );

  return {
    form, setForm, confirmation, setConfirmation, selectedTrade, setSelectedTrade,
    settlingOrder, setSettlingOrder, history, setHistory, tradeSort,
    showMoreTrades, setShowMoreTrades, showArchived, setShowArchived,
    pendingTarget, pending, refreshing, error,
    workflow, hasPair, trades, tradeLimit, visibleTrades, sortedHoldings,
    identity, restore, openTradeDetails, openHoldingInspector, confirmCancelOrder,
  };
}
