import { createHash } from "node:crypto";
import { domainMatches, extractEmailSenderDomain } from "../domain-config.ts";
import type { ParsedEmailTransaction, RawEmailPayload, SyncDraftKind } from "../types.ts";
import {
  extractMaskedDigits,
  fieldAfterLabel,
  htmlToCleanText,
  parseIdrAmountMinor,
  parseIndonesianDateTime,
  sanitizeText,
} from "./common.ts";

const TRANSACTION_SIGNAL_RE =
  /\b(?:pembayaran|transfer|transaksi|berhasil|sukses|debit|kredit|masuk|keluar|top\s*up|isi\s*saldo|qris|bayar|terima|pembelian)\b/i;

const INCOME_SIGNAL_RE =
  /\b(?:dana\s*masuk|transfer\s*masuk|uang\s*masuk|terima\s*(?:dana|transfer)|kredit\s*masuk|setoran|gaji|pemasukan)\b/i;

const TRANSFER_SIGNAL_RE = /\b(?:transfer\s*(?:antar|berhasil|ke)|top\s*up|isi\s*saldo|bi-fast|rtgs|sknbi)\b/i;

const OTP_ONLY_RE = /\b(?:kode\s*otp|otp|one[\s-]time\s*password|verification\s*code)\b/i;

function parseFlexibleIdr(raw: string): bigint | null {
  const cleaned = raw.trim();
  const isCommaThousands = /,\d{3}(?:\b|$)/.test(cleaned) && !/\.\d{3}/.test(cleaned);
  return parseIdrAmountMinor(cleaned, isCommaThousands ? "en_comma" : "id_dot");
}

function extractFirstIdrFromText(text: string): bigint | null {
  const match = /(?:Rp|IDR)\s*[\d.,]+/i.exec(text);
  if (!match) return null;
  return parseFlexibleIdr(match[0]);
}

/**
 * Fallback parser untuk email transaksi bank / e-wallet Indonesia yang ditambahkan secara fleksibel
 * oleh pengguna lewat domain pengirim kustom atau tempel manual.
 */
export function parseGenericReceiptEmail(
  payload: RawEmailPayload,
  allowedDomains?: readonly string[],
): ParsedEmailTransaction | null {
  const senderDomain = extractEmailSenderDomain(payload.from);
  if (allowedDomains && allowedDomains.length > 0) {
    if (!senderDomain || !allowedDomains.some((d) => domainMatches(senderDomain, d))) {
      return null;
    }
  }

  const cleanText = payload.bodyText?.trim()
    ? payload.bodyText
    : payload.bodyHtml
      ? htmlToCleanText(payload.bodyHtml)
      : "";
  const fullText = `${payload.subject ?? ""}\n${cleanText}`.trim();
  if (!fullText || !TRANSACTION_SIGNAL_RE.test(fullText)) return null;

  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.replace(/\t+/g, " ").replace(/ {2,}/g, " ").trim())
    .filter(Boolean);

  const amountLabelRaw =
    fieldAfterLabel(lines, /^(?:nominal(?:\s*transaksi)?|jumlah(?:\s*transfer)?|subtotal)\b/i) ??
    fieldAfterLabel(lines, /^(?:total(?:\s*(?:pembayaran|dibayarkan|transaksi))?)\b/i);

  const amountBig =
    (amountLabelRaw ? extractFirstIdrFromText(amountLabelRaw) : null) ??
    extractFirstIdrFromText(fullText);

  if (!amountBig || amountBig <= 0n) return null;
  if (OTP_ONLY_RE.test(fullText) && !/(?:Rp|IDR)\s*[\d.,]+/i.test(cleanText)) return null;

  const feeRaw = fieldAfterLabel(lines, /^(?:biaya\s*(?:admin|transaksi|layanan))\b/i);
  const feeBig = feeRaw ? (extractFirstIdrFromText(feeRaw) ?? 0n) : 0n;

  const kind: SyncDraftKind = INCOME_SIGNAL_RE.test(fullText)
    ? "income"
    : TRANSFER_SIGNAL_RE.test(fullText)
      ? "transfer"
      : "expense";

  const dateRaw = fieldAfterLabel(lines, /^(?:tanggal(?:\s*(?:&\s*waktu|transaksi|pemesanan|pembayaran))?)\b/i);
  const timeRaw = fieldAfterLabel(lines, /^(?:waktu|jam)\b/i);
  const occurredAt = parseIndonesianDateTime(dateRaw ?? fullText, timeRaw ?? "", payload.receivedAt);

  const counterpartyRaw =
    kind === "income"
      ? fieldAfterLabel(lines, /^(?:pengirim|dari|asal\s*dana)\b/i)
      : fieldAfterLabel(lines, /^(?:penerima|merchant|toko|tujuan|ke\s*rekening|kepada)\b/i);
  const merchantName = sanitizeText(
    counterpartyRaw || payload.subject || senderDomain || "Transaksi Email",
    200,
  );

  const refRaw = fieldAfterLabel(
    lines,
    /^(?:no\.?\s*referensi|reference(?:\s*(?:id|no))?|ref\.?\s*(?:id|no)|trx\s*id|id\s*transaksi|no\.?\s*transaksi)\b/i,
  );
  const referenceCode = refRaw ? sanitizeText(refRaw.split(/\s+/)[0] ?? "", 120) || null : null;

  let accountHint: string | null = null;
  for (const line of lines) {
    if (/(?:sumber\s*dana|rekening|kartu|[*•]{2,})/i.test(line)) {
      const hint = extractMaskedDigits(line);
      if (hint) {
        accountHint = hint;
        break;
      }
    }
  }

  const fingerprintSource = referenceCode || `${senderDomain ?? "manual"}|${occurredAt}|${amountBig.toString()}|${merchantName}`;
  const externalHash = createHash("sha256").update(fingerprintSource).digest("hex").slice(0, 24);
  const externalKey = referenceCode
    ? `custom:${senderDomain ?? "manual"}:${referenceCode.slice(0, 60)}`
    : `custom:${senderDomain ?? "manual"}:${externalHash}`;

  const labelDomain = senderDomain ?? "Email Manual";
  const note = sanitizeText(`${labelDomain}${referenceCode ? ` · Ref ${referenceCode}` : ""}`, 300);

  return {
    externalKey,
    provider: "custom",
    senderDomain,
    kind,
    occurredAt,
    amountMinor: amountBig.toString(),
    feeMinor: feeBig > 0n ? feeBig.toString() : "0",
    currency: "IDR",
    merchantName,
    referenceCode,
    accountHint,
    note,
  };
}
