import { createHash } from "node:crypto";
import type { ParsedEmailTransaction, RawEmailPayload } from "../types";
import {
  fieldAfterLabel,
  htmlToCleanText,
  parseIdrAmountMinor,
  parseIndonesianDateTime,
  sanitizeText,
} from "./common";

function looksLikeShopee(from: string, subject: string, text: string): boolean {
  return (
    /shopee\.co\.id/i.test(from) ||
    (/rincian\s+pesanan/i.test(text) && /(?:rincian\s+pembayaran|total\s+pembayaran)/i.test(text)) ||
    /pesanan\s+#[A-Z0-9]+\s+telah\s+terkonfirmasi/i.test(`${subject}\n${text}`)
  );
}

function extractProductNames(lines: string[]): string[] {
  const names: string[] = [];
  for (const line of lines) {
    const m = /^\d+\.\s+(.+)$/.exec(line);
    if (!m) continue;
    const item = sanitizeText(m[1], 100);
    if (item && !/^variasi\b/i.test(item)) names.push(item);
  }
  return names;
}

export function parseShopeeEmail(payload: RawEmailPayload): ParsedEmailTransaction | null {
  const from = payload.from ?? "";
  const subject = payload.subject ?? "";
  const text = payload.bodyText?.trim() || (payload.bodyHtml ? htmlToCleanText(payload.bodyHtml) : "");
  if (!text || !looksLikeShopee(from, subject, text)) return null;

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const totalRaw =
    fieldAfterLabel(lines, /^total\s+dibayarkan\b/i) ??
    fieldAfterLabel(lines, /^total\s+pembayaran\b/i);
  if (!totalRaw) return null;

  // Shopee Indonesia emails use comma thousands separator: "Rp 32,438"
  const totalAmount = parseIdrAmountMinor(totalRaw, "en_comma");
  if (totalAmount === null || totalAmount <= 0n) return null;

  const serviceFeeRaw = fieldAfterLabel(lines, /^biaya\s+layanan\b/i);
  const serviceFee = serviceFeeRaw ? parseIdrAmountMinor(serviceFeeRaw, "en_comma") : null;

  const orderRaw =
    fieldAfterLabel(lines, /^no\.?\s*pesanan\b/i) ??
    (/#([A-Z0-9]{8,})/i.exec(`${subject}\n${text}`)?.[1] ?? null);
  const referenceCode = orderRaw ? sanitizeText(orderRaw.replace(/^#/, "").split(/\s+/)[0] ?? orderRaw, 120) : null;

  const paidDateRaw =
    fieldAfterLabel(lines, /^tanggal\s+pembayaran\b/i) ??
    fieldAfterLabel(lines, /^tanggal\s+pemesanan\b/i) ??
    "";
  const occurredAt = parseIndonesianDateTime(paidDateRaw, "", payload.receivedAt);

  const paymentMethod = fieldAfterLabel(lines, /^metode\s+pembayaran\b/i);
  const products = extractProductNames(lines);
  const merchantName = products.length === 0
    ? "Shopee"
    : products.length === 1
      ? sanitizeText(`Shopee · ${products[0]}`, 180)
      : sanitizeText(`Shopee · ${products[0]} (+${products.length - 1} produk)`, 180);

  const noteParts: string[] = [];
  if (referenceCode) noteParts.push(`Pesanan #${referenceCode}`);
  if (products.length > 0) noteParts.push(products.slice(0, 3).join(", "));
  if (paymentMethod) noteParts.push(`Metode: ${sanitizeText(paymentMethod, 60)}`);
  if (serviceFee !== null && serviceFee > 0n) noteParts.push(`Termasuk biaya layanan ${serviceFeeRaw}`);

  const externalKey = referenceCode
    ? `shopee:${referenceCode}`
    : `shopee:${createHash("sha256")
        .update(payload.messageId || `${occurredAt}|${totalAmount}|${merchantName}`)
        .digest("hex")
        .slice(0, 48)}`;

  return {
    externalKey,
    provider: "shopee",
    kind: "expense",
    occurredAt,
    amountMinor: totalAmount.toString(),
    feeMinor: "0",
    currency: "IDR",
    merchantName,
    referenceCode,
    accountHint: null,
    note: sanitizeText(noteParts.join(" · "), 350),
    isShopeeLike: true,
  };
}
