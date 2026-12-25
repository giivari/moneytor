// Panel folder (Tahap 2b-1): alamat tiap tampilan, penanda aktif, judul tab, dan tepat satu cara berpindah yang terlihat.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { activeArea, activeFolder, folderMetadata, folders } from "../src/components/shared/layout/navigation.ts";
import { FOLDER_SCRIPT, rememberFolderPanel } from "../src/components/shared/layout/folder-preference.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const pageOf = (path) => (path === "/" ? "src/app/page.tsx" : `src/app${path}/page.tsx`);

test("the rail marks exactly one place: Draft, Transaksi, or Setelan", () => {
  for (const [path, area, label] of [
    ["/transactions", "transactions", "Semua"], ["/transactions/sync", "sync", "Draft email"], ["/transactions/balance", "transactions", "Cocokkan saldo"],
    ["/transactions/automation/new", "transactions", "Otomatisasi"], ["/settings/sync", "settings", "Sumber email"],
    ["/settings/catalogs/providers", "settings", "Semua setelan"], ["/settings/security/sessions", "settings", "Sesi"], ["/assets/investments", "investments", "Posisi"],
  ]) {
    assert.equal(activeArea(path), area, path);
    assert.equal(activeFolder(path)?.active.label, label, path);
  }
  for (const path of ["/", "/insights", "/unlock"]) assert.equal(activeFolder(path), null, path);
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
    const source = read(page);
    if (item.view || folders[activeArea(path)]?.views.some((entry) => entry.view)) assert.ok(source.includes(`folderMetadata("${path}"`), page);
    else assert.ok(source.includes(`title: "${item.title}"`), `${page}: ${item.title}`);
  }
  assert.match(read("src/app/layout.tsx"), /template: `%s\$\{TITLE_SUFFIX\}`/);
});

test("pages with ?view= pass one panel per view, in the same order", () => {
  for (const [file, area, order] of [
    ["credit/credit-overview", "credit", ["<Facilities", "<Installments", "<Receivables"]], ["assets/assets-manager", "assets", ["daftarRekeningPanel", "rekonsiliasiPanel"]],
    ["investments/investment-manager", "investments", ["holdingsPanel", "historyPanel", "marketPanel"]], ["planning/planning-manager", "planning", ['key="budgets"', 'key="reserves"', 'key="obligations"']],
  ]) {
    const source = read(`src/components/${file}.tsx`), start = source.search(/const panels = \[|panels=\{\[/), at = order.map((name) => source.indexOf(name, start));
    assert.equal(folders[area].views.length, order.length);
    assert.ok(start > 0 && at.every((position, index) => position > (at[index - 1] ?? start)), file);
  }
});

test("exactly one switcher is visible: the panel's conditions and the row's are each other's opposite", () => {
  const css = read("src/app/folder-panel.css");
  const shown = 'html:not([data-folder-panel="collapsed"]) .app-shell[data-folder="shown"]';
  assert.match(css, /^\.folder-panel \{ display: none; \}/m); assert.match(css, /^\.folder-row \{ display: flex;/m);
  const wide = css.slice(css.indexOf("@media (min-width: 1280px)"));
  assert.ok(wide.includes(`${shown} .folder-row { display: none; }`));
  assert.match(wide, /\.app-shell\[data-folder="shown"\] \.folder-panel \{[^}]*display: flex/);
  assert.equal((css.match(/\.folder-row \{ display: none/g) ?? []).length, 1);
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

test("every page header in a module with a folder panel carries the row", () => {
  for (const file of ["shared/layout/page-header", "automation/automation-builder", "shared/layout/route-loading"])
    assert.match(read(`src/components/${file}.tsx`), /<FolderRow \/>/, file);
  for (const file of ["components/shared/layout/page-views", "components/transactions/transactions-view", "components/sync/sync-workspace", "components/automation/automation-workspace",
    "components/imports/import-workspace", "components/settings/data-tools-workspace", "app/settings/page", "app/settings/activity-log/page", "app/settings/catalogs/[catalog]/page", "app/settings/security/[section]/page"])
    assert.match(read(`src/${file}.tsx`), /<PageHeader[ \n]/, file);
});
