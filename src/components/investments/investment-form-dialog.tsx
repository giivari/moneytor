"use client";

import { useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import { investmentWorkflow } from "@/lib/investments/workflow";
import { replayPosition } from "@/lib/investments/math";
import { formatInvestmentPrice, formatQuantity } from "@/lib/investments/display";
import {
  defaultTradeInputMode,
  defaultTradeSettlement,
  deriveUnitsForGross,
  latestInstrumentPrice,
  type TradeInputMode,
  type TradeSettlementMode,
} from "@/lib/investments/trade-form";
import type { PendingOrderDraft, TradeDraft } from "@/lib/investments/types";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";
import { AppLink } from "../shared/layout/app-link";
import { OpeningHistory } from "./opening-history";
import { TradeFormFields } from "./trade-form-fields";
import { decimalInput, investmentRequest as request, localDate, type FormMode, type FormState, type Workspace } from "./investment-shared";

const GUIDE = { 1: "Di mana investasi Anda disimpan?", 2: "Apa yang Anda miliki?", 3: "Sudah dimiliki atau pembelian baru?" } as const;

export function InvestmentForm({ workspace, state, onClose, onSwitch }: { workspace: Workspace; state: FormState; onClose: () => void; /** Mengganti isi form tanpa menutup panduannya. */ onSwitch: (state: FormState) => void }) {
  const { snapshot, assets, providers, currencies } = workspace;
  const { refresh, notify } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const { pending: sending, begin, finish } = useMutationPending();
  /** Langkah ini sudah tersimpan; form berikutnya muncul begitu datanya dimuat ulang. */
  const [passed, setPassed] = useState(false);
  const pending = sending || passed, early = state.guide === 1 || state.guide === 2;
  const [error, setError] = useState("");
  const replay = useRef<{ payload: string; key: string } | null>(null);
  const initial = state.trade;
  const defaultPortfolio = state.instrumentId
    ? snapshot.portfolios.find((p) => p.isActive && p.currency === snapshot.instruments.find((i) => i.id === state.instrumentId)?.currency)
    : investmentWorkflow(snapshot, assets.map((asset) => asset.currency)).portfolio;
  const [kind, setKind] = useState<"buy" | "sell">(initial?.kind ?? state.kind ?? "buy");
  const [portfolioId, setPortfolioId] = useState(initial?.portfolioId ?? state.portfolioId ?? defaultPortfolio?.id ?? "");
  const portfolio = snapshot.portfolios.find((p) => p.id === portfolioId);
  const initialInstrumentId = initial?.instrumentId ?? state.instrumentId ?? snapshot.instruments.find((i) => i.isActive && i.currency === portfolio?.currency)?.id ?? "";
  const [instrumentId, setInstrumentId] = useState(initialInstrumentId);
  const instrument = snapshot.instruments.find((i) => i.id === instrumentId);
  const [currency, setCurrency] = useState(portfolio?.currency ?? (currencies.find((item) => item.code === "IDR") ?? currencies[0])?.code ?? "IDR");
  const currentCurrency = ["trade", "opening", "opening-correct"].includes(state.mode) ? portfolio?.currency ?? currency : ["price", "price-correct"].includes(state.mode) ? instrument?.currency ?? currency : currency;
  const exponent = currencies.find((c) => c.code === currentCurrency)?.exponent ?? 0;
  const latestPrice = latestInstrumentPrice(snapshot, instrumentId);
  const [settlement, setSettlement] = useState<TradeSettlementMode>(() => defaultTradeSettlement(kind, instrument, Boolean(initial)));
  const [inputMode, setInputMode] = useState<TradeInputMode>(() => defaultTradeInputMode(instrument, Boolean(initial)));
  const [grossInput, setGrossInput] = useState(initial ? minorToInput(initial.grossMinor, exponent) : "");
  const [quantityOverridden, setQuantityOverridden] = useState(Boolean(initial));
  const [displayName, setDisplayName] = useState(state.rename?.displayName ?? "");
  const [providerId, setProviderId] = useState("");
  const [typeId, setTypeId] = useState(snapshot.instrumentTypes.find((t) => t.isActive)?.id ?? "");
  const [symbol, setSymbol] = useState(state.rename?.symbol ?? "");
  const [market, setMarket] = useState(state.rename?.market ?? "");
  const [priceSymbol, setPriceSymbol] = useState(state.rename?.priceSymbol ?? "");
  const [quantity, setQuantity] = useState(state.opening?.quantity ?? initial?.quantity ?? "");
  const [unitPrice, setUnitPrice] = useState(() => state.price?.price ?? initial?.unitPrice ?? (state.mode === "trade" || state.mode === "price" ? latestInstrumentPrice(snapshot, initialInstrumentId)?.price ?? "" : ""));
  const [costBasis, setCostBasis] = useState(state.opening ? minorToInput(state.opening.costBasisMinor, exponent) : "");
  const [fee, setFee] = useState(initial ? minorToInput(initial.feeMinor, exponent) : "0");
  const [cashAssetId, setCashAssetId] = useState(initial?.cashAssetId ?? "");
  const [occurredAt, setOccurredAt] = useState(localDate(state.price?.asOf ?? initial?.occurredAt));
  const [note, setNote] = useState(initial?.note ?? "");
  const holding = snapshot.holdings.find((h) => h.portfolioId === portfolioId && h.instrumentId === instrumentId);
  const titles: Record<FormMode, string> = { portfolio: "Portofolio baru", instrument: "Instrumen baru", type: "Jenis instrumen baru", opening: "Investasi yang sudah dimiliki", "opening-correct": "Koreksi posisi awal", trade: initial ? "Koreksi transaksi investasi" : "Catat beli / jual", price: "Harga pasar manual", "price-correct": "Koreksi harga manual", rename: state.rename?.kind === "instrument" ? "Ubah instrumen" : "Ubah nama" };
  const isPendingBuy = state.mode === "trade" && !initial && kind === "buy" && settlement === "pending";
  const isPendingSell = state.mode === "trade" && !initial && kind === "sell" && settlement === "pending";
  const isPendingOrder = isPendingBuy || isPendingSell;
  function handleKindChange(nextKind: "buy" | "sell") {
    setKind(nextKind);
    if (!initial) setSettlement(defaultTradeSettlement(nextKind, instrument, false));
  }
  function handlePortfolioChange(nextPortfolioId: string) {
    setPortfolioId(nextPortfolioId);
    setInstrumentId("");
    setCashAssetId("");
    setUnitPrice("");
    setQuantityOverridden(false);
  }
  function handleInstrumentChange(nextInstrumentId: string) {
    setInstrumentId(nextInstrumentId);
    if (state.mode === "trade" && !initial) {
      const nextInstrument = snapshot.instruments.find((i) => i.id === nextInstrumentId);
      setInputMode(defaultTradeInputMode(nextInstrument, false));
      setSettlement(defaultTradeSettlement(kind, nextInstrument, false));
      setUnitPrice(latestInstrumentPrice(snapshot, nextInstrumentId)?.price ?? "");
      setQuantityOverridden(false);
    } else if (state.mode === "price") {
      setUnitPrice(latestInstrumentPrice(snapshot, nextInstrumentId)?.price ?? "");
    }
  }
  let openingPreview: ReturnType<typeof replayPosition> | null = null;
  let openingPreviewError = "";
  if (state.mode === "opening-correct" && state.opening) try {
    const candidate = { quantity: decimalInput(quantity), costBasisMinor: inputToMinor(costBasis, exponent), occurredAt: state.opening.occurredAt };
    const events = snapshot.trades.filter((trade) => trade.status === "posted" && trade.portfolioId === state.opening!.portfolioId && trade.instrumentId === state.opening!.instrumentId)
      .map((trade) => ({ id: trade.id, kind: trade.kind, quantity: trade.quantity, grossMinor: trade.grossMinor, feeMinor: trade.feeMinor, occurredAt: trade.occurredAt, order: trade.order }));
    openingPreview = replayPosition(candidate, events, exponent);
  } catch (cause) { openingPreviewError = cause instanceof Error ? cause.message : "Pratinjau belum tersedia."; }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (passed || !begin()) return; setError("");
    try {
      let operation: string = state.mode;
      let body: Record<string, unknown>;
      const instant = () => {
        const trimmed = occurredAt.trim();
        const parsed = trimmed ? new Date(trimmed) : null;
        if (!parsed || !Number.isFinite(parsed.getTime())) throw new Error("Isi tanggal yang valid.");
        return parsed.toISOString();
      };
      if (state.mode === "portfolio") { operation = "portfolio-create"; body = { displayName, currency, providerId: providerId || undefined, note }; }
      else if (state.mode === "instrument") { operation = "instrument-create"; body = { displayName, currency, typeId, symbol, market, priceSymbol }; }
      else if (state.mode === "type") { operation = "type-create"; body = { displayName }; }
      else if (state.mode === "rename") { body = state.rename?.kind === "instrument" ? { ...state.rename, displayName, symbol, market, priceSymbol } : { ...state.rename, displayName }; }
      else if (state.mode === "opening") { body = { draft: { portfolioId, instrumentId, quantity: decimalInput(quantity), costBasisMinor: inputToMinor(costBasis, exponent), occurredAt: instant(), initialPrice: unitPrice ? decimalInput(unitPrice) : undefined } }; }
      else if (state.mode === "opening-correct") { body = { draft: { openingId: state.opening!.id,
        expectedQuantity: state.opening!.quantity, expectedCostBasisMinor: state.opening!.costBasisMinor,
        quantity: decimalInput(quantity), costBasisMinor: inputToMinor(costBasis, exponent), note } }; }
      else if (state.mode === "price-correct") { body = { id: state.price!.id, price: decimalInput(unitPrice) }; }
      else if (state.mode === "price") { body = { draft: { instrumentId, price: decimalInput(unitPrice), asOf: instant() } }; }
      else if (isPendingBuy) {
        operation = "pending-order-create";
        const draft: PendingOrderDraft = { kind: "buy", portfolioId, instrumentId, cashAssetId, grossMinor: inputToMinor(grossInput, exponent), feeMinor: inputToMinor(fee || "0", exponent), orderedAt: instant(), note: note || undefined };
        body = { draft };
      }
      else if (isPendingSell) {
        operation = "pending-order-create";
        const draft: PendingOrderDraft = { kind: "sell", portfolioId, instrumentId, cashAssetId, quantity: decimalInput(quantity), feeMinor: inputToMinor(fee || "0", exponent), orderedAt: instant(), note: note || undefined };
        body = { draft };
      }
      else {
        operation = initial ? "replace" : "trade";
        const grossMinor = inputMode === "gross" ? inputToMinor(grossInput, exponent) : undefined;
        const resolvedUnitPrice = decimalInput(unitPrice);
        const resolvedQuantity = inputMode === "gross" && !quantityOverridden
          ? (deriveUnitsForGross(grossMinor!, resolvedUnitPrice, exponent) ?? decimalInput(quantity))
          : decimalInput(quantity);
        const draft: TradeDraft = { kind, portfolioId, instrumentId, cashAssetId, quantity: resolvedQuantity, unitPrice: resolvedUnitPrice, ...(grossMinor ? { grossMinor } : {}), feeMinor: inputToMinor(fee || "0", exponent), occurredAt: instant(), note };
        body = { id: initial?.id, draft };
      }
      const payload = JSON.stringify({ operation, body });
      if (replay.current?.payload !== payload) replay.current = { payload, key: crypto.randomUUID() };
      await request(operation, { ...body, idempotencyKey: replay.current.key });
      if (early) { setPassed(true); refresh(); return; }
      refresh(); notify(["price", "price-correct"].includes(state.mode) ? "Harga pasar disimpan." : isPendingBuy ? "Order beli tercatat, saldo kas terpotong." : isPendingSell ? "Order jual tercatat, unitnya dikunci." : state.mode === "trade" ? "Transaksi investasi disimpan." : "Data investasi disimpan."); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan."); }
    finally { finish(); }
  }
  const moneyField = (title: string, value: string, change: (value: string) => void, required = true) => <label className="field"><span>{title}</span><input inputMode="decimal" required={required} value={value} onChange={(e) => change(e.target.value)} placeholder="0" /></label>;
  const providerHint = snapshot.providerConfigured
    ? "Gunakan format penyedia (mis. coingecko:bitcoin, twelvedata:BBCA, atau simbol penyedia aktif) untuk memuat harga otomatis."
    : "Referensi simbol untuk penyedia harga otomatis bila dikonfigurasi di server.";
  return <dialog ref={dialog} className="finance-dialog investment-dialog" aria-labelledby="investment-form-title" onCancel={(e) => { if (pending) e.preventDefault(); }}>
    <div className="dialog-heading"><div><h2 id="investment-form-title">{state.guide ? GUIDE[state.guide] : titles[state.mode]}</h2>{state.guide && <p className="finance-hint">Langkah {state.guide} dari 3</p>}</div><button type="button" className="icon-button" disabled={pending} aria-label="Tutup" onClick={() => dialog.current?.close()}><X size={20} /></button></div>
    <form onSubmit={save} aria-busy={pending}><fieldset className="finance-fieldset" disabled={pending}>
      {state.guide === 3 && <div className="segmented" role="group" aria-label="Kepemilikan">
        {(["opening", "trade"] as const).map((mode) => <button key={mode} type="button" aria-pressed={state.mode === mode} onClick={() => state.mode !== mode && onSwitch({ ...state, mode })}>{mode === "opening" ? "Sudah dimiliki" : "Pembelian baru"}</button>)}
      </div>}
      {state.guide === 3 && state.mode === "trade" && !assets.some((asset) => asset.currency === currentCurrency) && <p className="finance-hint">Pembelian baru memerlukan akun kas {currentCurrency}. <AppLink href="/assets" className="text-link">Tambah akun</AppLink></p>}
      {["portfolio", "instrument", "type", "rename"].includes(state.mode) && <label className="field"><span>{state.guide === 1 ? "Nama tempat investasi" : state.guide === 2 ? "Nama instrumen" : "Nama"}</span><input autoFocus required maxLength={120} placeholder={state.guide === 1 ? "Misalnya Bibit atau Ajaib" : state.guide === 2 ? "Misalnya Emas Antam" : undefined} value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>}
      {state.mode === "instrument" && <p className="finance-hint">Instrumen adalah aset yang unit dan harganya Anda pantau, misalnya saham atau reksa dana.</p>}
      {["portfolio", "instrument"].includes(state.mode) && <label className="field"><span>Mata uang</span><select value={currency} disabled={state.guide === 2} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c.code}>{c.code}</option>)}</select></label>}
      {state.mode === "portfolio" && <><label className="field"><span>Penyedia (opsional)</span><select value={providerId} onChange={(e) => setProviderId(e.target.value)}><option value="">Tanpa penyedia</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></label><p className="finance-hint">Portofolio adalah tempat mengelompokkan investasi, misalnya akun broker. Saldo kasnya dicatat terpisah di Aset.</p></>}
      {state.mode === "instrument" && <><label className="field"><span>Jenis instrumen</span><select value={typeId} onChange={(e) => setTypeId(e.target.value)}>{snapshot.instrumentTypes.filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.displayName}</option>)}</select></label><details className="investment-optional"><summary>Detail tambahan <span>opsional</span></summary><div className="field-grid"><label className="field"><span>Simbol / kode (opsional)</span><input maxLength={80} value={symbol} onChange={(e) => setSymbol(e.target.value)} /></label><label className="field"><span>Pasar (opsional)</span><input maxLength={80} value={market} onChange={(e) => setMarket(e.target.value)} /></label></div><label className="field"><span>Referensi penyedia harga (opsional)</span><input maxLength={120} value={priceSymbol} onChange={(e) => setPriceSymbol(e.target.value)} placeholder="mis. reksadana:RD1669, yahoo:BBCA.JK, coingecko:bitcoin, gold:gram" /></label><p className="finance-hint">{providerHint}</p></details></>}
      {state.mode === "rename" && state.rename?.kind === "instrument" && <><div className="field-grid"><label className="field"><span>Simbol / kode (opsional)</span><input maxLength={80} value={symbol} onChange={(e) => setSymbol(e.target.value)} /></label><label className="field"><span>Pasar (opsional)</span><input maxLength={80} value={market} onChange={(e) => setMarket(e.target.value)} /></label></div><label className="field"><span>Referensi penyedia harga (opsional)</span><input maxLength={120} value={priceSymbol} onChange={(e) => setPriceSymbol(e.target.value)} placeholder="mis. reksadana:RD1669, yahoo:BBCA.JK, coingecko:bitcoin, gold:gram" /></label><p className="finance-hint">{providerHint}</p></>}
      {state.mode === "trade" && (
        <TradeFormFields
          snapshot={snapshot}
          assets={assets}
          isCorrection={Boolean(initial)}
          kind={kind}
          settlement={settlement}
          inputMode={inputMode}
          portfolioId={portfolioId}
          instrumentId={instrumentId}
          cashAssetId={cashAssetId}
          currency={currentCurrency}
          exponent={exponent}
          grossInput={grossInput}
          quantity={quantity}
          quantityOverridden={quantityOverridden}
          unitPrice={unitPrice}
          fee={fee}
          occurredAt={occurredAt}
          note={note}
          holding={holding}
          latestPrice={latestPrice}
          onKindChange={handleKindChange}
          onSettlementChange={setSettlement}
          onInputModeChange={(nextMode) => { setInputMode(nextMode); setQuantityOverridden(nextMode === "unit"); }}
          onPortfolioChange={handlePortfolioChange}
          onInstrumentChange={handleInstrumentChange}
          onCashAssetChange={setCashAssetId}
          onGrossChange={setGrossInput}
          onQuantityChange={(v) => { setQuantity(v); if (inputMode === "gross") setQuantityOverridden(true); }}
          onResetQuantityOverride={() => setQuantityOverridden(false)}
          onUnitPriceChange={setUnitPrice}
          onFeeChange={setFee}
          onOccurredAtChange={setOccurredAt}
          onNoteChange={setNote}
        />
      )}
      {state.mode === "opening" && <label className="field"><span>Portofolio</span><select required value={portfolioId} onChange={(e) => handlePortfolioChange(e.target.value)}><option value="">Pilih portofolio</option>{snapshot.portfolios.filter((p) => p.isActive).map((p) => <option key={p.id} value={p.id}>{p.displayName} · {p.currency}</option>)}</select></label>}
      {["opening", "price"].includes(state.mode) && <label className="field"><span>Instrumen</span><select required value={instrumentId} onChange={(e) => handleInstrumentChange(e.target.value)}><option value="">Pilih instrumen</option>{snapshot.instruments.filter((i) => i.isActive && (state.mode === "price" || i.currency === portfolio?.currency)).map((i) => <option key={i.id} value={i.id}>{i.displayName} · {i.currency}</option>)}</select></label>}
      {state.mode === "opening" && moneyField("Jumlah unit", quantity, setQuantity)}
      {state.mode === "opening" && <>{moneyField(`Total biaya pembelian dulu (${currentCurrency})`, costBasis, setCostBasis)}{moneyField(`Harga pasar awal (${currentCurrency}, opsional)`, unitPrice, setUnitPrice, false)}<p className="finance-hint">Posisi awal dipakai untuk investasi yang sudah Anda miliki, bukan pembelian baru. Tidak ada kas yang dipindahkan. Jangan catat nilai investasi ini lagi sebagai saldo kas.</p></>}
      {state.mode === "opening-correct" && <><dl className="investment-preview"><div><dt>Posisi awal asli</dt><dd>{formatQuantity(state.opening!.originalQuantity)} unit · {formatMinor(state.opening!.originalCostBasisMinor, currentCurrency, exponent)}</dd></div><div><dt>Posisi awal saat ini</dt><dd>{formatQuantity(state.opening!.quantity)} unit · {formatMinor(state.opening!.costBasisMinor, currentCurrency, exponent)}</dd></div></dl>{moneyField("Jumlah unit yang benar", quantity, setQuantity)}{moneyField(`Biaya perolehan awal yang benar (${currentCurrency})`, costBasis, setCostBasis)}{openingPreview ? <dl className="investment-preview"><div><dt>Perkiraan unit sesudah koreksi</dt><dd>{formatQuantity(openingPreview.quantity)}</dd></div><div><dt>Perkiraan biaya perolehan tersisa</dt><dd>{formatMinor(openingPreview.costBasisMinor, currentCurrency, exponent)}</dd></div></dl> : openingPreviewError && <p className="finance-error" role="status">{openingPreviewError}</p>}<p className="finance-hint">Seluruh transaksi berikutnya akan diperiksa ulang. Kas dan harga pasar tidak berubah; posisi serta laba/rugi dapat berubah.</p><label className="field"><span>Alasan koreksi (opsional)</span><textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label></>}
      {state.mode === "opening-correct" && <OpeningHistory opening={state.opening!} currency={currentCurrency} exponent={exponent} />}
      {["price", "price-correct"].includes(state.mode) && moneyField(`Harga pasar per unit (${currentCurrency})`, unitPrice, setUnitPrice)}
      {state.mode === "price-correct" && <p className="finance-hint">Harga {formatInvestmentPrice(state.price!.price, currentCurrency, exponent)} pada {new Date(state.price!.asOf).toLocaleString("id-ID")} akan digantikan oleh catatan baru pada waktu yang sama. Versi lama tetap tersimpan. Transaksi dan biaya perolehan tidak berubah.</p>}
      {["opening", "price"].includes(state.mode) && <label className="field"><span>{state.mode === "price" ? "Harga per tanggal" : "Waktu pencatatan"}</span><input required type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} /></label>}
      {state.mode === "portfolio" && <label className="field"><span>Catatan (opsional)</span><textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
      {initial && <p className="finance-hint">Koreksi mempertahankan catatan lama dan memeriksa ulang semua transaksi berikutnya. Laba/rugi penjualan berikutnya dapat berubah.</p>}
      {error && <p className="finance-error" role="alert">{error}</p>}
      <div className="finance-actions"><button type="button" className="finance-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button><button className="button-primary" type="submit" disabled={pending || (state.mode === "opening-correct" && (!openingPreview || (quantity === state.opening?.quantity && inputToMinor(costBasis, exponent) === state.opening?.costBasisMinor)))} aria-busy={pending}><BusyLabel busy={pending} busyText={isPendingOrder ? "Menyimpan order..." : state.mode === "trade" ? "Mencatat transaksi..." : ["price", "price-correct"].includes(state.mode) ? "Menyimpan harga..." : "Menyimpan..."}>{isPendingSell ? "Simpan order jual pending" : isPendingBuy ? "Simpan order beli pending" : state.mode === "trade" ? "Catat transaksi" : early ? "Lanjut" : "Simpan"}</BusyLabel></button></div>
    </fieldset></form>
  </dialog>;
}
