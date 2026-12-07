const MONTHS: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11, nop: 11, nopember: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

const TZ_OFFSETS: Record<string, string> = {
  WIB: "+07:00",
  WITA: "+08:00",
  WIT: "+09:00",
};

export function htmlToCleanText(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|hr)\b[^>]*>/gi, "\n")
    .replace(/<\/(?:td|th)>/gi, "\t")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .split(/\r?\n/)
    .map((line) => line.replace(/ *\t */g, "\t").replace(/ {2,}/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

/** Mengubah teks tanggal + jam Indonesia/ISO (WIB/WITA/WIT) ke UTC ISO string. */
export function parseIndonesianDateTime(dateStr: string, timeStr?: string, fallbackIso?: string): string {
  const combined = `${dateStr} ${timeStr ?? ""}`.trim();
  const tzMatch = /\b(WIB|WITA|WIT)\b/i.exec(combined);
  const offset = tzMatch ? TZ_OFFSETS[tzMatch[1].toUpperCase()] ?? "+07:00" : "+07:00";

  let hh = "12";
  let mm = "00";
  let ss = "00";
  const tMatch = /\b(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\b/.exec(combined);
  if (tMatch) {
    hh = tMatch[1].padStart(2, "0");
    mm = tMatch[2].padStart(2, "0");
    ss = (tMatch[3] ?? "00").padStart(2, "0");
  }

  // Format: 6 Des 2026 / 07 Des 2026
  const dmyText = /\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/.exec(combined);
  if (dmyText) {
    const month = MONTHS[dmyText[2].toLowerCase()];
    if (month) {
      const iso = `${dmyText[3]}-${String(month).padStart(2, "0")}-${dmyText[1].padStart(2, "0")}T${hh}:${mm}:${ss}${offset}`;
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
  }

  // Format: 2026-12-06 atau 06/12/2026
  const ymd = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(combined);
  if (ymd) {
    const parsed = new Date(`${ymd[1]}-${ymd[2]}-${ymd[3]}T${hh}:${mm}:${ss}${offset}`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const dmyNum = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(combined);
  if (dmyNum) {
    const parsed = new Date(`${dmyNum[3]}-${dmyNum[2].padStart(2, "0")}-${dmyNum[1].padStart(2, "0")}T${hh}:${mm}:${ss}${offset}`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  if (fallbackIso) {
    const fb = new Date(fallbackIso);
    if (!Number.isNaN(fb.getTime())) return fb.toISOString();
  }
  return new Date().toISOString();
}

/** Parsing nominal IDR murni bigint. Mendukung gaya titik ribuan (Rp 80.000,00) dan koma ribuan Shopee (Rp 32,438). */
export function parseIdrAmountMinor(raw: string, style: "id_dot" | "en_comma"): bigint | null {
  const cleaned = raw.replace(/Rp\s*/gi, "").replace(/\s+/g, "").trim();
  if (!cleaned) return null;

  let digits = "";
  if (style === "id_dot") {
    const withoutDecimals = cleaned.replace(/,\d{1,2}$/, "");
    digits = withoutDecimals.replace(/\./g, "");
  } else {
    const withoutDecimals = cleaned.replace(/\.\d{1,2}$/, "");
    digits = withoutDecimals.replace(/,/g, "");
  }

  if (!/^\d+$/.test(digits)) return null;
  const val = BigInt(digits);
  return val > 0n ? val : 0n;
}

export function extractMaskedDigits(text: string): string | null {
  const match = /[*•xX]{2,}\s*(\d{3,4})\b/.exec(text);
  if (match) return match[1];
  const tailDigits = /\b(\d{3,4})$/.exec(text.trim());
  return tailDigits ? tailDigits[1] : null;
}

export function fieldAfterLabel(lines: string[], labelRe: RegExp): string | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = labelRe.exec(line);
    if (!m) continue;
    const inline = line.slice(m.index + m[0].length).replace(/^[:\s\t-]+/, "").trim();
    if (inline) return inline;
    if (i + 1 < lines.length && lines[i + 1]) return lines[i + 1].trim();
  }
  return null;
}

export function sanitizeText(value: string, max = 200): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}
