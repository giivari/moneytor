// Panel folder (Tahap 2b-1): alamat tiap tampilan, penanda aktif, judul tab, dan tepat satu cara berpindah yang terlihat.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { activeArea, activeFolder, dockPrimary, folderGroups, folderMetadata, folders, modules } from "../src/components/shared/layout/navigation.ts";
import { catalogSections } from "../src/lib/settings/catalog-sections.ts";
import { findProblems, ownershipProblems } from "../scripts/test-layout.mjs";
import { FOLDER_SCRIPT, rememberFolderPanel } from "../src/components/shared/layout/folder-preference.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const pageOf = (path) => (path === "/" ? "src/app/page.tsx" : `src/app${path}/page.tsx`);

test("the rail marks exactly one place: Transaksi, Sinkron, or Setelan", () => {
  for (const [path, area, label] of [
    ["/", "home", "Ringkasan"], ["/insights", "insights", "Ringkasan"], ["/transactions", "transactions", "Semua"], ["/transactions/sync", "sync", "Draft email"], ["/transactions/balance", "sync", "Cocokkan saldo"],
    ["/transactions/automation/new", "transactions", "Otomatisasi"], ["/settings/sync", "sync", "Sumber email"], ["/settings", "settings", "Kategori"],
    ["/settings/catalogs/providers", "settings", "Penyedia"], ["/settings/catalogs/categories", "settings", "Kategori"], ["/settings/security/sessions", "settings", "Sesi"], ["/assets/investments", "investments", "Posisi"],
  ]) {
    assert.equal(activeArea(path), area, path);
    assert.equal(activeFolder(path)?.active.label, label, path);
  }
  for (const path of ["/unlock", "/tidak-ada"]) assert.equal(activeFolder(path), null, path);
});

test("every module has its own submenu and no view belongs to two of them", () => {
  assert.deepEqual(ownershipProblems(), []);
  assert.deepEqual(folders.transactions.views.map((item) => item.label), ["Semua", "Otomatisasi", "Impor"]);
  assert.deepEqual(folders.sync.views.map((item) => item.label), ["Draft email", "Cocokkan saldo", "Sumber email"]);
  assert.deepEqual(folders.home.views.map((item) => item.label), ["Ringkasan", "Rincian kalkulasi"]);
  assert.deepEqual(folders.insights.views.map((item) => item.label), ["Ringkasan", "Arus kas", "Rincian"]);
  assert.equal(modules.find((item) => item.area === "sync").label, "Sinkron");
  assert.deepEqual(dockPrimary, ["home", "transactions", "sync"]);
  const drafts = Object.entries(folders).flatMap(([area, folder]) => folder.views.filter((item) => item.drafts).map(() => area));
  assert.deepEqual(drafts, ["sync"]);
  // Pemeriksanya sendiri harus menemukan tampilan yang terdaftar dua kali.
  assert.equal(ownershipProblems({ ...folders, transactions: { ...folders.transactions, views: [...folders.transactions.views, folders.sync.views[0]] } }).length > 0, true);
});

test("Setelan lists every choice in three groups, each named exactly like its page", () => {
  assert.deepEqual(folderGroups(folders.settings).map(({ title, views }) => [title, views.map((item) => item.label)]), [
    ["Katalog", ["Kategori", "Biaya tambahan", "Jenis aset", "Grup aset", "Penyedia", "Jaringan kartu", "Jenis instrumen"]],
    ["Data", ["Ekspor data", "Log aktivitas"]], ["Keamanan", ["Passkey", "Kode pemulihan", "Sesi"]],
  ]);
  assert.deepEqual(folderGroups(folders.transactions).map((group) => group.title), [undefined]);
  for (const { slug, title } of catalogSections) assert.equal(activeFolder(`/settings/catalogs/${slug}`).active.title, title);
  // Di ponsel hanya daftarnya yang dimuat; kontrol Kategori dibuat mulai 768px.
  assert.match(read("src/components/settings/settings-categories.tsx"), /return opened \? <CatalogManager/);
  const css = read("src/app/folder-panel.css");
  assert.match(css.slice(css.indexOf("@media (min-width: 960px), (min-width: 768px) and (min-height: 501px)")).split("\n}\n")[0], /\.main-content \.phone-only\.phone-only \{ display: none; \}/); assert.match(css.slice(css.indexOf("@media (max-width: 767px), (max-width: 959px) and (max-height: 500px)")).split("\n}\n")[0], /\.main-content \.wide-only\.wide-only \{ display: none; \}/);
});

test("the layout check reports a shifted title, a second dark button, and horizontal scroll", () => {
  const box = { left: 100, top: 60, right: 200, height: 24 };
  const sample = (page, extra = {}) => ({ page, width: 1536, menuState: "terbuka", theme: "light", nav: 80, main: 80, titles: [{ ...box, text: page, size: "20px", weight: "600", cut: false, lines: 1 }], rows: [], menu: [{ ...box, left: 96 }], openMenu: true, panel: [{ ...box, top: 96 }], sides: [220, 20],
    content: 100, quickAdd: [{ ...box, left: 1400, dark: true }], more: [], dark: ["Catat"], scrollX: 0, clipped: [], duplicateIds: [], ...extra });
  assert.deepEqual(findProblems([sample("/a"), sample("/b")]), []);
  const bad = findProblems([sample("/a"), sample("/b"), sample("/c", { titles: [{ ...sample("/c").titles[0], top: 64 }], dark: ["Catat", "Cari"], scrollX: 12 })]);
  assert.deepEqual([...new Set(bad.map((item) => item.page))], ["/c"]);
  assert.equal(bad.length, 3);
});

test("?view= opens its view, and an unknown or empty one opens the first", async () => {
  assert.equal(activeFolder("/credit", "cicilan").active.label, "Cicilan");
  for (const view of [undefined, null, "", "tidak-ada", "Cicilan", "__proto__"]) assert.equal(activeFolder("/credit", view).active.label, "Kartu & PayLater");
  assert.deepEqual(await folderMetadata("/planning", Promise.resolve({ view: "tagihan" })), { title: "Tagihan" });
  assert.deepEqual(await folderMetadata("/planning", Promise.resolve({ view: ["tagihan", "x"] })), { title: "Anggaran" });
});

test("every view has a real page, a unique address, and its own browser title", () => {
  const views = Object.values(folders).flatMap((folder) => folder.views);
  assert.equal(new Set(views.map((item) => item.href)).size, views.length);
  assert.equal(new Set(views.map((item) => item.title)).size, views.length);
  for (const item of views) {
    const path = item.href.split("?")[0], page = path.startsWith("/settings/security/") ? "src/app/settings/security/[section]/page.tsx" : pageOf(path);
    if (path.startsWith("/settings/catalogs/")) { assert.ok(catalogSections.some((entry) => path.endsWith(`/${entry.slug}`) && entry.title === item.title), path); continue; }
    const source = read(page);
    if (item.view || folders[activeArea(path)]?.views.some((entry) => entry.view)) assert.ok(source.includes(`folderMetadata("${path}"`), page);
    else assert.ok(source.includes(`title: "${item.title}"`), `${page}: ${item.title}`);
  }
  assert.match(read("src/app/layout.tsx"), /template: `%s\$\{TITLE_SUFFIX\}`/);
});

test("pages with ?view= pass one panel per view, in the same order", () => {
  for (const [file, area, order] of [
    ["credit/credit-overview", "credit", ["<Facilities", "<Installments", "<Receivables"]], ["assets/assets-manager", "assets", ["daftarRekeningPanel", "rekonsiliasiPanel"]],
    ["home/home-overview", "home", ["summary", "details"]], ["investments/investment-manager", "investments", ["holdingsPanel", "historyPanel", "marketPanel"]], ["planning/planning-manager", "planning", ['key="budgets"', 'key="reserves"', 'key="obligations"']],
  ]) {
    const source = read(`src/components/${file}.tsx`), start = source.search(/const panels = \[|panels=\{\[/), at = order.map((name) => source.indexOf(name, start));
    assert.equal(folders[area].views.length, order.length);
    assert.ok(start > 0 && at.every((position, index) => position > (at[index - 1] ?? start)), file);
  }
});

test("the submenu sits beside the page from 1280px, opens as a drawer from 768px, and is a row only on the phone", () => {
  const css = read("src/app/folder-panel.css"), base = css.slice(0, css.indexOf("@media")), part = (query) => css.slice(css.indexOf(`@media (${query})`)).split("\n}\n")[0];
  const PHONE = "max-width: 767px), (max-width: 959px) and (max-height: 500px";
  const shown = 'html:not([data-folder-panel="collapsed"]) .app-shell[data-folder="shown"]';
  assert.match(base, /^\.folder-panel \{[^}]*display: none;/m); assert.match(base, /^\.folder-row \{ display: none; \}/m);
  assert.ok(part("min-width: 1280px").includes(`${shown} .folder-panel { display: flex; }`)); assert.ok(part("min-width: 1280px").includes(`${shown} { --folder-inset: var(--folder-width); }`));
  assert.match(part("min-width: 960px), (min-width: 768px) and (min-height: 501px"), /\[data-folder-drawer\] \.folder-panel \{ display: flex;/);
  assert.match(part(PHONE), /\.folder-row \{ display: flex;/); assert.match(part(PHONE), /\.folder-menu \{ display: none; \}/);
  assert.equal((css.match(/\.folder-row \{ display: flex/g) ?? []).length, 1);
});

test("the remembered choice applies before the first paint and only the buttons change it", () => {
  const run = (value) => { const set = []; new Function("localStorage", "document", FOLDER_SCRIPT)({ getItem: () => value }, { documentElement: { setAttribute: (...args) => set.push(args) } }); return set; };
  assert.deepEqual(run("collapsed"), [["data-folder-panel", "collapsed"]]); assert.deepEqual(run(null), []);
  const store = new Map(), attributes = new Map();
  globalThis.window = { localStorage: { setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  globalThis.document = { documentElement: { setAttribute: (k, v) => attributes.set(k, v), removeAttribute: (k) => attributes.delete(k) } };
  try {
    rememberFolderPanel(true); assert.equal(store.size + attributes.size, 2);
    rememberFolderPanel(false); assert.equal(store.size + attributes.size, 0);
  } finally { delete globalThis.window; delete globalThis.document; }
  assert.doesNotMatch(read("src/components/shared/layout/app-shell.tsx"), /rememberFolderPanel/);
});

test("every page uses the one page header, which carries the row, the title, and Catat", () => {
  const header = read("src/components/shared/layout/page-header.tsx");
  for (const part of [/<FolderRow>\{controls \?\? filter\}<\/FolderRow>/, /<FolderMenuButton \/>/, /<h1>\{title\}<\/h1>/, /<QuickAdd quiet=\{quiet\} \/>/]) assert.match(header, part);
  assert.ok(header.indexOf("<FolderRow>") < header.indexOf('className="page-heading-summary"'), "ringkasan harus paling bawah");
  for (const file of ["components/automation/automation-builder", "components/shared/layout/route-loading", "components/shared/layout/page-views", "components/transactions/transactions-view", "components/sync/sync-workspace", "components/automation/automation-workspace",
    "components/imports/import-workspace", "components/settings/data-tools-workspace", "app/settings/page", "components/settings/activity-log-workspace", "app/settings/catalogs/[catalog]/page", "app/settings/security/[section]/page"])
    assert.match(read(`src/${file}.tsx`), /<PageHeader\s/, file);
});
