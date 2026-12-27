// Baris perintah (Tahap 2b-2): pintasan N, satu tombol gelap per layar, dan penjaga impor.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { opensQuickAdd } from "../src/components/shared/layout/quick-add-shortcut.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const press = (extra = {}) => ({ key: "n", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, defaultPrevented: false, target: { closest: () => null }, ...extra });
const nothingOpen = { querySelector: () => null };

test("N opens Catat only as a plain key press outside fields", () => {
  assert.equal(opensQuickAdd(press(), nothingOpen), true);
  assert.equal(opensQuickAdd(press({ key: "N" }), nothingOpen), true);
  for (const extra of [{ key: "m" }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true }, { isComposing: true }, { defaultPrevented: true }])
    assert.equal(opensQuickAdd(press(extra), nothingOpen), false, JSON.stringify(extra));
  let asked = "";
  assert.equal(opensQuickAdd(press({ target: { closest: (selector) => { asked = selector; return {}; } } }), nothingOpen), false);
  for (const field of ["input", "textarea", "select", "[contenteditable]"]) assert.ok(asked.includes(field), field);
});

test("N stays quiet while a dialog, the detail panel, a menu, or a list is open", () => {
  let asked = "";
  assert.equal(opensQuickAdd(press(), { querySelector: (selector) => { asked = selector; return {}; } }), false);
  for (const layer of ["dialog[open]", "[role='dialog']", "[role='menu']:not([hidden])", "[role='listbox']"]) assert.ok(asked.includes(layer), layer);
  assert.match(read("src/components/shared/ui/inspector.tsx"), /className="inspector" role="dialog"/);
  assert.match(read("src/components/shared/layout/app-shell.tsx"), /<QuickAddShortcut \/>/);
  assert.match(read("src/components/shared/layout/quick-add.tsx"), /title: "Catat transaksi \(N\)"/);
});

test("page actions are never a second dark button", () => {
  for (const file of ["assets/assets-manager", "credit/credit-overview", "credit/credit-facility-card", "investments/investment-manager", "investments/investment-holdings-tab", "investments/investment-market-tab",
    "investments/pending-orders-section", "planning/planning-manager", "automation/automation-confirm-button", "sync/sync-draft-list", "home/home-tasks",
    "sync/sync-settings-panel", "home/home-overview", "settings/data-tools-workspace", "settings/activity-log-workspace", "catalogs/catalog-create-form", "catalogs/catalog-flat-list", "catalogs/category-tree-list"])
    assert.doesNotMatch(read(`src/components/${file}.tsx`), /button-primary/, file);
  // Pratinjau impor punya tombol utama sendiri, jadi Catat sekunder. Form penuh menggantikan Catat dengan Batal dan Simpan.
  assert.match(read("src/components/imports/import-workspace.tsx"), /quiet=\{preview !== null\}/);
  assert.match(read("src/components/shared/layout/page-header.tsx"), /\{controls \?\? <QuickAdd quiet=\{quiet\} \/>\}/);
  assert.match(read("src/components/automation/automation-builder.tsx"), /<PageHeader title=[^\n]* controls=/);
  // Satu-satunya tombol gelap di Otomatisasi ada di halaman kecil konfirmasi ponsel.
  for (const file of ["workspace", "rules-section", "history"]) assert.doesNotMatch(read(`src/components/automation/automation-${file}.tsx`), /button-primary/, file);
  assert.match(read("src/components/automation/automation-confirm-sheet.tsx"), /<FormSheet[\s\S]*button-primary[\s\S]*Konfirmasi &amp; catat[\s\S]*<\/FormSheet>/);
});

test("an unfinished import asks before it is lost, and only then", async () => {
  assert.match(read("src/components/imports/import-workspace.tsx"), /useLeaveGuard\(fileState !== null,/);
  const { leavesPage } = await import("../src/components/shared/ui/use-leave-guard.ts");
  const here = { origin: "https://app.test", pathname: "/transactions/imports" };
  const click = (href, extra = {}, link = {}) => {
    const url = new URL(href, here.origin);
    return { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: { closest: () => ({ origin: url.origin, pathname: url.pathname, target: "", hasAttribute: () => false, ...link }) }, ...extra };
  };
  assert.equal(leavesPage(click("/transactions"), here), true);
  assert.equal(leavesPage(click("/settings"), here), true);
  assert.equal(leavesPage(click("/transactions/imports#main-content"), here), false);
  assert.equal(leavesPage(click("https://lain.test/x"), here), false);
  assert.equal(leavesPage(click("/settings", { ctrlKey: true }), here), false);
  assert.equal(leavesPage(click("/settings", {}, { target: "_blank" }), here), false);
  assert.equal(leavesPage(click("/api/exports", {}, { hasAttribute: () => true }), here), false);
  assert.equal(leavesPage({ ...click("/x"), target: { closest: () => null } }, here), false);
  for (const text of ['addEventListener("beforeunload"', 'addEventListener("popstate"', 'addEventListener("click", onClick, true)']) assert.ok(read("src/components/shared/ui/use-leave-guard.ts").includes(text), text);
  assert.match(read("src/components/shared/layout/global-search.tsx"), /confirmLeave\(\)/);
});

test("Aset: receivables have their own group and settling one is given every account", () => {
  const view = read("src/components/assets/assets-manager.tsx"), rows = read("src/components/assets/account-groups.tsx"), panel = read("src/components/assets/asset-inspector.tsx");
  // Jumlah kelompok dikumpulkan per mata uang, dan kelompok tanpa akun tidak tampil.
  assert.match(rows, /totals\.set\(currency,/); assert.match(rows, /if \(!group\.items\.length\) return null/);
  assert.match(view, /summarizeAssetCarry\(regularActive, pCurr\)/);
  // SettleReceivableDialog mencari piutangnya di daftar ini; daftar tanpa piutang membuatnya memuat terus.
  assert.match(view, /<SettleReceivableDialog[^>]*assets=\{assets\}/);
  assert.doesNotMatch(view + rows + panel, /Saldo Tercatat|Bebas biaya admin/);
  for (const action of ["Ubah akun", "Top-Up", "Terima pelunasan", "Riwayat transaksi", "Koreksi saldo awal", "Cocokkan saldo"]) assert.ok(panel.includes(action), action);
});

test("the bottom bar is gone and money totals never come from the loaded rows", () => {
  assert.equal(fs.existsSync(new URL("../src/components/shared/layout/excel-status-bar.tsx", import.meta.url)), false);
  const view = read("src/components/transactions/transactions-view.tsx"), head = view.slice(view.indexOf("const pageOnly ="), view.indexOf("const semuaPanel")), summary = read("src/components/transactions/activity-summary.tsx");
  assert.doesNotMatch(view, /filteredItems\s*\.(filter|reduce)/);
  assert.match(head, /const counted = pageOnly\s+\?/); assert.match(view, /\{counted && <p className="mutasi-scope">\{counted\}<\/p>\}/); assert.match(view, /summary=\{!search && <ActivityKpis report=/);
  assert.match(head, /di halaman ini/); assert.match(head, /totals\.counts\[kindFilter\]/);
  for (const field of ["inMinor", "outMinor", "feeMinor"]) assert.ok(summary.includes(`overall.${field}`), field);
  assert.match(read("src/components/assets/assets-manager.tsx"), /note: `\$\{regularActive\.length\} akun`/);
  // Label tidak boleh menyesatkan: rentang waktu, biaya yang sudah termasuk, dan arti selisih selalu tertulis.
  for (const text of ["Belanja bulan ini", "sepanjang waktu", "termasuk biaya tambahan", "bukan perubahan saldo"]) assert.ok(summary.includes(text), text);
  assert.match(summary, /BigInt\(overall\.feeMinor\) > 0n \? /);
  assert.match(summary, /const suffix = several \? ` · \$\{\(month \?\? overall\)!\.currency\}` : ""/);
  assert.doesNotMatch(view + summary, /Biaya admin/);
  assert.match(read("src/components/planning/planning-manager.tsx"), /summary: <Kpis tour="planning-summary"/);
});
