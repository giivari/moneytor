import { createHash } from "node:crypto";
import type { ParsedEmailTransaction, RawEmailPayload, SyncDraftKind } from "../types";
import {
  extractMaskedDigits,
  fieldAfterLabel,
  htmlToCleanText,
  parseIdrAmountMinor,
  parseIndonesianDateTime,
  sanitizeText,
} from "./common";

function looksLikeMandiri(from: string, subject: string, text: string): boolean {
  return (
    /bankmandiri\.co\.id/i.test(from) ||
    /livin['’]?\s*(?:by\s+)?mandiri/i.test(`${subject}\n${text}`) ||
    /aplikasi\s+livin/i.test(text)
  );
}

function detectKind(subject: string, text: string): SyncDraftKind {
  const hay = `${subject}\n${text.slice(0, 600)}`;
  if (/(?:dana|transfer|uang)\s+masuk|kredit\s+rekening|penerimaan\s+dana/i.test(hay)) {
    return "income";
  }
  if (/(?:transfer\s+berhasil|top[- ]?up\s+berhasil)/i.test(hay) && !/qris|dengan\s+qr|merchant|virtual\s+account/i.test(hay)) {
    return "transfer";
  }
  return "expense";
}

function extractRecipient(lines: string[], kind: SyncDraftKind): string {
  const labelRe = kind === "income" ? /^(?:pengirim|dari|sumber\s+dana)$/i : /^(?:penerima|tujuan(?:\s+transfer)?|merchant|penyedia\s+jasa)$/i;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = /^(?:penerima|tujuan(?:\s+transfer)?|merchant|penyedia\s+jasa|pengirim)\b/i.exec(line);
    if (!m && !labelRe.test(line)) continue;
    const inline = line.replace(/^(?:penerima|tujuan(?:\s+transfer)?|merchant|penyedia\s+jasa|pengirim)\s*[:\t-]*/i, "").trim();
    if (inline && !/^Rp\b/i.test(inline)) return sanitizeText(inline, 160);
    if (i + 1 < lines.length && lines[i + 1] && !/^(?:tanggal|jam|nominal|no\.?\s*referensi|sumber\s+dana)/i.test(lines[i + 1])) {
      return sanitizeText(lines[i + 1], 160);
    }
  }
  return kind === "income" ? "Dana Masuk Mandiri" : "Transaksi Livin' Mandiri";
}

function extractAccountHint(lines: string[]): string | null {
  const idx = lines.findIndex((line) => /^sumber\s+dana\b/i.test(line) || /^rekening\s+tujuan\b/i.test(line));
  if (idx >= 0) {
    const slice = lines.slice(idx, idx + 4).join(" ");
    const digits = extractMaskedDigits(slice);
    if (digits) return digits;
  }
  for (const line of lines) {
    if (/[*•]{3,}\d{3,4}/.test(line)) {
      const digits = extractMaskedDigits(line);
      if (digits) return digits;
    }
  }
  return null;
}

export function parseMandiriLivinEmail(payload: RawEmailPayload): ParsedEmailTransaction | null {
  const from = payload.from ?? "";
  const subject = payload.subject ?? "";
  const text = payload.bodyText?.trim() || (payload.bodyHtml ? htmlToCleanText(payload.bodyHtml) : "");
  if (!text || !looksLikeMandiri(from, subject, text)) return null;

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const kind = detectKind(subject, text);

  const nominalRaw =
    fieldAfterLabel(lines, /^nominal\s+transaksi\b/i) ??
    fieldAfterLabel(lines, /^nominal\b/i) ??
    fieldAfterLabel(lines, /^total\s+(?:transaksi|pembayaran|bayar)\b/i);
  if (!nominalRaw) return null;

  const amount = parseIdrAmountMinor(nominalRaw, "id_dot");
  if (amount === null || amount <= 0n) return null;

  const feeRaw = fieldAfterLabel(lines, /^biaya\s+(?:admin|transaksi|layanan)\b/i);
  const parsedFee = feeRaw ? parseIdrAmountMinor(feeRaw, "id_dot") : null;
  const feeMinor = parsedFee !== null && parsedFee > 0n ? parsedFee : 0n;

  const dateRaw = fieldAfterLabel(lines, /^tanggal(?:\s+transaksi)?\b/i) ?? "";
  const timeRaw = fieldAfterLabel(lines, /^(?:jam|waktu)\b/i) ?? "";
  const occurredAt = parseIndonesianDateTime(dateRaw, timeRaw, payload.receivedAt);

  const refRaw = fieldAfterLabel(lines, /^no\.?\s*referensi\b/i) ?? fieldAfterLabel(lines, /^reference\s*id\b/i);
  const referenceCode = refRaw ? sanitizeText(refRaw.split(/\s+/)[0] ?? refRaw, 120) : null;
  const qrisRef = fieldAfterLabel(lines, /^no\.?\s*ref\.?\s*qris\b/i);

  const merchantName = extractRecipient(lines, kind);
  const accountHint = extractAccountHint(lines);

  const methodHint = /dengan\s+qr|qris/i.test(text)
    ? "QRIS"
    : /kartu\s+debit/i.test(text)
      ? "Kartu Debit"
      : /virtual\s+account/i.test(text)
        ? "Virtual Account"
        : kind === "transfer"
          ? "Transfer"
          : kind === "income"
            ? "Dana Masuk"
            : "Pembayaran";

  const noteParts = [`Livin' Mandiri · ${methodHint}`];
  if (qrisRef) noteParts.push(`QRIS ${sanitizeText(qrisRef, 40)}`);
  if (referenceCode) noteParts.push(`Ref ${referenceCode}`);

  const externalKey = referenceCode
    ? `mandiri_livin:${referenceCode}`
    : `mandiri_livin:${createHash("sha256")
        .update(payload.messageId || `${occurredAt}|${amount}|${merchantName}`)
        .digest("hex")
        .slice(0, 48)}`;

  return {
    externalKey,
    provider: "mandiri_livin",
    kind,
    occurredAt,
    amountMinor: amount.toString(),
    feeMinor: feeMinor.toString(),
    currency: "IDR",
    merchantName,
    referenceCode,
    accountHint,
    note: sanitizeText(noteParts.join(" · "), 300),
    isShopeeLike: /shopee|airpay/i.test(merchantName),
  };
}
