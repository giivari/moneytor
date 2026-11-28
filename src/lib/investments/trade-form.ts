import { decimal, decimalString, InvestmentError, storedMoney, tradeCash, unitPriceFromGross, unitsFromGross } from "./math";
import type { Instrument, InvestmentSnapshot, PricePoint } from "./types";

export const BUILTIN_FUND_TYPE_ID = "70000000-0000-4000-8000-000000000003";

export type TradeInputMode = "gross" | "unit";
export type TradeSettlementMode = "settled" | "pending";

export function normalizeDecimalInput(raw: string): string {
  return decimalString(decimal(raw.trim().replace(",", ".")));
}

export function isMutualFundInstrument(
  instrument?: Pick<Instrument, "typeId" | "typeName" | "priceSymbol"> | null,
): boolean {
  if (!instrument) return false;
  if (instrument.typeId === BUILTIN_FUND_TYPE_ID) return true;
  if (instrument.priceSymbol?.trim().toLowerCase().startsWith("reksadana:")) return true;
  return /\breksa\s*dana\b/i.test(instrument.typeName);
}

export function defaultTradeInputMode(
  instrument?: Pick<Instrument, "typeId" | "typeName" | "priceSymbol"> | null,
  isCorrection = false,
): TradeInputMode {
  if (isCorrection) return "unit";
  return isMutualFundInstrument(instrument) ? "gross" : "unit";
}

export function defaultTradeSettlement(
  _kind: "buy" | "sell",
  instrument?: Pick<Instrument, "typeId" | "typeName" | "priceSymbol"> | null,
  isCorrection = false,
): TradeSettlementMode {
  if (isCorrection) return "settled";
  return isMutualFundInstrument(instrument) ? "pending" : "settled";
}

export function latestInstrumentPrice(
  snapshot: Pick<InvestmentSnapshot, "prices" | "holdings">,
  instrumentId: string,
): PricePoint | null {
  if (!instrumentId) return null;
  const fromPrices = snapshot.prices.find((p) => p.instrumentId === instrumentId);
  if (fromPrices) return fromPrices;
  const fromHolding = snapshot.holdings.find((h) => h.instrumentId === instrumentId && h.price !== null)?.price;
  return fromHolding ?? null;
}

export function priceSourceShortLabel(price: Pick<PricePoint, "sourceType">): "manual" | "otomatis" {
  return price.sourceType === "manual" ? "manual" : "otomatis";
}

export function priceSourceDetailLabel(price: Pick<PricePoint, "sourceType" | "sourceId">): string {
  if (price.sourceType === "manual") return "Manual";
  return price.sourceId ? `Otomatis (${price.sourceId})` : "Otomatis";
}

export function jakartaTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")!.value;
  const month = parts.find((p) => p.type === "month")!.value;
  const day = parts.find((p) => p.type === "day")!.value;
  return `${year}-${month}-${day}`;
}

/**
 * Converts a YYYY-MM-DD NAB date (Asia/Jakarta) to a UTC ISO timestamp guaranteed <= now,
 * while staying >= YYYY-MM-DDT00:00:00.000Z (daily reksadana provider quotes) on the same date.
 */
export function nabDateToIso(dateStr: string, now: Date = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new InvestmentError("Tanggal NAB tidak valid.");
  }
  const today = jakartaTodayDateString(now);
  if (dateStr > today) {
    throw new InvestmentError("Tanggal NAB tidak boleh di masa depan.");
  }
  const noonWib = new Date(`${dateStr}T12:00:00+07:00`);
  if (Number.isNaN(noonWib.getTime())) {
    throw new InvestmentError("Tanggal NAB tidak valid.");
  }
  return (noonWib.getTime() > now.getTime() ? now : noonWib).toISOString();
}

export function deriveUnitsForGross(
  grossMinor: string,
  unitPriceRaw: string,
  exponent: number,
): string | null {
  try {
    return unitsFromGross(grossMinor, normalizeDecimalInput(unitPriceRaw), exponent);
  } catch {
    return null;
  }
}

export type SettleCalculation = {
  quantity: string;
  unitPrice: string;
  derivedField: "quantity" | "unitPrice" | null;
  payload: { quantity?: string; unitPrice?: string };
};

export function resolveSettleCalculation(input: {
  grossMinor: string;
  feeMinor: string;
  exponent: number;
  quantityRaw: string;
  unitPriceRaw: string;
}): SettleCalculation {
  const hasQty = input.quantityRaw.trim() !== "";
  const hasPrice = input.unitPriceRaw.trim() !== "";
  if (!hasQty && !hasPrice) {
    throw new InvestmentError("Masukkan jumlah unit atau NAB/harga eksekusi per unit.");
  }
  if (hasQty && hasPrice) {
    const quantity = normalizeDecimalInput(input.quantityRaw);
    const unitPrice = normalizeDecimalInput(input.unitPriceRaw);
    tradeCash("buy", quantity, unitPrice, input.feeMinor, input.exponent, input.grossMinor);
    return { quantity, unitPrice, derivedField: null, payload: { quantity, unitPrice } };
  }
  if (hasQty) {
    const quantity = normalizeDecimalInput(input.quantityRaw);
    const unitPrice = unitPriceFromGross(input.grossMinor, quantity, input.exponent);
    return { quantity, unitPrice, derivedField: "unitPrice", payload: { quantity } };
  }
  const unitPrice = normalizeDecimalInput(input.unitPriceRaw);
  const quantity = unitsFromGross(input.grossMinor, unitPrice, input.exponent);
  return { quantity, unitPrice, derivedField: "quantity", payload: { unitPrice } };
}

export function pendingCashPreview(grossMinor: string, feeMinor: string): { gross: bigint; fee: bigint; cash: bigint } {
  const gross = storedMoney(grossMinor, false);
  const fee = storedMoney(feeMinor);
  const cash = gross + fee;
  if (cash > 2n ** 63n - 1n) throw new InvestmentError("Jumlah uang di luar batas.");
  return { gross, fee, cash };
}

export type SellSettleCalculation = {
  grossMinor: string;
  unitPrice: string;
  feeMinor: string;
  netCashMinor: string;
  derivedField: "grossMinor" | "unitPrice" | null;
  payload: { grossMinor?: string; unitPrice?: string; feeMinor: string };
};

export function resolveSellSettleCalculation(input: {
  quantity: string;
  feeMinor: string;
  exponent: number;
  grossMinor?: string;
  unitPriceRaw: string;
}): SellSettleCalculation {
  const hasGross = input.grossMinor !== undefined && input.grossMinor !== "";
  const hasPrice = input.unitPriceRaw.trim() !== "";
  if (!hasGross && !hasPrice) {
    throw new InvestmentError("Masukkan nominal cair final atau NAB final per unit.");
  }
  const qty = normalizeDecimalInput(input.quantity);
  const feeStr = storedMoney(input.feeMinor).toString();
  if (hasGross && hasPrice) {
    const unitPrice = normalizeDecimalInput(input.unitPriceRaw);
    const { gross, fee, cash } = tradeCash("sell", qty, unitPrice, feeStr, input.exponent, input.grossMinor);
    return {
      grossMinor: gross.toString(),
      unitPrice,
      feeMinor: fee.toString(),
      netCashMinor: cash.toString(),
      derivedField: null,
      payload: { grossMinor: gross.toString(), unitPrice, feeMinor: fee.toString() },
    };
  }
  if (hasGross) {
    const unitPrice = unitPriceFromGross(input.grossMinor!, qty, input.exponent);
    const { gross, fee, cash } = tradeCash("sell", qty, unitPrice, feeStr, input.exponent, input.grossMinor);
    return {
      grossMinor: gross.toString(),
      unitPrice,
      feeMinor: fee.toString(),
      netCashMinor: cash.toString(),
      derivedField: "unitPrice",
      payload: { grossMinor: gross.toString(), feeMinor: fee.toString() },
    };
  }
  const unitPrice = normalizeDecimalInput(input.unitPriceRaw);
  const { gross, fee, cash } = tradeCash("sell", qty, unitPrice, feeStr, input.exponent);
  return {
    grossMinor: gross.toString(),
    unitPrice,
    feeMinor: fee.toString(),
    netCashMinor: cash.toString(),
    derivedField: "grossMinor",
    payload: { unitPrice, feeMinor: fee.toString() },
  };
}
