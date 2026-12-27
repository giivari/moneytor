"use client";

import { formatMinor } from "@/lib/finance/format";
import { requestJson } from "@/lib/finance/client";
import { decimal, decimalString } from "@/lib/investments/math";
import type { FinanceAsset } from "@/lib/finance/types";
import type { InvestmentSnapshot, InvestmentTrade, OpeningCorrection, PricePoint, RecordedOpening } from "@/lib/investments/types";

export type Workspace = { snapshot: InvestmentSnapshot; assets: FinanceAsset[]; providers: { id: string; displayName: string }[]; currencies: { code: string; exponent: number }[] };
export type FormMode = "portfolio" | "instrument" | "type" | "opening" | "opening-correct" | "trade" | "price" | "price-correct" | "rename";
export type FormState = { mode: FormMode; /** Langkah panduan "Mulai investasi". */ guide?: 1 | 2 | 3; price?: PricePoint; opening?: RecordedOpening; kind?: "buy" | "sell"; portfolioId?: string; instrumentId?: string; trade?: InvestmentTrade; rename?: { kind: "portfolio" | "instrument"; id: string; displayName: string; symbol?: string; market?: string; priceSymbol?: string } };
export type Confirmation = { operation: "void" | "archive" | "delete" | "pending-order-cancel"; id: string; kind?: "portfolio" | "instrument"; title: string; description: string; successMessage?: string };
export type OpeningHistoryState = { status: "idle" } | { status: "pending"; showLoader: boolean } | { status: "loaded"; rows: OpeningCorrection[] } | { status: "error"; message: string };
export const localDate = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function decimalInput(raw: string) { return decimalString(decimal(raw.trim().replace(",", "."))); }
export function Pnl({ value, currency, exponent }: { value: string | null; currency: string; exponent: number }) {
  return <strong className={value === null ? "" : BigInt(value) < 0n ? "pnl-negative" : BigInt(value) > 0n ? "pnl-positive" : ""}>{value === null ? "Belum ada harga" : formatMinor(value, currency, exponent)}</strong>;
}

export async function investmentRequest(operation: string, body: object) {
  return requestJson<Record<string, unknown>>(`/api/investments/${operation}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
}

export function tickerBadgeText(symbol?: string | null, displayName?: string): string {
  const cleanSym = (symbol ?? "").trim().toUpperCase();
  if (cleanSym) return cleanSym.slice(0, 5);
  const words = (displayName ?? "INV").trim().split(/\s+/);
  if (words.length >= 2) {
    return words
      .map((w) => w[0] ?? "")
      .join("")
      .toUpperCase()
      .slice(0, 4);
  }
  return (displayName ?? "INV").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4) || "INV";
}
