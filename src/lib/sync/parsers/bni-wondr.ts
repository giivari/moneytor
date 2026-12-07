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

function looksLikeBniWondr(from: string, subject: string, text: string): boolean {
  return (
    /bni\.co\.id/i.test(from) ||
    /wondr\s+by\s+bni/i.test(`${subject}\n${text}`) ||
    /bni\s+call\s+1500046/i.test(text)
  );
}

function detectKind(subject: string, text: string, txType: string | null): SyncDraftKind {
  const hay = `${subject}\n${txType ?? ""}\n${text.slice(0, 700)}`;
  if (/(?:terima\s+transfer|dana\s+masuk|uang\s+masuk|transfer\s+masuk|kredit\s+rekening)/i.test(hay)) {
    return "income";
  }
  if (
    /(?:transfer|bi-?fast|top[- ]?up)/i.test(txType ?? subject) &&
    !/qris|virtual\s+account|debit|merchant/i.test(txType ?? "")
  ) {
    return "transfer";
  }
  return "expense";
}

function extractPenerimaAndSumber(lines: string[], kind: SyncDraftKind): {
  merchantName: string;
  accountHint: string | null;
} {
  let merchantName = "";
  let accountHint: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Handle side-by-side HTML table header: "Penerima \t Sumber dana"
    if (/\bpenerima\b/i.test(line) && /\bsumber\s+dana\b/i.test(line)) {
      const nextRow = (lines[i + 1] ?? "").split("\t");
      const nextRow2 = (lines[i + 2] ?? "").split("\t");
      if (nextRow[0]?.trim()) merchantName = sanitizeText(nextRow[0], 160);
      const sourceBlock = [nextRow[1] ?? "", nextRow2[1] ?? nextRow2[0] ?? ""].join(" ");
      accountHint = extractMaskedDigits(sourceBlock);
      break;
    }

    if (kind === "income" && /^(?:pengirim|dari)\b/i.test(line)) {
      const inline = line.replace(/^(?:pengirim|dari)\s*[:\t-]*/i, "").trim();
      merchantName = sanitizeText(inline || lines[i + 1] || "", 160);
    } else if (/^(?:penerima|tujuan(?:\s+transfer)?|merchant)\b/i.test(line) && !merchantName) {
      const inline = line.replace(/^(?:penerima|tujuan(?:\s+transfer)?|merchant)\s*[:\t-]*/i, "").trim();
      const candidate = inline || lines[i + 1] || "";
      if (candidate && !/^sumber\s+dana/i.test(candidate)) {
        merchantName = sanitizeText(candidate.split("\t")[0] ?? candidate, 160);
      }
    }

    if (/^sumber\s+dana\b/i.test(line) && !accountHint) {
      accountHint = extractMaskedDigits(lines.slice(i, i + 4).join(" "));
    }
  }

  if (!accountHint) {
    for (const line of lines) {
      if (/[*•]{3,}\d{3,4}/.test(line)) {
        accountHint = extractMaskedDigits(line);
        if (accountHint) break;
      }
    }
  }

  return {
    merchantName: merchantName || (kind === "income" ? "Transfer Masuk BNI" : "Transaksi wondr BNI"),
    accountHint,
  };
}

export function parseBniWondrEmail(payload: RawEmailPayload): ParsedEmailTransaction | null {
  const from = payload.from ?? "";
  const subject = payload.subject ?? "";
  const text = payload.bodyText?.trim() || (payload.bodyHtml ? htmlToCleanText(payload.bodyHtml) : "");
  if (!text || !looksLikeBniWondr(from, subject, text)) return null;

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const txType = fieldAfterLabel(lines, /^jenis\s+transaksi\b/i);
  const kind = detectKind(subject, text, txType);

  const nominalRaw = fieldAfterLabel(lines, /^nominal\b/i);
  const totalRaw = fieldAfterLabel(lines, /^total\b/i);
  const feeRaw = fieldAfterLabel(lines, /^biaya\s+(?:admin|transaksi|layanan)\b/i);

  const nominal = nominalRaw ? parseIdrAmountMinor(nominalRaw, "id_dot") : null;
  const total = totalRaw ? parseIdrAmountMinor(totalRaw, "id_dot") : null;
  const parsedFee = feeRaw ? parseIdrAmountMinor(feeRaw, "id_dot") : null;
  const feeMinor = parsedFee !== null && parsedFee > 0n ? parsedFee : 0n;

  const amount = nominal !== null && nominal > 0n ? nominal : total;
  if (amount === null || amount <= 0n) return null;

  const dateRaw = fieldAfterLabel(lines, /^tanggal\b/i) ?? "";
  const timeRaw = fieldAfterLabel(lines, /^(?:waktu|jam)\b/i) ?? "";
  const occurredAt = parseIndonesianDateTime(dateRaw, timeRaw, payload.receivedAt);

  const refRaw = fieldAfterLabel(lines, /^reference\s*id\b/i) ?? fieldAfterLabel(lines, /^no\.?\s*referensi\b/i);
  const referenceCode = refRaw ? sanitizeText(refRaw.split(/\s+/)[0] ?? refRaw, 120) : null;
  const rrn = fieldAfterLabel(lines, /^kode\s+rrn\b/i);

  const { merchantName, accountHint } = extractPenerimaAndSumber(lines, kind);

  const methodHint = txType
    ? sanitizeText(txType, 40)
    : /qris/i.test(text)
      ? "QRIS"
      : kind === "transfer"
        ? "Transfer"
        : kind === "income"
          ? "Dana Masuk"
          : "Pembayaran";

  const noteParts = [`wondr BNI · ${methodHint}`];
  if (rrn) noteParts.push(`RRN ${sanitizeText(rrn, 30)}`);
  if (referenceCode) noteParts.push(`Ref ${referenceCode}`);

  const externalKey = referenceCode
    ? `bni_wondr:${referenceCode}`
    : `bni_wondr:${createHash("sha256")
        .update(payload.messageId || `${occurredAt}|${amount}|${merchantName}`)
        .digest("hex")
        .slice(0, 48)}`;

  return {
    externalKey,
    provider: "bni_wondr",
    kind,
    occurredAt,
    amountMinor: amount.toString(),
    feeMinor: feeMinor.toString(),
    currency: "IDR",
    merchantName,
    referenceCode,
    accountHint,
    note: sanitizeText(noteParts.join(" · "), 300),
    isShopeeLike: /shopee|airpay/i.test(`${merchantName} ${text.slice(0, 1200)}`),
  };
}
