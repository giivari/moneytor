/**
 * Nominal di form: state menyimpan teks polos ("45000") yang dibaca `inputToMinor`; titik ribuan hanya hiasan di layar.
 * Mata uang berdesimal tidak diberi titik ribuan, karena di sana titik berarti desimal.
 */
const DIGITS = /^\d+$/;
const GROUPED = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,0+)?$/;

export function groupAmount(raw: string, exponent: number): string {
  return exponent === 0 && DIGITS.test(raw) ? raw.replace(/\B(?=(\d{3})+$)/g, ".") : raw;
}

/** Teks kotak setelah diketik. Selain angka dan titik ribuan dibiarkan apa adanya, supaya simpan menolaknya. */
export function ungroupAmount(text: string, previous: string, exponent: number): string {
  if (exponent !== 0 || (previous !== "" && !DIGITS.test(previous))) return text;
  const digits = text.replace(/\./g, "").trim();
  return digits === "" || DIGITS.test(digits) ? digits : text;
}

/** Tempelan "Rp1.500.000,00" menjadi "1500000". null berarti bukan nominal bulat yang jelas (misalnya "45.5"): jangan ditebak. */
export function pastedAmount(text: string): string | null {
  const cleaned = text.trim().replace(/^(?:Rp|IDR)\.?\s*/i, "");
  return GROUPED.test(cleaned) ? cleaned.replace(/,0+$/, "").replace(/\./g, "") : null;
}
