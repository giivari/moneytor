// Mode privasi (T11): nominal tertutup sebelum halaman digambar, termasuk di atribut, dan setiap halaman memberi tanda siap.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COVER_SKELETON_DELAY_MS, MASKED_ATTRIBUTES, PRIVACY_SCRIPT, PRIVACY_STORAGE_KEY, markPageReady, maskAmounts, syncPrivacy } from "../src/components/shared/layout/privacy-mask.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

function fakeRoot() {
  const attributes = new Map();
  return { attributes, setAttribute: (k, v) => attributes.set(k, v), removeAttribute: (k) => attributes.delete(k), hasAttribute: (k) => attributes.has(k) };
}

test("amounts are masked with their sign, currency and compact suffix; other numbers are not", () => {
  for (const [input, expected] of [
    ["Rp15.000", "Rp••••••"], ["−Rp1.250.000", "−Rp••••••"], ["+USD 1.250,50", "+USD ••••••"],
    ["Rp15 jt", "Rp••••••"], ["Rp1,5 M", "Rp••••••"], ["+Rp200 rb", "+Rp••••••"], ["Rp5.000 Mei", "Rp•••••• Mei"],
    ["masuk Rp10.000 dan keluar Rp2.000", "masuk Rp•••••• dan keluar Rp••••••"],
    ["54 transaksi", "54 transaksi"], ["2.500,5", "2.500,5"], ["25 Des 2026", "25 Des 2026"], ["BCA 1234", "BCA 1234"],
  ]) assert.equal(maskAmounts(input), expected);
  assert.equal(maskAmounts(maskAmounts("Rp15.000")), "Rp••••••");
  for (const name of ["title", "aria-label", "aria-valuetext"]) assert.ok(MASKED_ATTRIBUTES.includes(name), name);
});

test("the head script covers the page only when hiding is on, and adds the skeleton after the delay", () => {
  const run = (stored) => {
    const root = fakeRoot(), timers = [];
    new Function("localStorage", "document", "setTimeout", PRIVACY_SCRIPT)(
      { getItem: (key) => (key === PRIVACY_STORAGE_KEY ? stored : null) }, { documentElement: root }, (fn, ms) => timers.push([fn, ms]));
    return { root, timers };
  };
  const on = run("1");
  assert.equal(on.root.attributes.get("data-privacy"), "hidden");
  assert.equal(on.root.attributes.get("data-privacy-cover"), "on");
  assert.equal(on.timers[0][1], COVER_SKELETON_DELAY_MS);
  on.timers[0][0]();
  assert.equal(on.root.attributes.get("data-privacy-cover"), "slow");
  const opened = run("1");
  opened.root.removeAttribute("data-privacy-cover"); opened.timers[0][0]();
  assert.equal(opened.root.attributes.has("data-privacy-cover"), false);
  const off = run(null);
  assert.equal(off.root.attributes.size + off.timers.length, 0);
  assert.match(read("src/app/layout.tsx"), /<head><script dangerouslySetInnerHTML=\{\{ __html: `\$\{THEME_SCRIPT\};\$\{FOLDER_SCRIPT\};\$\{PRIVACY_SCRIPT\}` \}\}/);
});

test("nothing in the page changes before it is ready; then it is masked before the cover opens", () => {
  const root = fakeRoot();
  const main = { tagName: "P", closest: (selector) => (selector.includes("#main-content") ? {} : null) };
  const seen = [];
  let value = "Rp15.000";
  const text = { nodeType: 3, parentElement: main, get nodeValue() { return value; }, set nodeValue(next) { value = next; seen.push([next, root.hasAttribute("data-privacy-cover")]); } };
  class FakeElement { nodeType = 1; tagName = "BODY"; getAttribute() { return null; } querySelectorAll() { return []; } }
  const store = new Map([[PRIVACY_STORAGE_KEY, "1"]]);
  const globals = {
    Element: FakeElement, Node: { TEXT_NODE: 3 }, NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    window: { localStorage: { getItem: (key) => store.get(key) ?? null } },
    document: { documentElement: root, body: new FakeElement(), createTreeWalker: () => { const queue = [text]; return { nextNode: () => queue.shift() ?? null }; } },
  };
  Object.assign(globalThis, globals);
  try {
    root.setAttribute("data-privacy-cover", "on");
    syncPrivacy();
    assert.equal(value, "Rp15.000"); assert.equal(root.attributes.get("data-privacy-cover"), "on");
    markPageReady();
    assert.deepEqual(seen, [["Rp••••••", true]]);
    assert.equal(root.hasAttribute("data-privacy-cover"), false);
    store.clear(); syncPrivacy();
    assert.equal(value, "Rp15.000"); assert.equal(root.hasAttribute("data-privacy"), false);
  } finally { for (const name of Object.keys(globals)) delete globalThis[name]; }
});

test("every page inside the app shell reports when it is ready", () => {
  const pages = fs.readdirSync(path.join(ROOT, "src/app"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/"))
    .filter((file) => /(^|\/)page\.tsx$/.test(file) && !/^(unlock|recover|enroll|lock)\//.test(file));
  assert.ok(pages.length >= 17);
  for (const file of pages) {
    const source = read(`src/app/${file}`).split("export default")[1];
    // Tiga halaman sinkronisasi memakai isi yang sama dari sync-page.tsx.
    const body = /return syncPage\(/.test(source) ? read("src/app/transactions/sync/sync-page.tsx").split("export async function syncPage")[1] : source;
    // Penanda harus elemen pertama, supaya penutup terbuka sebelum efek komponen lain berjalan.
    assert.match(body, /return \(?\s*<(>|div className="page[^>]*>)\s*<PageReady \/>/, `${file}: tambahkan <PageReady />`);
  }
});

test("the cover hides content without removing its height, and keeps the skeleton free of numbers", () => {
  const css = read("src/app/onboarding.css");
  assert.match(css, /html\[data-privacy-cover\] \.main-content > :not\(\.route-loading\) \{ visibility: hidden; \}/);
  assert.match(css, /html\[data-privacy-cover="slow"\] \.main-content > \.privacy-cover \{[^}]*position: absolute/);
  const cover = read("src/components/shared/layout/route-loading.tsx");
  assert.doesNotMatch(cover.slice(cover.indexOf("function LoadingBlocks")), /Rp|Amount/);
});
