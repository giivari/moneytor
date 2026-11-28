export type CurrencyOption = { code: string; minorUnitExponent: number };

const idNumberFormatter = new Intl.NumberFormat("id-ID");

export function formatMinor(value: string | bigint, currency: string, exponent = 0): string {
  const amount = BigInt(value);
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const scale = 10n ** BigInt(exponent);
  const whole = idNumberFormatter.format(absolute / scale);
  const fraction = exponent ? `,${(absolute % scale).toString().padStart(exponent, "0")}` : "";
  return `${negative ? "−" : ""}${currency === "IDR" ? "Rp" : currency + " "}${whole}${fraction}`;
}

export function formatSignedMinor(value: string | bigint, currency: string, exponent = 0): string {
  const amount = BigInt(value);
  if (amount > 0n) return `+${formatMinor(amount, currency, exponent)}`;
  if (amount < 0n) return `−${formatMinor(-amount, currency, exponent)}`;
  return formatMinor(0n, currency, exponent);
}

export function shortRefCode(prefix: string, id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `${prefix}-${clean.slice(0, 4)}-${clean.slice(-4)}`;
}

export function inputToMinor(raw: string, exponent: number): string {
  const cleaned = raw.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) throw new Error("Masukkan jumlah yang valid.");
  const [whole, fraction = ""] = cleaned.split(".");
  if (fraction.length > exponent) throw new Error(`Maksimal ${exponent} angka desimal untuk mata uang ini.`);
  return (BigInt(whole) * 10n ** BigInt(exponent) + BigInt(fraction.padEnd(exponent, "0") || "0")).toString();
}

export function minorToInput(raw: string, exponent: number): string {
  const value = BigInt(raw);
  const scale = 10n ** BigInt(exponent);
  if (!exponent) return value.toString();
  const abs = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${abs / scale}.${(abs % scale).toString().padStart(exponent, "0")}`;
}
