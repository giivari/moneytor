// Mengukur letak kepala halaman di semua tampilan: npm run test:layout [-- --shots=<folder> --only=<alamat>,...]
// Butuh `npm run build` terbaru, Docker (database contoh lokal), dan Chrome. Dijalankan di lokal sebelum push, bukan di CI.
// Hanya 127.0.0.1. Satu sesi sementara dibuat di database contoh dan dihapus lagi di akhir.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { activeArea, folders } from "../src/components/shared/layout/navigation.ts";
import { catalogSections } from "../src/lib/settings/catalog-sections.ts";
import { assertLocal, cleanEnvironment } from "./test-db-all.mjs";
import { measureContrast, measureStandard, measureTouch, standardProblems } from "./ui-standard.mjs";

const root = new URL("../", import.meta.url);
const SAMPLE_DATABASE = "moneytor_ui_audit";
/** Semua halaman yang wajib diukur. Halaman yang hilang dari daftar tampilan membuat tes ini gagal, bukan terlewat. */
export const REQUIRED_PAGES = ["/", "/?view=rincian",
  "/transactions", "/transactions/automation", "/transactions/automation/new", "/transactions/imports", "/transactions/sync", "/transactions/balance",
  "/assets", "/assets?view=biaya", "/credit", "/credit?view=cicilan", "/credit?view=piutang",
  "/assets/investments", "/assets/investments?view=riwayat", "/assets/investments?view=instrumen",
  "/planning", "/planning?view=cadangan", "/planning?view=tagihan", "/insights", "/insights?view=arus-kas", "/insights?view=rincian",
  "/settings", "/settings/sync", "/settings/data", "/settings/activity-log",
  ...["categories", "charges", "asset-types", "asset-groups", "providers", "networks", "instrument-types"].map((name) => `/settings/catalogs/${name}`),
  ...["passkeys", "pin", "recovery", "sessions"].map((name) => `/settings/security/${name}`)];
/** Halaman sebelum masuk, dan layar kunci (diukur dengan sesi terkunci): tanpa kepala halaman dan tanpa Catat, jadi hanya elemen, warna, dan tombol utamanya yang diukur. */
export const AUTH_PAGES = { "/unlock": "Keuangan Anda terkunci", "/recover": "Pulihkan akses", "/enroll": "Siapkan passkey", "/lock": "Layar terkunci" };
/** Pilihan di dalam halaman yang isinya berbeda; yang pertama sudah terbuka sendiri. */
const TABS = { "/insights?view=arus-kas": ["Pola hari", "Rasio"] };
/** Kartu yang sendirian harus mengisi barisnya: ruang kosong di sampingnya paling banyak sepertiga lebar isi. */
const LONE_FREE = 1 / 3;
/** Lebar dan tinggi layar yang diuji. 844x390 adalah ponsel yang diputar. */
const SCREENS = [[360, 740], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768], [1536, 826], [1920, 1080], [2560, 1440]].map(([width, height]) => ({ width, height, name: `${width}x${height}`, phone: width <= 767 || (width <= 959 && height <= 500) }));
const PANEL_FROM = 1280, FOLDER_WIDTH = 200, BROWSERS = 4, TOLERANCE = 0.6;
const SHOT_SCREENS = ["1536x826", "390x844"];
/** Satu-satunya layar yang tombol utamanya bukan Catat: form penuh. Impor yang sudah berisi file dijaga tests/command-bar.test.mjs. */
const FULL_FORM = /^\/transactions\/automation\/(new$|[^/]+\/edit)/;

/** Standar elemen (docs/FRONTEND.md) diukur di ponsel, tablet, dan laptop, juga di form yang dibuka tombol ini. */
const DEVICES = { "360x740": "phone", "390x844": "phone", "844x390": "phone", "768x1024": "touch", "1366x768": "mouse" };
const FORM_SCREENS = ["390x844", "768x1024", "1366x768"];
const FORMS = { "/": "Catat", "/assets": "Tambah akun", "/credit": "Tambah Kredit / PayLater", "/assets/investments": "Catat beli / jual", "/planning": "Tambah batas", "/transactions/sync": "Tempel email" };

/** Tidak ditawarkan di ponsel; bila alamatnya dibuka langsung, tombol per barisnya tetap seperti di laptop. */
const LAPTOP_ONLY = new Set(Object.values(folders).flatMap((folder) => folder.views).filter((view) => view.laptop).map((view) => view.href));
const CONTRAST_SCREENS = ["390x844", "1366x768"];
let shotsDark = false;

/** Setiap tampilan hanya boleh dimiliki satu modul, dan rail harus menandai modul yang sama dengan panelnya. */
export function ownershipProblems(registry = folders, areaOf = activeArea) {
  const problems = [], owner = new Map();
  for (const [area, folder] of Object.entries(registry)) for (const { href } of folder.views) {
    if (owner.has(href)) problems.push(`${href} terdaftar di ${owner.get(href)} dan ${area}`);
    owner.set(href, area);
    const marked = areaOf(href.split("?")[0]);
    if (marked !== area) problems.push(`${href} ada di panel ${area}, tetapi rail menandai ${marked}`);
  }
  return problems;
}

/** Berjalan di halaman. Semua angka dalam px; `nav` adalah tepi kanan rail, `sides` jarak kosong di kiri dan kanan isi. */
function measurePage() {
  const visible = (element) => element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().width > 0;
  const all = (selector, from = document) => [...from.querySelectorAll(selector)].filter(visible);
  const round = (value) => Math.round(value * 10) / 10;
  const main = document.querySelector("#main-content"), page = main.querySelector(".page");
  const box = (element) => { const rect = element.getBoundingClientRect(); return { left: round(rect.left), top: round(rect.top), right: round(rect.right), height: round(rect.height) }; };
  const nav = Math.max(0, ...all(".app-rail").map((element) => box(element).right));
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.background = "var(--primary)";
  const primary = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const isDark = (element) => [element, ...element.querySelectorAll(".dock-add-glyph")].some((item) => getComputedStyle(item).backgroundColor === primary);
  const flatten = (element) => [...element.children].flatMap((child) => (getComputedStyle(child).display === "contents" ? flatten(child) : [child]));
  const content = flatten(page).filter((child) => visible(child) && !child.closest(".page-header, .command-bar, .folder-row, dialog") && child.tagName !== "HEADER");
  const scrolls = (element) => { for (let node = element.parentElement; node && node !== main; node = node.parentElement) if (getComputedStyle(node).overflowX !== "visible") return true; return false; };
  const ids = [...document.querySelectorAll("[id]")].filter((element) => !element.closest("svg")).map((element) => element.id);
  const edge = main.getBoundingClientRect().right;
  /** Kartu yang tidak punya tetangga: bagian lebar isi yang kosong di sampingnya, diukur setinggi kartu itu. */
  function loneCards(blocks) {
    if (!blocks.length) return [];
    const from = Math.min(...blocks.map((block) => block.getBoundingClientRect().left)), to = Math.max(...blocks.map((block) => block.getBoundingClientRect().right));
    const CARD = ".ui-card, .surface, .insight-panel, .settings-detail-surface, .security-group, .mutasi-list, .assets-group, .sync-draft-list, .balance-list";
    const cards = all(CARD, page).filter((card) => !card.parentElement.closest(CARD) && !card.closest("dialog"));
    const others = [...cards, ...all("p, h2, h3, form, button, table", page).filter((item) => !item.closest(CARD) && !item.closest(".page-header, .folder-panel, dialog"))];
    return cards.flatMap((card) => {
      const rect = card.getBoundingClientRect(), near = others.map((item) => item.getBoundingClientRect()).filter((item) => Math.min(item.bottom, rect.bottom) - Math.max(item.top, rect.top) > 8).sort((a, b) => a.left - b.left);
      let end = from, free = 0;
      for (const item of near) { free += Math.max(0, item.left - end); end = Math.max(end, item.right); }
      free += Math.max(0, to - end);
      return [{ name: `${card.tagName.toLowerCase()}.${[...card.classList].slice(0, 2).join(".")}`, text: card.innerText.trim().replace(/\s+/g, " ").slice(0, 28), free: Math.round(free), share: free / (to - from) }];
    });
  }
  return {
    nav, main: box(main).left,
    titles: all("h1", main).map((h1) => { const style = getComputedStyle(h1); return { ...box(h1), text: h1.innerText, size: style.fontSize, weight: style.fontWeight, cut: h1.scrollWidth > h1.clientWidth + 1, lines: Math.round(h1.getBoundingClientRect().height / parseFloat(style.lineHeight) || 1) }; }),
    rows: all(".folder-row", main).map(box),
    filter: !!all(".folder-row-end > *", main).length,
    menu: all(".folder-menu").map(box),
    panel: all(".folder-panel").map(box),
    openMenu: document.querySelector(".folder-menu")?.ariaExpanded === "true",
    content: content.length ? Math.min(...content.map((child) => box(child).left)) : null,
    sides: content.length ? [Math.min(...content.map((child) => box(child).left)) - box(main).left, box(main).right - Math.max(...content.map((child) => box(child).right))].map(round) : null,
    quickAdd: all("[data-tour=quick-add]").map((button) => ({ ...box(button), dark: isDark(button) })),
    more: all(".command-more > button", main).map(box),
    dark: all("button, a, summary, input[type=submit]").filter((element) => !element.closest("dialog, .inspector") && isDark(element)).map((element) => element.innerText.trim() || element.ariaLabel),
    scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    lone: loneCards(content),
    clipped: all("*", main).filter((element) => element.getBoundingClientRect().right > edge + 1 && !scrolls(element)).slice(0, 3).map((element) => `${element.tagName.toLowerCase()}.${String(element.className).split(" ")[0]}`),
    duplicateIds: [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))],
  };
}

/** Aturan yang berlaku di satu halaman, lalu perbandingan antarhalaman di lebar yang sama. */
export function findProblems(samples) {
  const problems = [];
  const report = (sample, text) => problems.push({ page: sample.tab ? `${sample.page} (${sample.tab})` : sample.page, at: `${sample.screen} ${sample.menuState}`, theme: sample.theme, text });
  for (const sample of samples) {
    for (const text of sample.standard ?? []) report(sample, text);
    const phone = sample.phone, title = sample.titles[0], form = FULL_FORM.test(sample.page);
    if (sample.titles.length !== 1) report(sample, `h1 yang aktif ${sample.titles.length}, seharusnya 1`);
    if (title && (title.size !== "20px" || title.weight !== "600")) report(sample, `gaya judul ${title.size}/${title.weight}`);
    if (title && (title.lines > 1 || title.cut)) report(sample, `judul "${title.text}" ${title.cut ? "terpotong" : "turun baris"}`);
    if (Math.abs(sample.main - sample.nav) > TOLERANCE) report(sample, `ruang kosong ${sample.main - sample.nav}px di samping navigasi`);
    const docked = sample.menuState === "terbuka" ? FOLDER_WIDTH : 0;
    if (sample.sides && Math.abs(sample.sides[0] - docked - sample.sides[1]) > TOLERANCE) report(sample, `jarak kiri isi ${sample.sides[0] - docked}px, kanan ${sample.sides[1]}px`);
    if (sample.scrollX > 0) report(sample, `scroll horizontal ${sample.scrollX}px`);
    if (sample.clipped.length) report(sample, `isi melewati tepi kanan: ${sample.clipped.join(", ")}`);
    if (!phone) for (const card of sample.lone ?? []) if (card.share > LONE_FREE) report(sample, `kartu sendirian "${card.text}" (${card.name}) menyisakan ruang kosong ${card.free}px, lebih dari sepertiga lebar`);
    if (sample.duplicateIds.length) report(sample, `id ganda: ${sample.duplicateIds.join(", ")}`);
    const area = folders[activeArea(sample.page.split("?")[0])], shown = sample.menuState !== "tertutup", bar = sample.menu[0];
    if (sample.menu.length !== (phone ? 0 : 1)) report(sample, `tombol ☰ terlihat ${sample.menu.length}`);
    if (sample.panel.length !== (shown && !phone ? 1 : 0)) report(sample, `submenu terlihat ${sample.panel.length}, seharusnya ${shown && !phone ? 1 : 0}`);
    if (!phone && sample.openMenu !== shown) report(sample, "aria-expanded ☰ tidak sesuai");
    if (sample.panel[0] && bar && sample.panel[0].top < bar.top + bar.height) report(sample, "submenu menutupi baris judul");
    if (sample.rows.length !== (phone && area?.home !== sample.page && (sample.filter || (area?.views ?? []).filter((view) => !view.laptop || view.href === sample.page).length > 1 || area?.home) ? 1 : 0)) report(sample, `baris pilihan terlihat ${sample.rows.length}`);
    // Form penuh di laptop hanya punya tombol simpannya sendiri; di ponsel Catat tetap ada di bilah bawah.
    if (sample.quickAdd.length !== (form && !phone ? 0 : 1)) report(sample, `tombol Catat terlihat ${sample.quickAdd.length}`);
    else if (!form && !sample.quickAdd[0]?.dark) report(sample, "tombol Catat tidak gelap");
    const dark = sample.dark.length - (form && phone ? 1 : 0);
    if (dark !== 1) report(sample, `tombol gelap ${sample.dark.length}: ${sample.dark.join(", ") || "tidak ada"}`);
  }
  const compare = (label, groupOf, valueOf) => {
    const groups = Map.groupBy(samples.filter((sample) => valueOf(sample) !== undefined && valueOf(sample) !== null), groupOf);
    for (const group of groups.values()) {
      const count = Map.groupBy(group, valueOf), expected = [...count].sort((a, b) => b[1].length - a[1].length)[0][0];
      for (const sample of group) if (Math.abs(valueOf(sample) - expected) > TOLERANCE) report(sample, `${label} ${valueOf(sample)}, halaman lain ${expected}`);
    }
  };
  const size = (sample) => (sample.phone ? sample.screen : "laptop"), width = (sample) => sample.screen;
  compare("posisi y judul", size, (sample) => sample.titles[0]?.top);
  compare("posisi x judul dari navigasi", width, (sample) => sample.titles[0] && Math.round((sample.titles[0].left - sample.nav) * 10) / 10);
  // Di ponsel daftar membentang dari tepi ke tepi (0) atau isinya berjarak 16px.
  for (const sample of samples) if (sample.phone && sample.sides && ![0, 16].includes(sample.sides[1])) report(sample, `jarak tepi isi ${sample.sides[1]}px, seharusnya 0 atau 16`);
  compare("jarak tepi isi", (sample) => `${sample.screen} ${sample.menuState}`, (sample) => (sample.phone ? undefined : sample.sides?.[1]));
  compare("posisi x ☰", width, (sample) => sample.menu[0]?.left);
  compare("posisi y ☰", width, (sample) => sample.menu[0]?.top);
  compare("posisi y baris pilihan", size, (sample) => sample.rows[0]?.top);
  compare("tinggi baris pilihan", size, (sample) => sample.rows[0]?.height);
  compare("posisi x Catat", width, (sample) => sample.quickAdd[0]?.left);
  compare("posisi y Catat", width, (sample) => sample.quickAdd[0]?.top);
  compare('posisi x "⋯"', width, (sample) => sample.more[0]?.left);
  compare('posisi y "⋯"', width, (sample) => sample.more[0]?.top);
  return problems;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, limitMs) {
  for (const started = Date.now(); Date.now() - started < limitMs; await sleep(50)) {
    const value = await Promise.resolve().then(check).catch(() => null);
    if (value) return value;
  }
  throw new Error(`Batas waktu habis: ${what}.`);
}

const freePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

function newestChange(folder) {
  return Math.max(...readdirSync(folder, { withFileTypes: true }).map((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? newestChange(path) : statSync(path).mtimeMs;
  }));
}

function checkBuild() {
  const build = fileURLToPath(new URL(".next/BUILD_ID", root));
  if (!existsSync(build) || newestChange(fileURLToPath(new URL("src", root))) > statSync(build).mtimeMs) throw new Error("Build belum ada atau lebih lama dari src/. Jalankan npm run build dulu.");
}

function chromePath() {
  const bases = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
  const found = [process.env.CHROME_PATH, ...bases.map((base) => join(base, "Google/Chrome/Application/chrome.exe")),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((path) => path && existsSync(path));
  if (!found) throw new Error("Chrome tidak ditemukan. Isi CHROME_PATH.");
  return found;
}

function sampleDatabaseUrl(database) {
  const file = new URL(".env.local", root);
  const raw = existsSync(file) ? readFileSync(file, "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1].replace(/["'\r]/g, "").trim() : undefined;
  if (!raw) throw new Error("DATABASE_URL lokal tidak ada di .env.local.");
  const url = assertLocal(raw, "55433");
  url.pathname = `/${database}`;
  return url.href;
}

async function openSession(client) {
  const token = randomBytes(32).toString("base64url"), hash = createHash("sha256").update(token).digest("hex");
  const added = await client.query("INSERT INTO owner_sessions(token_hash,credential_id,expires_at) SELECT $1,id,now()+interval '1 hour' FROM webauthn_credentials WHERE revoked_at IS NULL LIMIT 1", [hash]);
  if (!added.rowCount) throw new Error(`Database ${SAMPLE_DATABASE} belum punya passkey contoh.`);
  return { token, close: () => client.query("DELETE FROM owner_sessions WHERE token_hash=$1", [hash]) };
}

async function connect(address) {
  const socket = new WebSocket(address), waiting = new Map();
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data), entry = waiting.get(message.id);
    if (!entry) return;
    waiting.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
  };
  let last = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++last, timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} tidak dijawab Chrome.`)); }, 20_000);
    waiting.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
  return send;
}

/** Satu Chrome per jalur: tab di belakang tidak digambar Chrome, dan halaman yang dikirim bertahap tidak pernah selesai di sana. */
async function openBrowser(path, cleanup) {
  const profile = mkdtempSync(join(tmpdir(), "moneytor-layout-")), portFile = join(profile, "DevToolsActivePort");
  const browser = spawn(path, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-features=OptimizationGuideModelDownloading,OptimizationHints,OptimizationHintsFetching,OptimizationTargetPrediction", "about:blank"], { stdio: "ignore" });
  const exited = new Promise((resolve) => browser.once("exit", resolve));
  let send;
  // Ditutup lewat Chrome sendiri: kalau dimatikan paksa, anak prosesnya tertinggal dan masih memegang folder profil.
  cleanup.unshift(async () => {
    if (send) send("Browser.close").catch(() => {});
    if (!send || !await Promise.race([exited.then(() => true), sleep(5_000)])) browser.kill();
    for (let left = 40; left && existsSync(profile); left--) { try { rmSync(profile, { recursive: true, force: true }); } catch (error) { if (left === 1) throw error; await sleep(250); } }
  });
  const debugPort = await until("Chrome siap", () => existsSync(portFile) && Number(readFileSync(portFile, "utf8").split("\n")[0]), 20_000);
  const target = await until("tab Chrome", async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((item) => item.type === "page"), 10_000);
  send = await connect(target.webSocketDebuggerUrl);
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "Skrip pengukur gagal.");
    return result.value;
  };
  return { send, run, resize: async ({ width, height, phone }) => {
    const touch = phone || width < 1024;
    await send("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
  } };
}

const SETTLE = "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 40))))";
const READY = "document.readyState === 'complete' && !!document.querySelector('#main-content .page h1') && !document.querySelector('.page.route-loading, .automation-editor .finance-options-status') && !document.documentElement.hasAttribute('data-privacy-cover')";

async function measureView(tab, base, page, shots, forms) {
  await tab.resize(SCREENS[1]);
  let state;
  const load = async () => {
    await tab.send("Page.navigate", { url: base + page });
    await until("memuat halaman", async () => (state = await tab.run(`({ ready: location.pathname + location.search === ${JSON.stringify(page)} && ${READY}, address: location.href, text: document.body?.innerText.slice(0, 120) })`)).ready, 20_000);
  };
  // Halaman pertama di Chrome yang baru dibuka kadang tidak selesai digambar; satu kali ulang. Halaman yang memang rusak tetap gagal.
  await load().catch(load).catch((error) => { throw new Error(`${error.message} ${JSON.stringify(state)}`); });
  // Tanpa transisi, supaya warna tidak terbaca di tengah pergantian tema.
  await tab.run("document.activeElement?.blur(); document.head.appendChild(document.createElement('style')).textContent = '*, ::before, ::after { transition: none !important; animation: none !important }'");
  await sleep(250);
  const standard = async (screen) => [...standardProblems({ device: DEVICES[screen.name], laptopOnly: LAPTOP_ONLY.has(page), ...await tab.run(`(${measureStandard})()`) }), ...(screen.phone ? await tab.run(`(${measureTouch})()`) : [])];
  const samples = [];
  const capture = async (name) => { const { data } = await tab.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(shots, `${name}${page.replace(/[^a-z]+/gi, "_").slice(0, 60) || "_"}.png`), Buffer.from(data, "base64")); };
  for (const screen of SCREENS) {
    const { width, phone } = screen;
    await tab.resize(screen);
    // Di layar lebar pilihannya diingat di <html>; laci tablet dibuka lewat ☰ dan ditutup dengan Esc.
    const states = width >= PANEL_FROM ? ["terbuka", "tertutup"] : phone ? ["tertutup"] : ["laci", "tertutup"];
    for (const menuState of states) for (const theme of ["light", "dark"]) {
      if (theme === "light" && width < PANEL_FROM && !phone) await tab.run(menuState === "laci" ? "document.querySelector('.folder-menu').click()" : "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
      await tab.run(`document.documentElement.toggleAttribute("data-folder-panel", false);${width >= PANEL_FROM && menuState === "tertutup" ? 'document.documentElement.setAttribute("data-folder-panel", "collapsed");' : ""}document.documentElement.setAttribute("data-theme", "${theme}");scrollTo({ top: 0, behavior: "instant" });${SETTLE}`);
      const layout = await tab.run(`(${measurePage})()`);
      // Gambar diambil sebelum area sentuh diukur, karena pengukuran itu menggulir halaman.
      if (shots && (theme === "light" || shotsDark) && menuState === states[0] && SHOT_SCREENS.includes(screen.name)) {
        await capture(`${width}${theme === "dark" ? "-gelap" : ""}`);
      }
      const checked = [...(DEVICES[screen.name] && theme === "light" && menuState === "tertutup" ? await standard(screen) : []), ...(CONTRAST_SCREENS.includes(screen.name) && menuState === "tertutup" ? await tab.run(`(${measureContrast})()`) : [])];
      samples.push({ page, screen: screen.name, width, phone, menuState, theme, ...layout, standard: checked });
    }
  }
  // Tanpa akun, Arus kas hanya menampilkan satu kalimat; di database contoh pilihannya wajib ada.
  const bare = !forms && await tab.run(`!document.querySelector("#main-content [role=tablist]")`);
  for (const name of bare ? [] : TABS[page] ?? []) for (const screen of SCREENS) {
    await tab.resize(screen);
    const button = `[...document.querySelectorAll("#main-content button")].find((item) => item.checkVisibility() && item.innerText.trim() === ${JSON.stringify(name)})`;
    await tab.run(`document.documentElement.toggleAttribute("data-folder-panel", false);document.documentElement.setAttribute("data-theme", "light");${button}.click();scrollTo({ top: 0, behavior: "instant" });${SETTLE}`);
    for (const theme of ["light", "dark"]) {
      await tab.run(`document.documentElement.setAttribute("data-theme", "${theme}");${SETTLE}`);
      if (shots && theme === "light" && SHOT_SCREENS.includes(screen.name)) await capture(`${screen.width}-${name.toLowerCase().replace(" ", "-")}`);
      samples.push({ page, tab: name, screen: screen.name, width: screen.width, phone: screen.phone, menuState: screen.width >= PANEL_FROM ? "terbuka" : "tertutup", theme, ...await tab.run(`(${measurePage})()`),
        standard: [...(theme === "light" && DEVICES[screen.name] ? await standard(screen) : []), ...(CONTRAST_SCREENS.includes(screen.name) ? await tab.run(`(${measureContrast})()`) : [])] });
    }
  }
  // Form dan isiannya sama di database mana pun, dan sebagian memang tidak bisa dibuka saat kosong; cukup diukur di database contoh.
  if (FORMS[page] && forms) for (const screen of SCREENS.filter((item) => FORM_SCREENS.includes(item.name))) {
    await tab.resize(screen);
    await load();
    // Di ponsel tindakan yang jarang dipakai ada di "⋯".
    if (screen.phone && page !== "/") await tab.run(`document.querySelector('[aria-label="Menu halaman"]').click()`).then(() => sleep(250));
    const open = `[...document.querySelectorAll("button")].find((button) => button.checkVisibility() && button.innerText.trim() === ${JSON.stringify(FORMS[page])})`;
    await until(`form ${FORMS[page]}`, () => tab.run(`!!document.querySelector("dialog[open]:not(:has(.page-menu)), .sync-paste-box") || (${open}?.click(), false)`), 10_000);
    await sleep(400);
    samples.find((sample) => sample.screen === screen.name).standard.push(...[...await standard(screen), ...await tab.run(`(${measureContrast})()`)].map((text) => `form ${FORMS[page]}: ${text}`));
  }
  return samples;
}

/** Berjalan di halaman masuk. */
function measureAuth() {
  const card = document.querySelector(".auth-card"), h1 = [...document.querySelectorAll("h1")], style = getComputedStyle(h1[0]), rect = card.getBoundingClientRect(), buttons = [...card.querySelectorAll("button")];
  const problems = [], say = (text, wrong) => { if (wrong) problems.push(text); };
  say(`h1 ${h1.length}, gaya judul ${style.fontSize}/${style.fontWeight}`, h1.length !== 1 || style.fontSize !== "20px" || style.fontWeight !== "600");
  say(`tombol utama ${buttons.length}`, buttons.length !== 1 || !buttons[0].matches(location.pathname === "/lock" ? ".finance-secondary" : ".button-primary"));
  say("isi melewati tepi layar", document.documentElement.scrollWidth > innerWidth || rect.left < 0 || rect.right > innerWidth);
  say("kartu tidak di tengah", Math.abs(rect.left + rect.right - document.documentElement.clientWidth) > 2);
  return problems;
}

async function measureAuthPage(tab, base, page, shots) {
  const errors = [];
  await tab.resize(SCREENS[1]);
  await tab.send("Page.navigate", { url: base + page });
  await until(`halaman ${page}`, () => tab.run(`document.readyState === "complete" && location.pathname === "${page}" && document.querySelector("h1")?.checkVisibility() && document.querySelector("h1").innerText === ${JSON.stringify(AUTH_PAGES[page])}`), 20_000);
  await tab.run("document.activeElement?.blur(); document.head.appendChild(document.createElement('style')).textContent = '*, ::before, ::after { transition: none !important; animation: none !important }'");
  for (const screen of SCREENS) for (const theme of ["light", "dark"]) {
    await tab.resize(screen);
    await tab.run(`document.documentElement.setAttribute("data-theme", "${theme}");${SETTLE}`);
    const device = DEVICES[screen.name];
    if (shots && (theme === "light" || shotsDark) && SHOT_SCREENS.includes(screen.name)) writeFileSync(join(shots, `${screen.width}${theme === "dark" ? "-gelap" : ""}${page.replace("/", "_")}.png`), Buffer.from((await tab.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const found = [...await tab.run(`(${measureAuth})()`), ...(device ? standardProblems({ device, ...await tab.run(`(${measureStandard})()`) }) : []), ...(screen.phone ? await tab.run(`(${measureTouch})()`) : []), ...await tab.run(`(${measureContrast})()`)];
    errors.push(...found.map((text) => `${page} ${screen.name} ${theme}: ${text}`));
  }
  return errors;
}

function printReport(samples, problems, shown) {
  const unique = (values) => [...new Set(values.filter((value) => value !== undefined))].sort((a, b) => a - b).join(", ") || "-";
  console.log("\nLayar     y judul            x ☰                x Catat            tepi isi");
  for (const { name } of SCREENS) {
    const here = samples.filter((sample) => sample.screen === name);
    console.log([name.padEnd(9), unique(here.map((s) => s.titles[0]?.top)).padEnd(18), unique(here.map((s) => s.menu[0]?.left)).padEnd(18),
      unique(here.map((s) => s.quickAdd[0]?.left)).padEnd(18), unique(here.map((s) => s.sides?.[1]))].join(" "));
  }
  const grouped = Map.groupBy(problems, (problem) => problem.text);
  const list = (values, max) => { const names = [...new Set(values)]; return names.slice(0, max).join(", ") + (names.length > max ? `, +${names.length - max}` : ""); };
  if (grouped.size) console.log(`\n${problems.length} masalah (${grouped.size} jenis):`);
  for (const [text, group] of [...grouped].sort((a, b) => b[1].length - a[1].length).slice(0, shown)) console.log(`- ${text}\n    ${list(group.map((problem) => problem.page), 6)}  [${list(group.map((problem) => problem.at), 11)}]`);
  if (grouped.size > shown) console.log(`- ... dan ${grouped.size - shown} jenis lain (lihat semua dengan --all)`);
}

async function main(args) {
  const started = Date.now(), shots = args.find((arg) => arg.startsWith("--shots="))?.slice("--shots=".length);
  shotsDark = args.includes("--dark");
  if (shots) mkdirSync(shots, { recursive: true });
  checkBuild();
  const chrome = chromePath(), database = args.find((arg) => arg.startsWith("--database="))?.slice("--database=".length) ?? SAMPLE_DATABASE;
  if (!/^moneytor_ui_[a-z_]+$/.test(database)) throw new Error("--database hanya untuk database contoh moneytor_ui_*.");
  const databaseUrl = sampleDatabaseUrl(database), client = new pg.Client({ connectionString: databaseUrl });
  await client.connect().catch((error) => { throw new Error(`Database ${database} tidak bisa dibuka (${error.code ?? "gagal"}). Pastikan Docker berjalan.`); });
  const cleanup = [() => client.end()];
  try {
    const session = await openSession(client);
    cleanup.unshift(session.close);
    const rule = (await client.query("SELECT id FROM automation_rules WHERE status='active' ORDER BY id LIMIT 1")).rows[0];
    const only = args.find((arg) => arg.startsWith("--only="))?.slice("--only=".length).split(",");
    const pages = [...new Set(["/", "/insights", "/settings", ...catalogSections.map((item) => `/settings/catalogs/${item.slug}`), ...Object.values(folders).flatMap((folder) => folder.views.map((view) => view.href)),
      "/transactions/automation/new", ...(rule ? [`/transactions/automation/${rule.id}/edit?source=general`] : [])])].filter((page) => !only || only.includes(page)), authPages = Object.keys(AUTH_PAGES).filter((page) => !only || only.includes(page));
    const missing = only ? [] : REQUIRED_PAGES.filter((page) => !pages.includes(page));
    if (missing.length) throw new Error(`Halaman tidak terukur: ${missing.join(", ")}.`);
    if (!pages.length && !authPages.length) throw new Error("--only tidak cocok dengan tampilan mana pun.");

    const port = await freePort(), base = `http://localhost:${port}`;
    const server = spawn(process.execPath, [fileURLToPath(new URL("node_modules/next/dist/bin/next", root)), "start", "-p", String(port)], {
      cwd: fileURLToPath(root), stdio: "ignore", env: { ...cleanEnvironment(process.env), DATABASE_URL: databaseUrl, MONETA_ORIGIN: `https://localhost:${port}`, MONETA_RP_ID: "localhost" } });
    cleanup.unshift(() => server.kill());
    await until("server siap", async () => (await fetch(`${base}/api/health`)).status > 0, 20_000);

    // Server yang baru menyala memuat kode tiap halaman saat pertama diminta. Diminta berurutan dulu, supaya Chrome mengukur halaman, bukan menunggu server.
    for (const page of pages) {
      const { status, body } = await fetch(base + page, { headers: { cookie: `__Host-moneta-session=${session.token}` }, signal: AbortSignal.timeout(15_000) }).then(async (response) => ({ status: response.status, body: await response.text() }));
      if (status !== 200) throw new Error(`${page} menjawab ${status}.`);
      if (/NEXT_REDIRECT[^"]*\/unlock/.test(body)) throw new Error(`${page} dialihkan ke /unlock: sesi contoh tidak berlaku di database ini.`);
    }

    const queue = [...pages], samples = [], errors = [];
    await Promise.all(Array.from({ length: Math.min(BROWSERS, queue.length) }, async () => {
      const tab = await openBrowser(chrome, cleanup);
      // Server produksi memakai cookie aman; Chrome tetap mengirimkannya ke http://localhost.
      await tab.send("Network.setCookie", { name: "__Host-moneta-session", value: session.token, url: `https://localhost:${port}/`, secure: true, httpOnly: true, path: "/", sameSite: "Strict" });
      for (let page = queue.shift(); page; page = queue.shift()) {
        try { samples.push(...await measureView(tab, base, page, shots, database === SAMPLE_DATABASE)); } catch (error) { errors.push(`${page}: ${error.message}`); }
      }
    }));
    if (authPages.length) {
      // Tanpa sesi; halaman pendaftaran hanya memeriksa ada tidaknya cookie pemulihan.
      const tab = await openBrowser(chrome, cleanup);
      await tab.send("Network.setCookie", { name: "__Host-moneta-recovery", value: "ukuran-tampilan", url: `https://localhost:${port}/`, secure: true, httpOnly: true, path: "/", sameSite: "Strict" });
      if (authPages.includes("/lock")) {
        const locked = await openSession(client);
        cleanup.unshift(locked.close);
        await client.query("INSERT INTO owner_session_locks(token_hash,locked_at) VALUES($1,now())", [createHash("sha256").update(locked.token).digest("hex")]);
        await tab.send("Network.setCookie", { name: "__Host-moneta-session", value: locked.token, url: `https://localhost:${port}/`, secure: true, httpOnly: true, path: "/", sameSite: "Strict" });
      }
      for (const page of authPages) await measureAuthPage(tab, base, page, shots).then((found) => errors.push(...found), (error) => errors.push(`${page}: ${error.message}`));
    }
    const ownership = ownershipProblems(), problems = findProblems(samples);
    printReport(samples, problems, args.includes("--all") ? Infinity : 40);
    for (const text of [...ownership, ...errors]) console.log(`- ${text}`);
    const total = problems.length + ownership.length + errors.length;
    console.log(`\n${total ? "GAGAL" : "LOLOS"}: ${pages.length + authPages.length} tampilan, ${samples.length + authPages.length * SCREENS.length * 2} pengukuran, ${total} masalah (${Math.round((Date.now() - started) / 1000)} dtk).`);
    process.exitCode = total ? 1 : 0;
  } finally {
    for (const step of cleanup) await Promise.resolve().then(step).catch((error) => console.error(`Pembersihan gagal: ${error.message}`));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(() => process.exit(), (error) => { console.error(error.message); process.exit(1); });
}
