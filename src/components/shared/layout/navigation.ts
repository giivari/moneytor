/** The moneytor modules plus the Draft inbox, one name each, shared by the rail, the folder panel, the mobile dock and tests. */
export type ModuleArea = "home" | "transactions" | "sync" | "assets" | "credit" | "investments" | "planning" | "insights" | "settings";

export type NavModule = { href: string; label: string; area: ModuleArea };

export const modules: readonly NavModule[] = [
  { href: "/", label: "Beranda", area: "home" },
  { href: "/transactions", label: "Transaksi", area: "transactions" },
  { href: "/transactions/sync", label: "Draft", area: "sync" },
  { href: "/assets", label: "Aset", area: "assets" },
  { href: "/credit", label: "Kredit", area: "credit" },
  { href: "/assets/investments", label: "Investasi", area: "investments" },
  { href: "/planning", label: "Rencana", area: "planning" },
  { href: "/insights", label: "Analitik", area: "insights" },
];

export const settingsModule: NavModule = { href: "/settings", label: "Setelan", area: "settings" };

/** Dock slots beside "Catat"; the rest live under "Lainnya". */
export const dockPrimary: readonly ModuleArea[] = ["home", "transactions", "assets"];

/** Longest matching module wins, so /transactions/sync is Draft and /assets/investments is Investasi. */
export function activeArea(pathname: string): ModuleArea | null {
  let best: NavModule | null = null;
  for (const item of [...modules, settingsModule]) {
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
export type FolderView = { href: string; label: string; /** Judul tab browser. */ title: string; view?: string; drafts?: true };
export type Folder = { label: string; views: readonly FolderView[] };

const shared = (path: string, first: Omit<FolderView, "href" | "view">, ...rest: (Omit<FolderView, "href"> & { view: string })[]): FolderView[] =>
  [{ href: path, ...first }, ...rest.map((item) => ({ href: `${path}?view=${item.view}`, ...item }))];

/** Isi panel folder. Beranda dan Analitik tidak punya panel. */
export const folders: Partial<Record<ModuleArea, Folder>> = {
  transactions: { label: "Transaksi", views: [
    { href: "/transactions", label: "Semua", title: "Transaksi" },
    { href: "/transactions/sync", label: "Draft email", title: "Draft email", drafts: true },
    { href: "/transactions/balance", label: "Cocokkan saldo", title: "Cocokkan saldo" },
    { href: "/transactions/automation", label: "Otomatisasi", title: "Otomatisasi" },
    { href: "/transactions/imports", label: "Impor", title: "Impor" },
  ] },
  assets: { label: "Aset", views: shared("/assets", { label: "Semua akun", title: "Aset" },
    { view: "biaya", label: "Bunga & biaya", title: "Bunga & biaya" }) },
  credit: { label: "Kredit", views: shared("/credit", { label: "Kartu & PayLater", title: "Kredit" },
    { view: "cicilan", label: "Cicilan", title: "Cicilan" }, { view: "piutang", label: "Piutang", title: "Piutang" }) },
  investments: { label: "Investasi", views: shared("/assets/investments", { label: "Posisi", title: "Investasi" },
    { view: "riwayat", label: "Riwayat", title: "Riwayat investasi" }, { view: "instrumen", label: "Portofolio & instrumen", title: "Portofolio & instrumen" }) },
  planning: { label: "Rencana", views: shared("/planning", { label: "Anggaran", title: "Anggaran" },
    { view: "cadangan", label: "Target & cadangan", title: "Target & cadangan" }, { view: "tagihan", label: "Tagihan", title: "Tagihan" }) },
  settings: { label: "Setelan", views: [
    { href: "/settings", label: "Semua setelan", title: "Setelan" },
    { href: "/settings/sync", label: "Sumber email", title: "Sumber email" },
    { href: "/settings/data", label: "Ekspor data", title: "Ekspor data" },
    { href: "/settings/security/passkeys", label: "Passkeys", title: "Passkeys" },
    { href: "/settings/security/recovery", label: "Kode pemulihan", title: "Kode pemulihan" },
    { href: "/settings/security/sessions", label: "Sesi", title: "Sesi" },
    { href: "/settings/activity-log", label: "Log aktivitas", title: "Log aktivitas" },
  ] },
};

/** Panel dan tampilan yang sedang terbuka. `?view=` yang tidak dikenal berarti tampilan pertama. */
export function activeFolder(pathname: string, view?: string | null): { folder: Folder; active: FolderView } | null {
  const area = activeArea(pathname);
  const folder = area ? folders[area === "sync" ? "transactions" : area] : undefined;
  if (!folder) return null;
  let active = folder.views[0]!;
  if (folder.views.some((item) => item.view)) active = folder.views.find((item) => item.view === view) ?? active;
  else for (const item of folder.views) if (covers(item.href, pathname) && item.href.length > active.href.length) active = item;
  return { folder, active };
}

export const TITLE_SUFFIX = " - moneytor";

/** `generateMetadata` untuk halaman yang tampilannya dibedakan `?view=`. */
export async function folderMetadata(pathname: string, searchParams: Promise<{ view?: string | string[] }>) {
  const { view } = await searchParams;
  return { title: activeFolder(pathname, typeof view === "string" ? view : null)?.active.title };
}
