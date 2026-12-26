import type { Catalog } from "@/lib/repositories/catalogs";

/** Judulnya dipakai di panel Setelan, daftar Setelan, dan judul halaman katalog. */
export const catalogSections: { slug: string; catalog: Catalog; title: string }[] = [
  { slug: "categories", catalog: "transactionCategories", title: "Kategori" },
  { slug: "charges", catalog: "chargeTypes", title: "Biaya tambahan" },
  { slug: "asset-types", catalog: "assetTypes", title: "Jenis aset" },
  { slug: "asset-groups", catalog: "assetGroups", title: "Grup aset" },
  { slug: "providers", catalog: "providers", title: "Penyedia" },
  { slug: "networks", catalog: "paymentNetworks", title: "Jaringan kartu" },
  { slug: "instrument-types", catalog: "instrumentTypes", title: "Jenis instrumen" },
];

export function catalogSection(slug: string) {
  return catalogSections.find((item) => item.slug === slug);
}
