// Tombol Kembali menutup lapisan form, termasuk saat React Strict Mode memasang ulang komponennya.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";

const REACT = `data:text/javascript,${encodeURIComponent("export const useRef = (v) => globalThis.testHooks.useRef(v); export const useLayoutEffect = (run) => globalThis.testHooks.effects.push(run);")}`;
registerHooks({
  resolve: (specifier, context, next) => (specifier === "react" ? { url: REACT, shortCircuit: true } : next(specifier, context)),
  load(url, context, next) {
    if (!/\.ts$/.test(url)) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText };
  },
});

const events = new EventTarget(), entries = [{ page: "transaksi" }];
let at = 0;
// Jam buatan: urutannya sama seperti di browser, tetapi tidak bergantung pada kecepatan komputer.
const timers = new Map();
let now = 0, last = 0;
const setTimeout = (run, delay) => { timers.set(++last, { run, due: now + delay }); return last; };
const clearTimeout = (id) => timers.delete(id);
async function wait() {
  for (await null; timers.size; await null) {
    const [id, next] = [...timers].reduce((first, item) => (item[1].due < first[1].due ? item : first));
    timers.delete(id);
    now = next.due;
    next.run();
  }
}
globalThis.window = {
  location: { href: "/transactions" }, setTimeout, clearTimeout,
  addEventListener: (...args) => events.addEventListener(...args), removeEventListener: (...args) => events.removeEventListener(...args),
  history: {
    get state() { return entries[at]; },
    pushState(state) { entries.length = ++at; entries.push(state); },
    replaceState(state) { entries[at] = state; },
    go(steps) { setTimeout(() => { at += steps; events.dispatchEvent(new Event("popstate")); }, 0); },
    back() { this.go(-1); },
  },
};
const { useBackLayer: backLayer, restoreBackLayer } = await import("../src/components/shared/ui/use-back-layer.ts");

/** Memasang komponen seperti React: di Strict Mode efeknya dijalankan, dibersihkan, lalu dijalankan lagi dengan ref yang sama. */
function mount(onBack, strict) {
  const hooks = { effects: [], useRef: (current) => ({ current }) };
  globalThis.testHooks = hooks;
  backLayer(onBack);
  const run = () => hooks.effects.map((effect) => effect()).filter(Boolean);
  let cleanups = run();
  if (strict) { cleanups.forEach((clean) => clean()); cleanups = run(); }
  return () => cleanups.forEach((clean) => clean());
}

for (const strict of [false, true]) {
  const name = strict ? "Strict Mode" : "biasa";
  test(`${name}: lapisan tetap terbuka, Kembali menutupnya sekali, dan menutupnya sendiri membuang entrinya`, async () => {
    let backs = 0;
    const first = mount(() => { backs += 1; }, strict);
    await wait();
    assert.deepEqual([backs, at], [0, 1]);
    window.history.back();
    await wait();
    assert.deepEqual([backs, at], [1, 0]);
    first();
    const second = mount(() => { backs += 1; }, strict);
    await wait();
    second();
    await wait();
    assert.deepEqual([backs, at], [1, 0]);
  });

  test(`${name}: lapisan yang langsung menggantikan lapisan lain memakai entri yang sama`, async () => {
    const closed = [];
    const more = mount(() => closed.push("opsi"), strict);
    await wait();
    more();
    const charges = mount(() => closed.push("biaya"), strict);
    await wait();
    assert.deepEqual([closed, at], [[], 1]);
    window.history.back();
    await wait();
    assert.deepEqual([closed, at], [["biaya"], 0]);
    charges();
    await wait();
    assert.equal(at, 0);
  });

  test(`${name}: menutup lapisan atas tidak menutup lapisan di bawahnya`, async () => {
    const closed = [];
    const page = mount(() => closed.push("akun"), strict);
    await wait();
    // Penyegaran halaman menghapus isi state yang bukan milik router.
    window.history.replaceState({ page: "transaksi" });
    restoreBackLayer();
    const form = mount(() => closed.push("form"), strict);
    await wait();
    window.history.back();
    await wait();
    assert.deepEqual([closed, at], [["form"], 1]);
    form();
    const again = mount(() => closed.push("form lagi"), strict);
    await wait();
    again();
    await wait();
    assert.deepEqual([closed, at], [["form"], 1]);
    window.history.back();
    await wait();
    page();
    assert.deepEqual([closed, at], [["form", "akun"], 0]);
  });

  test(`${name}: kembali ke halaman yang lapisannya ditinggal terbuka tidak menambah ketukan Kembali`, async () => {
    const left = mount(() => undefined, strict);
    await wait();
    window.history.pushState({ page: "draft" });
    left();
    await wait();
    assert.equal(at, 2);
    window.history.back();
    await wait();
    const reopened = mount(() => undefined, strict);
    await wait();
    assert.equal(at, 1);
    reopened();
    await wait();
    assert.equal(at, 0);
  });

  test(`${name}: dua lapisan yang ditutup bersamaan membuang kedua entrinya`, async () => {
    const page = mount(() => undefined, strict);
    await wait();
    const sheet = mount(() => undefined, strict);
    await wait();
    assert.equal(at, 2);
    sheet();
    page();
    await wait();
    assert.equal(at, 0);
  });

  test(`${name}: lapisan yang dibuka saat entri lama masih dibuang tidak langsung tertutup`, async () => {
    const closed = [];
    const first = mount(() => closed.push("pertama"), strict);
    await wait();
    first();
    // Jeda singkat: `history.go()` sudah dipanggil, tetapi browser belum berpindah.
    const go = window.history.go;
    let second;
    window.history.go = function late(steps) { go.call(this, steps); second = mount(() => closed.push("kedua"), strict); };
    await wait();
    window.history.go = go;
    assert.deepEqual([closed, at], [[], 1]);
    second();
    await wait();
    assert.equal(at, 0);
  });
}
