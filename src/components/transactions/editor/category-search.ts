import { CATEGORY_ALIASES } from "@/lib/domain/category-aliases";
import type { CatalogRecord } from "@/lib/finance/types";
import type { CategoryUse } from "./last-used";

export type CategoryBranch = Readonly<{ item: CatalogRecord; children: readonly CatalogRecord[] }>;
export type FoundCategory = Readonly<{ item: CatalogRecord; parentName: string | null; /** Catatan lama yang cocok, bila hanya itu yang cocok. */ usedFor: string | null }>;

const FREQUENT = 6;
const FILLER = new Set(["beli", "bayar", "buat", "untuk", "di", "ke", "dan"]);

const words = (text: string) => text.toLocaleLowerCase("id-ID").normalize("NFD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Kata pengisi ("beli bensin") tidak ikut menentukan, kecuali hanya itu yang diketik. */
const telling = (list: readonly string[]) => { const kept = list.filter((word) => !FILLER.has(word)); return kept.length ? kept : list; };

/** Kategori utama beserta isinya, dari yang paling sering dipakai (isinya ikut dihitung). Subkategori yang induknya tidak ada di daftar diperlakukan sebagai kategori utama. */
export function categoryTree(items: readonly CatalogRecord[], history: readonly CategoryUse[] = []): CategoryBranch[] {
  const ids = new Set(items.map((item) => item.id));
  const uses = (branch: CategoryBranch) => history.filter(({ categoryId }) => categoryId === branch.item.id || branch.children.some((child) => child.id === categoryId)).length;
  return items.filter((item) => !item.parentId || !ids.has(item.parentId)).map((item) => ({ item, children: items.filter((child) => child.parentId === item.id) }))
    .map((branch) => ({ branch, uses: uses(branch) })).sort((a, b) => b.uses - a.uses).map(({ branch }) => branch);
}

/** Yang paling sering dipakai pada riwayat yang sudah dimuat; bila sama banyak, yang terbaru lebih dulu. */
export function frequentCategories(items: readonly CatalogRecord[], history: readonly CategoryUse[]): CatalogRecord[] {
  const counts = new Map<string, number>();
  for (const { categoryId } of history) counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).flatMap(([id]) => items.find((item) => item.id === id) ?? []).slice(0, FREQUENT);
}

const QUICK = 5;
const QUICK_DEFAULTS = ["food", "transport", "shopping", "personal", "communication", "salary", "gifts_received", "business_income", "investment_income", "other_income"];
/** Kotak di layar utama ponsel: yang paling sering dipakai, lalu kategori umum sampai lima. */
export function quickCategories(items: readonly CatalogRecord[], history: readonly CategoryUse[]): CatalogRecord[] {
  const usual = QUICK_DEFAULTS.flatMap((key) => items.find((item) => item.systemKey === key) ?? []);
  return [...new Set([...frequentCategories(items, history).slice(0, QUICK), ...usual, ...categoryTree(items, history).map(({ item }) => item)])].slice(0, QUICK);
}

/** Jarak ketik (sisip, hapus, ganti, tukar dua huruf) ke awalan `word` yang paling dekat, supaya kata yang belum selesai diketik ikut ketemu. */
function typoDistance(typed: string, word: string): number {
  const rows = [Array.from({ length: word.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= typed.length; i += 1) {
    rows.push([i]);
    for (let j = 1; j <= word.length; j += 1) {
      let best = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) best = Math.min(best, rows[i - 2][j - 2] + 1);
      rows[i].push(best);
    }
  }
  return Math.min(...rows[typed.length]);
}
const typosAllowed = (word: string) => (/\d/.test(word) || word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/** Makin kecil makin cocok; null bila ada kata yang tidak ketemu. */
function match(typed: readonly string[], phrase: string, fuzzy: boolean): number | null {
  const target = words(phrase);
  if (fuzzy) {
    let total = 0;
    for (const word of typed) {
      const nearest = Math.min(...target.map((other) => typoDistance(word, other)));
      if (nearest > typosAllowed(word)) return null;
      total += nearest;
    }
    return total;
  }
  if (typed.every((word) => target.some((other) => other.startsWith(word)))) {
    const whole = target.join(" "), text = typed.join(" ");
    return whole === text ? 0 : whole.startsWith(text) ? 1 : 2;
  }
  return null;
}
/** Kebalikannya: seluruh frasa ada di dalam yang diketik, misalnya "bensin motor" memuat "bensin". */
const contains = (typed: readonly string[], phrase: string) => {
  const target = telling(words(phrase));
  return target.join("").length > 2 && target.every((word) => typed.includes(word));
};

const NAME = 0, ALIAS = 10, WITHIN = 20, PARENT = 30, NOTE = 40;
const best = (scores: readonly (number | null)[]) => scores.reduce<number | null>((low, score) => (score === null || (low !== null && low <= score) ? low : score), null);

function scoreNames(typed: readonly string[], item: CatalogRecord, fuzzy: boolean): number | null {
  const name = match(typed, item.displayName, fuzzy);
  if (name !== null) return NAME + name;
  const text = typed.join(" ");
  if (!fuzzy && text.length > 2 && words(item.displayName).join(" ").includes(text)) return NAME + 3;
  // Satu huruf saja akan mencocokkan hampir semua nama lain.
  if (text.length < 2) return null;
  const aliases = (item.systemKey && CATEGORY_ALIASES[item.systemKey]) || [];
  const alias = best(aliases.map((other) => match(typed, other, fuzzy)));
  if (alias !== null) return ALIAS + alias;
  // "Kopi & jajan" adalah dua nama: "kopi kantor" sudah cukup memuat yang pertama.
  return !fuzzy && [...item.displayName.split(/[&,]/), ...aliases].some((other) => contains(typed, other)) ? WITHIN : null;
}

/** Urutan hasil: nama kategori, nama lain, isi dari kategori utama yang cocok, lalu catatan lama. Salah ketik baru dicoba bila tidak ada yang cocok persis. */
export function searchCategories(items: readonly CatalogRecord[], history: readonly CategoryUse[], query: string): FoundCategory[] {
  const typed = telling(words(query));
  if (!typed.length) return [];
  const branches = categoryTree(items, history);
  const run = (fuzzy: boolean) => branches.flatMap(({ item: root, children }) => {
    const rootMatches = (match(typed, root.displayName, fuzzy) ?? 9) < 9;
    return [root, ...children].flatMap((item) => {
      let score = scoreNames(typed, item, fuzzy), usedFor: string | null = null;
      if (score === null && item !== root && rootMatches) score = PARENT;
      if (score === null && typed.join("").length > 1) {
        const use = history.find((entry) => entry.categoryId === item.id && entry.note && match(typed, entry.note, fuzzy) !== null);
        if (use) { score = NOTE; usedFor = use.note; }
      }
      return score === null ? [] : [{ score, found: { item, parentName: item === root ? null : root.displayName, usedFor } }];
    });
  });
  const exact = run(false);
  // Array.prototype.sort stabil: nilai yang sama tetap menurut urutan daftar kategori.
  return (exact.length ? exact : run(true)).sort((a, b) => a.score - b.score).map(({ found }) => found);
}

/** Kategori yang mungkin sudah mewakili nama baru, dari nama dan nama lain saja. */
export function similarCategory(items: readonly CatalogRecord[], name: string): CatalogRecord | null {
  const typed = telling(words(name));
  if (typed.join("").length < 3) return null;
  for (const fuzzy of [false, true]) {
    const scored = items.flatMap((item) => { const score = scoreNames(typed, item, fuzzy); return score === null ? [] : [{ item, score }]; }).sort((a, b) => a.score - b.score);
    if (scored.length) return scored[0].item;
  }
  return null;
}
