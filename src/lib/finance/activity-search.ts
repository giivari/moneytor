/** Kata pencarian transaksi: dibaca sama oleh browser dan server. Teks tetap teks biasa; nominal dibaca menurut desimal mata uangnya. */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
export const SEARCH_MAX_WORDS = 5;
/** Batas yang sama dengan CHECK pada currencies.minor_unit_exponent. */
const MAX_EXPONENT = 9;
const MAX_STORED_MINOR = 9_223_372_036_854_775_807n;

export class ActivitySearchError extends Error {}

/** `amounts[exponent]` adalah nominal minor untuk mata uang dengan exponent itu, atau null bila kata ini bukan nominal yang sah baginya. */
export type SearchWord = { text: string; amounts: (string | null)[] };

/**
 * Titik memisahkan ribuan dan koma memisahkan desimal, seperti yang tampil di layar. Pemisah gaya Inggris ("1,250.50")
 * dan desimal bertitik ("12.50") juga diterima selama tidak bisa dibaca sebagai ribuan.
 */
export function searchAmountMinor(raw: string, exponent: number): string | null {
  const text = raw.replace(/^[+−-]?(?:rp\.?)?/i, "");
  const read = (whole: string, fraction = ""): string | null => {
    // Rupiah tidak punya desimal, tetapi ",00" lazim ditulis dan nilainya sama.
    const digits = exponent === 0 && fraction === "00" ? "" : fraction;
    if (digits.length > exponent) return null;
    const minor = BigInt(whole.replace(/[.,]/g, "") + digits.padEnd(exponent, "0"));
    return minor <= MAX_STORED_MINOR ? minor.toString() : null;
  };
  if (/^\d+$/.test(text) || /^\d{1,3}(?:\.\d{3})+$/.test(text)) return read(text);
  const comma = /^(\d+|\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(text);
  const local = comma && read(comma[1]!, comma[2]);
  if (local) return local;
  const english = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(text) ?? /^(\d+)\.(\d+)$/.exec(text);
  return english ? read(english[1]!, english[2]) : null;
}

/** Spasi dan karakter kontrol dirapikan, sehingga dua ketikan yang artinya sama menghasilkan pencarian yang sama. */
export function normalizeSearch(raw: string): string {
  return raw.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim();
}

/** Pesan untuk pemilik bila teks belum bisa dicari; null bila sudah bisa. */
export function searchProblem(raw: string): string | null {
  const text = normalizeSearch(raw);
  if (text.length < SEARCH_MIN_LENGTH) return `Ketik minimal ${SEARCH_MIN_LENGTH} karakter.`;
  if (text.length > SEARCH_MAX_LENGTH) return `Pencarian maksimal ${SEARCH_MAX_LENGTH} karakter.`;
  return splitWords(text).length > SEARCH_MAX_WORDS ? `Pencarian maksimal ${SEARCH_MAX_WORDS} kata.` : null;
}

const amountsOf = (word: string) => Array.from({ length: MAX_EXPONENT + 1 }, (_, exponent) => searchAmountMinor(word, exponent));

/** "Rp" yang berdiri sendiri di depan nominal hanya penanda mata uang, bukan kata yang harus cocok. */
function splitWords(text: string): string[] {
  const words = text.split(" ");
  return words.filter((word, index) => !(/^rp\.?$/i.test(word) && index + 1 < words.length && amountsOf(words[index + 1]!).some(Boolean)));
}

/** Semua kata harus cocok. Setiap kata, termasuk angka, dicocokkan ke teks atau, bila berupa nominal, ke nominal yang persis sama. */
export function parseActivitySearch(raw: string): SearchWord[] {
  const problem = searchProblem(raw);
  if (problem) throw new ActivitySearchError(problem);
  return splitWords(normalizeSearch(raw)).map((text) => ({ text, amounts: amountsOf(text) }));
}
