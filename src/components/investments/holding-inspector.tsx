"use client";

import { formatDateId } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import { decimal } from "@/lib/investments/math";
import { priceSourceDetailLabel } from "@/lib/investments/trade-form";
import type { Holding, InvestmentSnapshot } from "@/lib/investments/types";
import type { InspectorEntry } from "../shared/ui/inspector";
import { DetailPanel } from "../shared/ui/detail-panel";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount } from "../shared/ui/ui";
import { OpeningHistory } from "./opening-history";
import { Pnl, type FormState, type Workspace } from "./investment-shared";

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

    const leave = (form: FormState) => () => { close(); setForm(form); };

    emit(
      {
        id: `holding:${portfolio.id}:${instrument.id}`,
        title: "Rincian Portofolio",
        subtitle: `${instrument.displayName} · ${portfolio.displayName}`,
        body: (
          <DetailPanel
            caption="Nilai pasar"
            amount={holding.marketMinor === null ? "Belum ada harga" : money(holding.marketMinor)}
            facts={[
              { label: "Jenis", value: instrument.typeName },
              { label: "Portofolio", value: portfolio.displayName },
              { label: "Kepemilikan", value: `${formatQuantity(holding.quantity)} unit` },
              ...(hasPendingSell ? [{ label: "Tersedia dijual", value: `${formatQuantity(holding.availableQuantity)} unit (${formatQuantity(holding.pendingSellQuantity)} terkunci)` }] : []),
              ...(pnlAbs !== null ? [{ label: "Laba/rugi belum terealisasi", value: <span className={pnlBig! < 0n ? "pnl-negative" : pnlBig! > 0n ? "pnl-positive" : ""}>{pnlSign}{money(pnlAbs)}{holding.unrealizedPercent !== null ? ` (${pnlBig! > 0n ? "+" : ""}${holding.unrealizedPercent}%)` : ""}</span> }] : []),
            ]}
            primary={{ label: "Beli", disabled: !canTradeInstrument || refreshing, onClick: leave({ mode: "trade", kind: "buy", portfolioId: portfolio.id, instrumentId: instrument.id }) }}
            secondary={[
              { label: "Jual", disabled: !canSellInstrument || refreshing, onClick: leave({ mode: "trade", kind: "sell", portfolioId: portfolio.id, instrumentId: instrument.id }) },
              { label: holding.price ? "Ubah harga" : "Tambah harga", disabled: !instrument.isActive || refreshing, onClick: leave({ mode: "price", instrumentId: instrument.id }) },
            ]}
            quiet={[
              ...(holding.price?.sourceType === "manual" && instrument.isActive ? [{ label: "Koreksi NAB manual", disabled: refreshing, onClick: leave({ mode: "price-correct", instrumentId: instrument.id, price: holding.price }) }] : []),
              ...(snapshot.providerConfigured && instrument.isActive && Boolean(instrument.priceSymbol || instrument.symbol)
                ? [{ label: "Ambil harga otomatis", disabled: pending || refreshing, onClick: () => { close(); void refreshPrice(instrument.id); } }] : []),
              ...(holding.opening ? [{ label: "Koreksi posisi awal", disabled: !portfolio.isActive || !instrument.isActive || refreshing, onClick: leave({ mode: "opening-correct", portfolioId: portfolio.id, instrumentId: instrument.id, opening: holding.opening }) }] : []),
            ]}
            fold={{ label: "Modal, harga, dan posisi awal", content: <>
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
            </> }}
          />
        ),
      },
      trigger ?? (document.activeElement as HTMLElement | null)
    );
  }
