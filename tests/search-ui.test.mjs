import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveSource } from "./source-resolver.mjs";

const stub = (code) => ({ shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(code)}` });
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "react" && /\/(use-activity-search\.ts|activity-page\.tsx|use-list-request\.ts)$/.test(context.parentURL ?? ""))
      return stub("export const useState=(...a)=>globalThis.searchHarness.state(...a);export const useEffect=(...a)=>globalThis.searchHarness.effect(...a);export const useCallback=(...a)=>globalThis.searchHarness.callback(...a);");
    if (specifier === "@/lib/finance/client") return stub("export const requestJson=(...a)=>globalThis.searchHarness.request(...a);");
    return next(resolveSource(specifier, context) ?? specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".tsx")) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText };
  },
});
const { useActivitySearch, SEARCH_DELAY_MS } = await import("../src/components/shared/layout/use-activity-search.ts");
const { useActivityPage } = await import("../src/components/activity-page.tsx");
const { ActivityTable } = await import("../src/components/transactions/activity-table.tsx");
const location = await import("../src/components/shared/list/use-search-location.ts");
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function harness(hook, args) {
  const slots = [], pending = [], requests = []; let cursor = 0, current = args;
  const same = (a, b) => a?.length === b?.length && a.every((value, i) => Object.is(value, b[i]));
  globalThis.searchHarness = {
    state(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof initial === "function" ? initial() : initial }; return [slots[i].value, (value) => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; }]; },
    effect(callback, deps) { const i = cursor++; if (!same(slots[i]?.deps, deps)) { const cleanup = slots[i]?.cleanup; slots[i] = { deps }; pending.push(() => { cleanup?.(); slots[i].cleanup = callback(); }); } },
    callback(callback, deps) { const i = cursor++; if (!same(slots[i]?.deps, deps)) slots[i] = { deps, value: callback }; return slots[i].value; },
    request(url, init) { return new Promise((resolve, reject) => requests.push({ url, body: init.body && JSON.parse(init.body), signal: init.signal, resolve, reject })); },
  };
  return { requests, render(next = current) { current = next; cursor = 0; const value = hook(...current); while (pending.length) pending.shift()(); return value; } };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("typing waits, cancels the previous request, and never shows results of an older word", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = harness(useActivitySearch, ["k", true]);
  assert.equal(h.render().status, "short");
  assert.equal(h.render(["ko", true]).status, "loading");
  t.mock.timers.tick(SEARCH_DELAY_MS - 1); h.render(["kop", true]); t.mock.timers.tick(SEARCH_DELAY_MS - 1);
  assert.equal(h.requests.length, 0);
  t.mock.timers.tick(1);
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].url, "/api/finance/search"); assert.deepEqual(h.requests[0].body, { query: "kop", limit: 6 });
  h.render(["kopi", true]); assert.equal(h.requests[0].signal.aborted, true);
  h.requests[0].resolve({ items: [{ id: "lama" }], total: 1 }); await tick();
  let state = h.render(); assert.equal(state.status, "loading"); assert.deepEqual(state.items, []);
  t.mock.timers.tick(SEARCH_DELAY_MS); h.requests[1].resolve({ items: [{ id: "baru" }], total: 48 }); await tick();
  state = h.render(); assert.equal(state.status, "ready"); assert.equal(state.total, 48); assert.deepEqual(state.items, [{ id: "baru" }]);
});

test("a failed search is an error with a working retry, not an empty result; a closed box sends nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = harness(useActivitySearch, ["kopi", false]);
  h.render(); t.mock.timers.tick(1000); assert.equal(h.requests.length, 0);
  h.render(["kopi", true]); t.mock.timers.tick(SEARCH_DELAY_MS); h.requests[0].reject(Error("Koneksi terputus.")); await tick();
  let state = h.render(); assert.equal(state.status, "error"); assert.equal(state.message, "Koneksi terputus.");
  state.retry(); assert.equal(h.render().status, "loading"); t.mock.timers.tick(SEARCH_DELAY_MS);
  h.requests[1].resolve({ items: [], total: 0 }); await tick(); state = h.render(); assert.equal(state.status, "ready"); assert.equal(state.total, 0);
});

test("the list sends the word in the body, follows filters and pages, and exposes the total", async () => {
  const initial = [{ id: "awal", occurredAt: "2026-10-09T00:00:00Z" }], h = harness(useActivityPage, [initial, "all", false, "desc", "occurred", "kopi 23.000"]);
  let state = h.render(); assert.equal(state.loading, true); assert.deepEqual(state.items, []);
  assert.equal(h.requests[0].url, "/api/finance/search"); assert.deepEqual(h.requests[0].body, { query: "kopi 23.000", history: false, direction: "desc", orderBy: "occurred" });
  const next = { at: "2026-10-09T00:00:00Z", id: "x" }; h.requests[0].resolve({ items: [{ id: "x" }], next, total: 51 }); await tick();
  state = h.render(); assert.equal(state.total, 51); state.next(); h.render(); assert.deepEqual(h.requests[1].body.after, next);
  h.render([initial, "expense", true, "asc", "created", "kopi 23.000"]);
  assert.deepEqual(h.requests[2].body, { query: "kopi 23.000", history: true, direction: "asc", orderBy: "created", kind: "expense" });
  h.render([initial, "all", false, "desc", "occurred", ""]); assert.equal(h.requests.length, 3);
});

test("the word lives after # only, survives special characters, and a second search on the page updates it", () => {
  for (const text of ["kopi 23.000", "100%_ & a=b #c + d", "o'brien \"x\""]) {
    assert.equal(location.searchFromHash(location.searchHash(text)), text);
    assert.equal(new URL(`/transactions${location.searchHash(text)}`, "http://local").search, "");
  }
  assert.equal(location.searchHash("  "), "");
  const calls = [], events = []; const here = { pathname: "/", search: "", hash: "" };
  globalThis.window = { location: here, history: { pushState: (_s, _t, href) => calls.push(["push", href]), replaceState: (_s, _t, href) => calls.push(["replace", href]) }, dispatchEvent: (event) => events.push(event.type) };
  try {
    location.showSearch("kopi", (href) => calls.push(["router", href]));
    Object.assign(here, { pathname: "/transactions", search: "?detail=1", hash: "#cari=kopi" });
    location.showSearch("teh", () => assert.fail("router tidak dipakai di halaman yang sama"));
    assert.equal(location.activityHref("7"), "/transactions?detail=7#cari=kopi");
    location.forgetDetail();
    assert.deepEqual(calls, [["router", "/transactions#cari=kopi"], ["push", "/transactions#cari=teh"], ["replace", "/transactions#cari=kopi"]]);
    assert.equal(events.length, 1);
  } finally { delete globalThis.window; }
});

test("rows are grouped by day only when they are ordered by day, and money coming in is marked", () => {
  const at = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const row = (id, kind, days, extra) => ({ id, kind, status: "posted", baseAmountMinor: "1000", currency: "IDR", exponent: 0, charges: [], note: `Catatan ${id}`, occurredAt: at(days), sourceName: "Bank", ...extra });
  const items = [row("a", "expense", 0), row("b", "refund", 0), row("c", "transfer", 1, { destinationName: "Dompet", charges: [{ amountMinor: "50" }] }), row("d", "income", 400)];
  const show = (byDay) => renderToStaticMarkup(React.createElement(ActivityTable, { items, byDay, loading: false, pageNumber: 1, hasNext: true, onPrevious() {}, onNext() {}, onOpenDetails() {} })).replaceAll("\u00a0", " ").replace(/<\/?(?:span|wbr)[^>]*>/g, "");
  const grouped = show(true), flat = show(false);
  for (const day of ["Hari ini", "Kemarin"]) { assert.equal(grouped.split(`>${day}<`).length - 1, 2, day); assert.ok(!flat.includes(`>${day}<`)); }
  assert.equal(grouped.split(/>\+Rp1\.000</).length - 1, 4, "refund dan pemasukan"); assert.match(grouped, />−Rp1\.000</); assert.match(grouped, />Rp1\.050</);
  assert.match(grouped, /termasuk admin Rp50/); assert.match(grouped, />Bank → Dompet</); assert.doesNotMatch(grouped, />Pengeluaran</); assert.match(grouped, /Halaman 1/);
});

test("voided and corrected rows show their status in the table and in the phone list", () => {
  const row = (id, status) => ({ id, kind: "expense", status, baseAmountMinor: "1000", currency: "IDR", exponent: 0, charges: [], note: id, occurredAt: "2026-10-09T00:00:00Z", sourceName: "Bank" });
  const html = renderToStaticMarkup(React.createElement(ActivityTable, { items: [row("a", "voided"), row("b", "superseded"), row("c", "posted")], loading: false, pageNumber: 1, hasNext: false, onPrevious() {}, onNext() {}, onOpenDetails() {} }));
  for (const label of ["Dibatalkan", "Diubah"]) assert.equal(html.split(label).length - 1, 2, label);
});

test("controls that only cover the loaded page say so", () => {
  const view = read("src/components/transactions/transactions-view.tsx") + read("src/components/transactions/activity-filters.tsx");
  for (const text of ["Akun di halaman ini", "hanya disaring di halaman ini.", "(di halaman ini)", "Nominal di halaman ini", "Ekspor halaman ini"]) assert.ok(view.includes(text), text);
  assert.doesNotMatch(view, /Ekspor \.CSV/);
});
