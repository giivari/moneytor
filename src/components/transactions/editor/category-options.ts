import type { CatalogRecord } from "@/lib/finance/types";

export type CategoryOption = { id: string; name: string; parentName: string | null; recent: boolean };

const plain = (text: string) => text.toLocaleLowerCase("id-ID").trim();

/** Induk diikuti anaknya. Tanpa pencarian, yang terakhir dipakai di atas; saat mencari, yang terakhir dipakai dan yang berawalan sama didahulukan. */
export function categoryOptions(items: readonly CatalogRecord[], recentIds: readonly string[], query = ""): CategoryOption[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const parentOf = (item: CatalogRecord) => (item.parentId ? byId.get(item.parentId) : undefined);
  const tree = items.filter((item) => !parentOf(item)).flatMap((root) => [root, ...items.filter((item) => parentOf(item) === root)]);
  const toOption = (item: CatalogRecord): CategoryOption => ({
    id: item.id, name: item.displayName, parentName: parentOf(item)?.displayName ?? null, recent: recentIds.includes(item.id),
  });
  const recent = recentIds.flatMap((id) => byId.get(id) ?? []).map(toOption);
  const all = [...recent, ...tree.map(toOption).filter((option) => !option.recent)];
  const wanted = plain(query);
  if (!wanted) return all;
  const rank = (option: CategoryOption) => (plain(option.name).startsWith(wanted) ? 0 : plain(option.name).includes(wanted) ? 1 : 2);
  return all
    .filter((option) => plain(option.name).includes(wanted) || (option.parentName && plain(option.parentName).includes(wanted)))
    .map((option, index) => ({ option, index }))
    .sort((a, b) => rank(a.option) - rank(b.option) || a.index - b.index)
    .map(({ option }) => option);
}
