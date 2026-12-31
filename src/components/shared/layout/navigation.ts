import { catalogSections } from "../../../lib/settings/catalog-sections.ts";

/** The moneytor modules, one name each, shared by the rail, the folder panel, the mobile dock and tests. */
export type ModuleArea = "home" | "transactions" | "sync" | "assets" | "credit" | "investments" | "planning" | "insights" | "settings";

export type NavModule = { href: string; label: string; area: ModuleArea };

export const modules: readonly NavModule[] = [
  { href: "/", label: "Beranda", area: "home" },
  { href: "/transactions", label: "Transaksi", area: "transactions" },
  { href: "/transactions/sync", label: "Sinkron", area: "sync" },
  { href: "/assets", label: "Aset", area: "assets" },
  { href: "/credit", label: "Kredit", area: "credit" },
  { href: "/assets/investments", label: "Investasi", area: "investments" },
  { href: "/planning", label: "Rencana", area: "planning" },
  { href: "/insights", label: "Analitik", area: "insights" },
];

export const settingsModule: NavModule = { href: "/settings", label: "Setelan", area: "settings" };

/** Dock slots beside "Catat"; the rest live under "Lainnya". */
export const dockPrimary: readonly ModuleArea[] = ["home", "transactions", "sync"];

/** Alamat terpanjang yang cocok menentukan modulnya, termasuk alamat tampilan: /transactions/balance dan /settings/sync milik Sinkron. */
export function activeArea(pathname: string): ModuleArea | null {
  let best: { href: string; area: ModuleArea } | null = null;
  const views = Object.entries(folders).flatMap(([area, folder]) => folder.views.map((view) => ({ href: view.href.split("?")[0]!, area: area as ModuleArea })));
  for (const item of [...modules, settingsModule, ...views]) {
    if (covers(item.href, pathname) && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.area ?? null;
}

function covers(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Satu tampilan di dalam modul. `view` berarti tampilan itu berbagi halaman dan dibedakan oleh `?view=`;
 * tanpa `view`, tampilannya punya halaman sendiri, atau merupakan tampilan pertama halaman itu.
 */
export type FolderView = { href: string; label: string; /** Judul tab browser. */ title: string; view?: string; drafts?: true; /** Tidak ditawarkan di ponsel; alamatnya tetap berfungsi. */ laptop?: true; /** Judul kelompok di panel. */ group?: string };
export type Folder = { label: string; /** Alamat daftar semua pilihan. Bila ada, di ponsel halaman memakai tautan kembali, bukan baris geser. */ home?: string; views: readonly FolderView[] };

const shared = (path: string, first: Omit<FolderView, "href" | "view">, ...rest: (Omit<FolderView, "href"> & { view: string })[]): FolderView[] =>
  [{ href: path, ...first }, ...rest.map((item) => ({ href: `${path}?view=${item.view}`, ...item }))];

/** Isi submenu tiap modul. Setiap tampilan hanya boleh ada di satu modul (npm run test:layout). */
export const folders: Partial<Record<ModuleArea, Folder>> = {
  home: { label: "Beranda", views: shared("/", { label: "Ringkasan", title: "Beranda" },
    { view: "rincian", label: "Rincian kalkulasi", title: "Rincian kalkulasi" }) },
  transactions: { label: "Transaksi", views: [
    { href: "/transactions", label: "Semua", title: "Transaksi" },
    { href: "/transactions/automation", label: "Otomatisasi", title: "Otomatisasi" },
    { href: "/transactions/imports", label: "Impor", title: "Impor", laptop: true },
  ] },
  sync: { label: "Sinkron", views: [
    { href: "/transactions/sync", label: "Draft email", title: "Draft email", drafts: true },
    { href: "/transactions/balance", label: "Cocokkan saldo", title: "Cocokkan saldo" },
    { href: "/settings/sync", label: "Sumber email", title: "Sumber email", laptop: true },
  ] },
  assets: { label: "Aset", views: shared("/assets", { label: "Semua akun", title: "Aset" },
    { view: "biaya", label: "Bunga & biaya", title: "Bunga & biaya", laptop: true }) },
  credit: { label: "Kredit", views: shared("/credit", { label: "Kartu & PayLater", title: "Kredit" },
    { view: "cicilan", label: "Cicilan", title: "Cicilan" }, { view: "piutang", label: "Piutang", title: "Piutang" }) },
  investments: { label: "Investasi", views: shared("/assets/investments", { label: "Posisi", title: "Investasi" },
    { view: "riwayat", label: "Riwayat", title: "Riwayat investasi" }, { view: "instrumen", label: "Portofolio & instrumen", title: "Portofolio & instrumen", laptop: true }) },
  planning: { label: "Rencana", views: shared("/planning", { label: "Anggaran", title: "Anggaran" },
    { view: "cadangan", label: "Target & cadangan", title: "Target & cadangan", laptop: true }, { view: "tagihan", label: "Tagihan", title: "Tagihan", laptop: true }) },
  insights: { label: "Analitik", views: shared("/insights", { label: "Ringkasan", title: "Analitik" },
    { view: "arus-kas", label: "Arus kas", title: "Arus kas", laptop: true }, { view: "rincian", label: "Rincian", title: "Rincian analitik", laptop: true }) },
  settings: { label: "Setelan", home: "/settings", views: [
    ...catalogSections.map(({ slug, title }) => ({ href: `/settings/catalogs/${slug}`, label: title, title, group: "Katalog", ...(slug === "categories" ? {} : { laptop: true as const }) })),
    { href: "/settings/data", label: "Ekspor data", title: "Ekspor data", group: "Data", laptop: true },
    { href: "/settings/activity-log", label: "Log aktivitas", title: "Log aktivitas", group: "Data", laptop: true },
    { href: "/settings/security/passkeys", label: "Passkey", title: "Passkey", group: "Keamanan" },
    { href: "/settings/security/pin", label: "Kunci layar", title: "Kunci layar", group: "Keamanan" },
    { href: "/settings/security/recovery", label: "Kode pemulihan", title: "Kode pemulihan", group: "Keamanan" },
    { href: "/settings/security/sessions", label: "Sesi", title: "Sesi", group: "Keamanan" },
  ] },
};

/** Tampilan berurutan per kelompok. Modul tanpa kelompok menghasilkan satu kelompok tanpa judul. */
export function folderGroups(folder: Folder): { title?: string; views: FolderView[] }[] {
  const groups: { title?: string; views: FolderView[] }[] = [];
  for (const view of folder.views) {
    const last = groups.at(-1);
    if (last && last.title === view.group) last.views.push(view);
    else groups.push({ title: view.group, views: [view] });
  }
  return groups;
}

/** Panel dan tampilan yang sedang terbuka. `?view=` yang tidak dikenal berarti tampilan pertama. */
export function activeFolder(pathname: string, view?: string | null): { folder: Folder; active: FolderView } | null {
  const area = activeArea(pathname);
  const folder = area ? folders[area] : undefined;
  if (!folder) return null;
  let active = folder.views[0]!;
  if (folder.views.some((item) => item.view)) active = folder.views.find((item) => item.view === view) ?? active;
  else active = folder.views.filter((item) => covers(item.href, pathname)).sort((a, b) => b.href.length - a.href.length)[0] ?? active;
  return { folder, active };
}

export const TITLE_SUFFIX = " - moneytor";

/** `generateMetadata` untuk halaman yang tampilannya dibedakan `?view=`. */
export async function folderMetadata(pathname: string, searchParams: Promise<{ view?: string | string[] }>) {
  const { view } = await searchParams;
  return { title: activeFolder(pathname, typeof view === "string" ? view : null)?.active.title };
}
