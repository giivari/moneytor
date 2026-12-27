"use client";

import { formatDateId } from "@/lib/format/date";
import { investmentCashMinor } from "@/lib/record-values";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity, percentText, unitName } from "@/lib/investments/display";
import { decimal } from "@/lib/investments/math";
import { priceSourceShortLabel } from "@/lib/investments/trade-form";
import type { Holding, InvestmentSnapshot, InvestmentTrade } from "@/lib/investments/types";
import { sortTemporal } from "@/lib/list-order";
import type { InspectorEntry } from "../shared/ui/inspector";
import { DetailPanel } from "../shared/ui/detail-panel";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount } from "../shared/ui/ui";
import { OpeningHistory } from "./opening-history";
import { Pnl, type FormState, type Workspace } from "./investment-shared";

type Emit = (entry: InspectorEntry, trigger?: HTMLElement | null) => void;
const focused = () => document.activeElement as HTMLElement | null;
const signed = (value: string | bigint) => (BigInt(value) > 0n ? "+" : "");
const toneOf = (value: string | bigint) => (BigInt(value) < 0n ? "pnl-negative" : BigInt(value) > 0n ? "pnl-positive" : "");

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

export function openHoldingInspectorEntry(holding: Holding, ctx: HoldingInspectorContext, emit: Emit, trigger?: HTMLElement | null) {
  const { workspace, identity, close, setForm, refreshPrice, pending, refreshing } = ctx, { snapshot } = workspace;
  const { portfolio, instrument } = identity(holding), unit = unitName(instrument);
  const money = (value: string) => formatMinor(value, instrument.currency, instrument.exponent);
  const price = (value: string) => formatInvestmentPrice(value, instrument.currency, instrument.exponent);
  const live = portfolio.isActive && instrument.isActive;
  const canTrade = live && workspace.assets.some((asset) => asset.currency === instrument.currency);
  const locked = decimal(holding.pendingSellQuantity ?? "0", true) > 0n, pnl = holding.unrealizedMinor;
  const leave = (form: FormState) => () => { close(); setForm(form); };
  const pair = { portfolioId: portfolio.id, instrumentId: instrument.id };
  const trades = sortTemporal(snapshot.trades.filter((trade) => trade.status === "posted" && trade.portfolioId === portfolio.id && trade.instrumentId === instrument.id), "desc", (trade) => trade.occurredAt, (trade) => trade.id);

  emit({
    id: `holding:${portfolio.id}:${instrument.id}`,
    title: instrument.displayName,
    subtitle: `${instrument.typeName} · ${portfolio.displayName}`,
    body: (
      <DetailPanel
        caption="Nilai sekarang"
        amount={holding.marketMinor === null ? "Belum ada harga" : money(holding.marketMinor)}
        link={pnl !== null && <small className={toneOf(pnl)}>{signed(pnl)}{money(pnl)}{holding.unrealizedPercent !== null && ` (${percentText(holding.unrealizedPercent)})`}</small>}
        facts={[
          { label: "Jumlah", value: `${formatQuantity(holding.quantity)} ${unit}` },
          ...(locked ? [{ label: "Bisa dijual", value: `${formatQuantity(holding.availableQuantity)} ${unit}, ${formatQuantity(holding.pendingSellQuantity)} menunggu proses` }] : []),
          { label: "Modal", value: <Amount value={money(holding.costBasisMinor)} /> },
          { label: "Harga rata-rata", value: price(holding.averageCost) },
          { label: "Harga sekarang", value: holding.price ? price(holding.price.price) : "Belum diisi" },
          ...(holding.price ? [{ label: "Harga diperbarui", value: `${formatDateId(holding.price.asOf)} · ${priceSourceShortLabel(holding.price)}` }] : []),
          { label: "Untung dari penjualan", value: <Pnl value={holding.realizedMinor} currency={instrument.currency} exponent={instrument.exponent} /> },
        ]}
        primary={{ label: "Catat beli / jual", disabled: !canTrade || refreshing, onClick: leave({ mode: "trade", ...pair }) }}
        secondary={[{ label: holding.price ? "Perbarui harga" : "Isi harga", disabled: !instrument.isActive || refreshing, onClick: leave({ mode: "price", instrumentId: instrument.id }) }]}
        quiet={[
          ...(snapshot.providerConfigured && instrument.isActive && Boolean(instrument.priceSymbol || instrument.symbol)
            ? [{ label: "Ambil harga otomatis", disabled: pending || refreshing, onClick: () => { close(); void refreshPrice(instrument.id); } }] : []),
          ...(holding.price?.sourceType === "manual" && instrument.isActive ? [{ label: "Koreksi harga terakhir", disabled: refreshing, onClick: leave({ mode: "price-correct", instrumentId: instrument.id, price: holding.price }) }] : []),
          ...(holding.opening ? [{ label: "Koreksi posisi awal", disabled: !live || refreshing, onClick: leave({ mode: "opening-correct", ...pair, opening: holding.opening }) }] : []),
        ]}
        fold={{ label: "Riwayat posisi ini", content: <>
          {trades.length > 0 && <InspectorFacts items={trades.map((trade) => ({
            label: `${trade.kind === "buy" ? "Beli" : "Jual"} ${formatQuantity(trade.quantity)} ${unit} · ${formatDateId(trade.occurredAt)}`,
            value: <Amount value={`${trade.kind === "buy" ? "−" : "+"}${money(investmentCashMinor(trade))}`} />,
          }))} />}
          {holding.opening ? <OpeningHistory opening={holding.opening} currency={instrument.currency} exponent={instrument.exponent} />
            : !trades.length && <p className="inspector-note">Belum ada transaksi.</p>}
        </> }}
      />
    ),
  }, trigger ?? focused());
}

/** Rincian satu transaksi beli atau jual. Koreksi dan pembatalan ada di sini, bukan di barisnya. */
export function openTradeEntry(trade: InvestmentTrade, { workspace, refreshing, onCorrect, onVoid }: {
  workspace: Workspace; refreshing: boolean; onCorrect: (trade: InvestmentTrade) => void; onVoid: (trade: InvestmentTrade) => void;
}, emit: Emit, trigger?: HTMLElement | null) {
  const instrument = workspace.snapshot.instruments.find((item) => item.id === trade.instrumentId)!, buy = trade.kind === "buy";
  const money = (value: string) => formatMinor(value, trade.currency, instrument.exponent), posted = trade.status === "posted";
  const portfolio = workspace.snapshot.portfolios.find((item) => item.id === trade.portfolioId)?.displayName ?? "Portofolio tersimpan";
  emit({
    id: `trade:${trade.id}`, title: `${buy ? "Beli" : "Jual"} ${instrument.displayName}`, subtitle: `${instrument.typeName} · ${portfolio}`,
    body: <DetailPanel caption={buy ? "Uang keluar" : "Uang masuk"} amount={money(investmentCashMinor(trade))}
      notice={!posted && <p className="ui-notice" data-tone="warning">{trade.status === "voided" ? "Transaksi ini sudah dibatalkan." : "Catatan ini sudah diganti oleh koreksi."}</p>}
      facts={[
        { label: "Tanggal", value: `${new Date(trade.occurredAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB` },
        { label: buy ? "Dari akun" : "Ke akun", value: workspace.assets.find((asset) => asset.id === trade.cashAssetId)?.displayName ?? "Akun tersimpan" },
        { label: "Jumlah", value: `${formatQuantity(trade.quantity)} ${unitName(instrument)}` },
        { label: "Harga satuan", value: formatInvestmentPrice(trade.unitPrice, trade.currency, instrument.exponent) },
        { label: "Nilai transaksi", value: <Amount value={money(trade.grossMinor)} /> },
        { label: "Biaya", value: <Amount value={money(trade.feeMinor)} /> },
        ...(trade.realizedMinor !== null ? [{ label: "Untung dari penjualan", value: <Pnl value={trade.realizedMinor} currency={trade.currency} exponent={instrument.exponent} /> }] : []),
        ...(trade.removedMinor !== null ? [{ label: "Modal yang dilepas", value: <Amount value={money(trade.removedMinor)} /> }] : []),
        ...(trade.note ? [{ label: "Catatan", value: trade.note }] : []),
        ...(trade.replacesId ? [{ label: "Koreksi", value: "Mengganti catatan sebelumnya" }] : []),
      ]}
      primary={posted ? { label: "Koreksi", disabled: refreshing, onClick: () => onCorrect(trade) } : undefined}
      quiet={posted ? [{ label: "Batalkan transaksi", disabled: refreshing, onClick: () => onVoid(trade) }] : []} />,
  }, trigger ?? focused());
}
