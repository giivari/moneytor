// Komponen bersama standar tampilan: angka ringkasan, ikon kategori, perbandingan periode, dan satu versi di ponsel.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { standardProblems } from "../scripts/ui-standard.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), "utf8");
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/link" || specifier === "next/navigation") return next(`${specifier}.js`, context);
    const base = specifier.startsWith("@/") ? new URL(`src/${specifier.slice(2)}`, root) : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (base && !/\.[a-z]+$/i.test(base.pathname)) for (const ext of [".tsx", ".ts"]) if (fs.existsSync(new URL(base.href + ext))) return next(base.href + ext, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !url.endsWith(".tsx")) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText };
  },
});
const { Kpis } = await import("../src/components/shared/ui/kpis.tsx");
const { CATEGORY_TINTS, CategoryMark, ActivityMark, categoryLook } = await import("../src/components/shared/ui/category-mark.tsx");
const { InsightsComposition } = await import("../src/components/insights/visuals/composition-bars.tsx");
const { changeText, comparedWith, comparisonName, periodText, wholePercent } = await import("../src/lib/analytics/presentation.ts");
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const builtIn = (number) => `50000000-0000-4000-8000-000000000${number}`;
const NUMBERS = ["001", "002", "003", "004", ...Array.from({ length: 18 }, (_, index) => String(101 + index))];

test("Kpis: one main figure, at most three supporting ones, one info button; the phone shows two and opens the rest", () => {
  const figure = (label, extra) => ({ label, value: "Rp1.000", ...extra });
  const output = html(Kpis, { sets: [{ id: "a", name: "Ringkasan", figures: [figure("Utama", { note: "+5% dari November", about: "Penjelasan panjang." }), figure("Dua"), figure("Tiga"), figure("Empat"), figure("Lima")], more: [figure("Tambahan")] }] });
  const [laptop, phone] = output.split('class="kpis phone-only"');
  assert.deepEqual([...laptop.matchAll(/<dt>([^<]+)</g)].map((match) => match[1]), ["Utama", "Dua", "Tiga", "Empat"]);
  assert.equal(laptop.match(/data-main="true"/g).length, 1); assert.equal(laptop.match(/class="info-button"/g).length, 1); assert.match(laptop, /class="kpi-about" hidden=""/);
  assert.match(laptop, /<small>\+5% dari November<\/small>/); assert.match(laptop, /<li>Lima|<li>Tambahan/);
  assert.deepEqual([...phone.matchAll(/kpi-label">([^<]+)</g)].map((match) => match[1]), ["Utama", "Dua"]); assert.match(phone, /<button type="button" aria-haspopup="dialog">/);
  assert.doesNotMatch(html(Kpis, { sets: [{ id: "b", name: "Tanpa penjelasan", figures: [figure("Utama")] }] }), /info-button/); assert.equal(html(Kpis, { sets: [] }), "");
});

test("every page with figures uses Kpis, and nothing else draws them", () => {
  for (const file of ["home/home-overview", "transactions/activity-summary", "assets/assets-manager", "credit/credit-overview", "investments/investment-manager", "planning/planning-manager", "insights/report/insights-report-view", "settings/activity-log-workspace"]) {
    assert.match(read(`src/components/${file}.tsx`), /<Kpis\b/, file);
  }
  for (const gone of ["home/home-figures", "insights/insights-carousel"]) assert.equal(fs.existsSync(new URL(`src/components/${gone}.tsx`, root)), false, gone);
});

test("built-in categories sharing a color never share an icon, and a mark always stands next to a name", () => {
  const looks = NUMBERS.map((number) => categoryLook(builtIn(number)));
  assert.equal(new Set(looks.map(([icon]) => icon)).size, NUMBERS.length, "ikon kategori bawaan harus berbeda semua");
  for (const [, tint] of looks) assert.ok(CATEGORY_TINTS.includes(tint));
  const own = "8d7f1c3a-0000-4000-8000-1234567890ab"; assert.equal(categoryLook(own)[1], categoryLook(own)[1]);
  assert.match(html(CategoryMark, { rootId: builtIn("001") }), /class="mark" data-tint="insights" aria-hidden="true"/);
  assert.doesNotMatch(html(CategoryMark, { rootId: null }), /data-tint/);
  // Subkategori memakai ikon kategori utamanya; transfer memakai ikon jenisnya.
  const same = (item) => html(ActivityMark, { item });
  assert.equal(same({ kind: "expense", categoryId: "anak", categoryRootId: builtIn("002") }), html(CategoryMark, { rootId: builtIn("002") }));
  assert.doesNotMatch(same({ kind: "transfer", categoryId: null, categoryRootId: null }), /data-tint/);
});

test("the category chart names every bar, so two categories of one color stay distinct", () => {
  const row = (number, name, spendingMinor) => ({ key: number, id: builtIn(number), name, archived: false, currency: "IDR", exponent: 0, spendingMinor });
  const rows = [row("002", "Transportasi", "300"), row("004", "Keuangan", "200"), row("109", "Bank", "100")];
  assert.equal(new Set(rows.map((item) => categoryLook(item.id)[1])).size, 1);
  const output = html(InsightsComposition, { rows, totalMinor: "650", currency: "IDR", exponent: 0 }), items = output.match(/<li>[\s\S]*?<\/li>/g);
  assert.equal(items.length, 4); for (const item of items) { assert.match(item, /class="mark"/); assert.match(item, /insight-category-name[^>]*>[^<]+</); assert.match(item, /<small>\d+%<\/small>/); }
  assert.match(output, /Biaya di luar belanja/);
});

test("a comparison always says what it is compared with", () => {
  const report = (startDay, endDayExclusive, before, beforeEnd, partial = false) => ({ period: { startDay, endDayExclusive, partial }, comparison: { period: { startDay: before, endDayExclusive: beforeEnd } } });
  const month = report("2026-12-01", "2027-01-01", "2026-11-01", "2026-12-01", true);
  assert.equal(comparisonName(month), "November"); assert.equal(comparisonName(report("2026-01-01", "2026-02-01", "2025-12-01", "2026-01-01")), "Desember 2025");
  assert.equal(comparisonName(report("2026-01-01", "2027-01-01", "2025-01-01", "2026-01-01")), "2025");
  assert.equal(changeText({ percentageChangeBps: "5234" }, month), "+52% dari November"); assert.equal(changeText({ percentageChangeBps: "-1000" }, month), "−10% dari November");
  assert.equal(changeText({ percentageChangeBps: null }, month), undefined); assert.equal(changeText(undefined, month), undefined);
  assert.equal(comparedWith(month), "Dibandingkan dengan November secara penuh; periode ini masih berjalan.");
  assert.match(periodText(month.period), /^1–31 Des/);
  assert.deepEqual([wholePercent(1n, 1000n), wholePercent(1n, 3n), wholePercent(0n, 5n), wholePercent(1n, 0n)], ["<1%", "33%", "0%", "0%"]);
});

test("the phone has one version, one button per row, and every list choice inside Filter", () => {
  const files = ["app-shell.tsx", "page-header.tsx", "page-menu.tsx", "folder-panel.tsx", "folder-preference.ts", "navigation.ts"].map((name) => read(`src/components/shared/layout/${name}`)).join("");
  assert.doesNotMatch(files + read("src/app/folder-panel.css") + read("src/app/page-header.css"), /full-version|full-only|compact-only|data-full|versi (lengkap|ringkas)/i);
  const row = { name: "li.list-row", text: "Kopi", height: 56, font: 14, radius: 0, taps: 2 }, select = { name: "select.", text: "Urutan", height: 36, font: 14, radius: 6 };
  const sample = (device, extra) => ({ device, buttons: [], fields: [], chips: [], heads: [], titles: [], rows: [], pairs: [], empties: [], bands: [], kpis: [], cut: [], money: [], tables: 0, ...extra });
  assert.match(standardProblems(sample("phone", { crowded: [row] }))[0], /punya 2 tombol di ponsel/); assert.match(standardProblems(sample("phone", { choices: [select] }))[0], /seharusnya di Filter/);
  assert.deepEqual(standardProblems(sample("mouse", { crowded: [row], choices: [select] })), []);
  assert.deepEqual(standardProblems(sample("phone", { fields: [{ ...select, select: true }] })), []); assert.match(standardProblems(sample("phone", { fields: [select] }))[0], /44\/16/);
});
