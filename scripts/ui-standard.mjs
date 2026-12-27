// Standar tombol, isian, label, baris, angka ringkasan, area sentuh, dan kontras (docs/FRONTEND.md, "Standar elemen"). Diukur di Chrome oleh scripts/test-layout.mjs.

/** Berjalan di halaman. `touch` = layar sentuh. Mengembalikan setiap elemen beserta ukurannya. */
export function measureStandard() {
  const seen = (element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && element.getBoundingClientRect().width > 1 && element.getBoundingClientRect().height > 1;
  const layers = [...document.querySelectorAll("dialog[open], .inspector")], roots = layers.length ? [layers.at(-1)] : [document.querySelector("#main-content")];
  const all = (selector) => roots.flatMap((root) => [...root.querySelectorAll(selector)]).filter(seen);
  const clear = (color) => color === "transparent" || /, 0\)$|\/ 0\)$/.test(color);
  const px = (value) => Math.round(parseFloat(value) * 10) / 10;
  const read = (element) => {
    const style = getComputedStyle(element), box = element.getBoundingClientRect();
    return { name: `${element.tagName.toLowerCase()}.${[...element.classList].slice(0, 2).join(".")}`, text: (element.innerText || element.ariaLabel || element.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 28),
      height: px(box.height), width: px(box.width), font: px(style.fontSize), weight: style.fontWeight, radius: px(style.borderTopLeftRadius), upper: style.textTransform === "uppercase",
      border: px(style.borderTopWidth) > 0 && !clear(style.borderTopColor) ? style.borderTopColor : "", fill: clear(style.backgroundColor) ? "" : style.backgroundColor, ink: style.color };
  };
  /** Bukan tombol berbentuk: baris yang seluruhnya bisa diketuk, tab, dan pilihan kategori. Form Catat dan kepala aplikasi punya ukuran sendiri. */
  const FOOT = ".detail-foot, .form-sheet-foot, .entry-foot, .auth-foot, dialog .finance-actions, .security-confirm-actions";
  const free = ".page-tab, .info-button, .inspector-row-trigger, .mutasi-open, .mutasi-month, .mutasi-list-mobile button, .assets-group-header, .kpis button, .home-links a, .list-row:is(a, button), .balance-account, .detail-more, .category-page-row, .filter-button, .tool-button, .page-menu-item, .planning-row-trigger, .automation-row-trigger, .insight-toolbar .segmented button, .segmented button, .entry-kinds, .entry-row, .category-panel, .category-page, .notice, summary, .settings-list-row, [role=menuitem], [role=option], [role=switch], [role=tab], svg *";
  const items = all("button, a, input[type=submit]").filter((element) => !element.closest(free)).map((element) => ({ ...read(element), icon: element.matches(".icon-button"), row: !!element.closest("td, li, [data-row]"), foot: !!element.closest(FOOT) }));
  const wrapped = ".entry-kinds, .balance-money, .entry-amount-line, .entry-row, .entry-date-field, .header-search, .category-panel, .category-page, .balance-line-row";
  // Baris tabel berkolom banyak menjadi beberapa baris di ponsel; hanya di halaman yang tidak ditawarkan di sana.
  const rowsOf = all(".list-row, .page table tbody > tr:not(.mutasi-day)").filter((row) => !(row.tagName === "TR" && getComputedStyle(row).display === "grid" && row.children.length > 2)).filter((row) => !row.querySelector("input:not([type=checkbox]), select, .finance-error, .import-reason, .automation-row-actions, .export-formats, .settings-catalog-actions"));
  /** Baris berisi tepat dua baris teks, apa pun nama kelasnya: nama di atas, keterangan di bawah. Yang memuat isian, tombol sendiri di bawahnya, atau pesan gagal bukan baris daftar. */
  const linesOf = (element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), tops = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.trim() || !seen(node.parentElement) || node.parentElement.closest(".sr-only")) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      for (const box of range.getClientRects()) if (box.width > 1) { const middle = (box.top + box.bottom) / 2; if (!tops.some((top) => Math.abs(top - middle) < 7)) tops.push(middle); }
    }
    return tops.length;
  };
  const LIST = "li, tr, [data-row], .list-row, .inspector-row, .settings-list-row";
  const pairs = all(LIST).filter((row) => !row.closest(".entry-list, .entry-rows, .kpis, .kpi-about, .notice, .category-panel, .category-page, thead, tfoot, .automation-timeline, .insight-legend") && !row.querySelector(`:is(${LIST}, input:not([type=checkbox], [role=switch]), select, textarea, .finance-error, .import-reason, details)`))
    .filter((row) => row.querySelector("small, .u-cell-sub, .list-copy") && linesOf(row) === 2);
  /** Ponsel: yang bisa ditekan di satu baris, di luar pembuka rinciannya (yang bidang ketuknya selebar baris). */
  const opens = (element, row) => {
    const wide = row.getBoundingClientRect().width * 0.7, cover = getComputedStyle(element, "::after");
    return element.matches(".inspector-row-trigger") || element.getBoundingClientRect().width >= wide || (cover.content !== "none" && cover.position === "absolute" && parseFloat(cover.width) >= wide);
  };
  const taps = (row) => [...row.querySelectorAll("button, a[href], input[type=checkbox], select")].filter((element) => seen(element) && !opens(element, row));
  const lists = layers.length ? [] : all(LIST).filter((row) => !row.closest("dialog, .kpis, .notice, .page-header, form, thead, tfoot") && !row.querySelector(`:is(${LIST})`));
  return {
    crowded: lists.map((row) => ({ ...read(row), taps: taps(row).length })).filter((row) => row.taps > 1),
    /** Pilihan, urutan, atau centang yang berdiri di halaman, bukan di dalam form, baris, atau lembar Filter. */
    choices: layers.length ? [] : all("select, input[type=checkbox], input[type=radio], .filter-chip").filter((element) => !element.closest(`dialog, form, .field, ${LIST}`)).map(read),
    pairs: pairs.map(read),
    /** Keadaan kosong: teksnya tidak menempel ke tepi kartunya. */
    empties: all("[class*=empty], .finance-hint, .insight-note").filter((element) => element.innerText?.trim() && !element.querySelector("[class*=empty]")).map((element) => {
      const card = element.closest(".ui-card, .surface, .insight-panel, .settings-detail-surface, .security-group, .mutasi-list, .assets-group, .sync-draft-list, .balance-list, .inspector, dialog");
      const range = document.createRange(); range.selectNodeContents(element);
      return card ? { ...read(element), gap: px(range.getBoundingClientRect().left - card.getBoundingClientRect().left) } : null;
    }).filter(Boolean),
    rows: rowsOf.map(read),
    bands: all(".list-band, tr.mutasi-day, h2.mutasi-day").map(read),
    kpis: all(".kpis").map((group) => ({ ...read(group), main: px(getComputedStyle(group.querySelector("[data-main] > *")).fontSize),
      others: [...group.querySelectorAll("dd:not([data-main]) > :is(strong, .financial-value), button .kpi-value > :is(strong, .financial-value)")].filter(seen).map((item) => px(getComputedStyle(item).fontSize)),
      labels: [...group.querySelectorAll("dl:not(.kpi-list) dt, .kpi-label")].filter(seen).map((item) => px(getComputedStyle(item).fontSize)) })),
    /** Teks yang dipotong harus bisa dibaca lengkap lewat tooltip; nominal tidak pernah dipotong. */
    cut: all("*").filter((element) => element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).textOverflow === "ellipsis" && !element.closest("[title]") && !element.matches("select, input")).map(read),
    money: all(".financial-value").filter((element) => element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflowX !== "visible").map(read),
    buttons: items.filter((item) => item.border || item.fill), links: items.filter((item) => !item.border && !item.fill),
    fields: [...all("input:not([type=checkbox], [type=radio], [type=hidden], [type=file], [type=range], [type=submit]), select, textarea").filter((element) => !element.closest(wrapped)), ...all(".balance-money").filter((element) => !element.closest(".balance-line-row"))]
      .map((element) => ({ ...read(element), area: element.tagName === "TEXTAREA", select: element.tagName === "SELECT" })),
    chips: all(".ui-chip, .count-pill, [class*=badge], [class*=status], [class*=pill], [class*=tag]").filter((element) => (element.childElementCount === 0 && element.innerText?.trim()) || element.matches(".ui-chip")).map((element) => ({ ...read(element), count: element.matches(".count-pill, [class*=badge]:not(.ui-chip)") && /^\d+$/.test(element.innerText.trim()) })).filter((item) => item.fill || item.border),
    heads: all("thead:not(.sr-only) th, .balance-head, .credit-contract-head").map(read),
    tables: all("table").filter((element) => getComputedStyle(element).display === "table").length,
    titles: all("h2, h3").filter((element) => !element.matches(".mutasi-day, .list-band, .sr-only") && !element.closest("dialog, .dialog-heading, .inspector-header")).map((element) => ({ ...read(element), card: !!element.closest(".ui-card, .surface, .insight-panel, .settings-detail-surface, .security-group") })),
  };
}

/** Yang di luar standar, satu kalimat per ukuran. `sample.device`: "phone", "touch" (tablet), atau "mouse". `sample.laptopOnly`: halaman yang tidak ditawarkan di ponsel. */
export function standardProblems(sample) {
  const phone = sample.device === "phone", touch = sample.device !== "mouse", problems = new Set();
  const say = (kind, item, wanted) => problems.add(`${kind} "${item.text}" (${item.name}) ${item.height}px, huruf ${item.font}px, sudut ${item.radius}px; standar ${wanted}`);
  const near = (value, wanted) => Math.abs(value - wanted) <= 0.6;
  for (const item of sample.buttons) {
    const height = phone && item.foot ? 44 : item.row ? 30 : touch ? 36 : 34, font = phone ? 14 : 13;
    if (!near(item.height, height) || !near(item.radius, 6) || (!item.icon && item.font !== font)) say("tombol", item, `${height}/${font}/6`);
  }
  for (const item of sample.fields) {
    const height = phone && item.select ? 36 : touch ? 44 : 34, font = phone && !item.select ? 16 : 14;
    if ((item.area ? item.height < 76 : !near(item.height, height)) || !near(item.radius, 6) || item.font !== font) say("isian", item, `${item.area ? "min 76" : height}/${font}/6`);
  }
  for (const item of sample.chips) if (item.count ? item.font !== 12 : !near(item.height, 20) || item.font !== 12 || item.radius !== 4) say("label", item, "20/12/4");
  for (const item of sample.heads) if (!near(item.height, 38) || item.font !== 13 || item.upper) say("kepala tabel", item, "38/13, bukan huruf besar");
  for (const item of sample.titles) if (item.font !== (item.card ? 14 : 16) || item.weight !== "600") say("judul", item, `${item.card ? 14 : 16} tebal`);
  for (const item of sample.rows) if (!near(item.height, phone ? 56 : 48) && !near(item.height, phone ? 57 : 49)) say("baris", item, phone ? "56" : "48");
  for (const item of sample.pairs) if (!near(item.height, phone ? 56 : 48) && !near(item.height, phone ? 57 : 49)) say("baris dua teks", item, phone ? "56" : "48");
  for (const item of sample.empties) if (item.gap < 12) problems.add(`keadaan kosong "${item.text}" (${item.name}) ${item.gap}px dari tepi, minimal 12`);
  for (const item of sample.bands) if (!near(item.height, phone ? 32 : 36) || item.font !== 13) say("pita", item, phone ? "32/13" : "36/13");
  for (const item of sample.kpis) if (item.main !== 24 || item.others.some((size) => size !== 16) || item.labels.some((size) => size !== 12) || item.others.length > (phone ? 1 : 3) || item.border || item.fill) say("angka ringkasan", item, `utama 24, ${phone ? "satu" : "paling banyak tiga"} pendukung 16, label 12, tanpa kotak`);
  if (sample.device === "mouse") for (const item of sample.cut) problems.add(`teks terpotong tanpa tooltip "${item.text}" (${item.name})`);
  for (const item of sample.money) problems.add(`nominal terpotong "${item.text}" (${item.name})`);
  const offered = phone && !sample.laptopOnly;
  if (offered) for (const item of sample.crowded ?? []) problems.add(`baris "${item.text}" (${item.name}) punya ${item.taps} tombol di ponsel, paling banyak satu; sisanya di rincian`);
  if (offered) for (const item of sample.choices ?? []) problems.add(`pilihan "${item.text}" (${item.name}) di atas daftar di ponsel, seharusnya di Filter`);
  if (phone && sample.tables) problems.add(`${sample.tables} tabel di ponsel, seharusnya daftar baris`);
  return [...problems];
}

/** Berjalan di halaman. Teks minimal 4,5:1 (huruf besar 3:1); ikon baris dan garis isian minimal 3:1 terhadap latarnya. */
export function measureContrast() {
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  canvas.canvas.width = canvas.canvas.height = 1;
  const cache = new Map();
  const rgba = (color) => { if (!cache.has(color)) { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; cache.set(color, [r, g, b, a / 255]); } return cache.get(color); };
  const over = (top, under) => [0, 1, 2].map((index) => top[index] * top[3] + under[index] * (1 - top[3]));
  const light = (color) => { const [r, g, b] = color.map((value) => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const behind = (element) => { const layers = []; for (let node = element; node; node = node.parentElement) { const style = getComputedStyle(node); if (style.backgroundImage !== "none" && !node.matches("select, input")) return null; const color = rgba(style.backgroundColor); if (color[3] > 0) layers.push(color); if (color[3] === 1) break; } return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]); };
  const seen = (element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && element.getBoundingClientRect().width > 1 && element.getBoundingClientRect().height > 1;
  const bad = new Set();
  const check = (element, color, wanted, kind, back = behind(element)) => { if (!back || rgba(color)[3] === 0) return; const value = ratio(over(rgba(color), back), back); if (value < wanted - 0.02) bad.add(`${kind} "${(element.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}" (${element.tagName.toLowerCase()}.${String(element.getAttribute("class") ?? "").split(" ")[0]}) kontras ${value.toFixed(2)}, minimal ${wanted}`); };
  for (const element of document.querySelectorAll("body *")) {
    if (!seen(element) || element.closest("[disabled], [aria-disabled=true], .sr-only, .loading-skeleton, .brand-mark-img")) continue;
    const style = getComputedStyle(element);
    if (element.matches("svg")) { if (element.closest(".mark, .list-warn, .list-row, .tool-button, .icon-button, .ui-chip")) check(element, style.color, 3, "ikon"); continue; }
    if (element.closest("svg")) { if (element.matches("text")) check(element, style.fill, 4.5, "teks grafik"); continue; }
    if (element.matches("input:not([type=checkbox], [type=radio], [type=hidden], [type=file]), select, textarea") && parseFloat(style.borderTopWidth) > 0 && rgba(style.borderTopColor)[3] > 0) check(element, style.borderTopColor, 3, "garis isian", behind(element.parentElement));
    if (![...element.childNodes].some((node) => node.nodeType === 3 && node.nodeValue.trim())) continue;
    const size = parseFloat(style.fontSize), large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
    check(element, style.color, large ? 3 : 4.5, "teks");
  }
  return [...bad];
}

/** Berjalan di halaman ponsel. Area sentuh setiap tombol minimal 44x44px, dan tidak diambil tombol lain. */
export async function measureTouch() {
  const layers = [...document.querySelectorAll("dialog[open]")], root = layers.at(-1) ?? document.body;
  const active = "button, a[href], input:not([type=hidden]), select, textarea, summary, label:has(input[type=checkbox], input[type=radio]), [role=button]";
  const seen = (element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && element.getBoundingClientRect().width > 1 && element.getBoundingClientRect().height > 1;
  const inline = (element) => getComputedStyle(element).display === "inline" && element.closest("p, small, li, dd");
  const bad = new Set(), name = (element) => (element.innerText || element.ariaLabel || element.placeholder || element.tagName).trim().replace(/\s+/g, " ").slice(0, 24);
  const ownerOf = (node) => node?.closest(active);
  const jump = (top) => scrollTo({ top, behavior: "instant" });
  const usable = (box) => box.top >= 104 && box.bottom <= innerHeight - 90 && box.left >= 0 && box.right <= innerWidth;
  /** Area ketuk: kotak elemen ditambah ::after-nya, yang bisa sebesar baris. */
  const areaOf = (element) => {
    const box = element.getBoundingClientRect(), cover = getComputedStyle(element, "::after");
    // Mengetuk nama kotak pilihan juga membukanya (use-select-labels.ts).
    if (element.matches("select") && element.closest("label")) return element.closest("label").getBoundingClientRect();
    if (element.matches(".inspector-row-trigger")) return (element.closest(".inspector-row") ?? element).getBoundingClientRect();
    if (cover.content === "none" || cover.position !== "absolute" || cover.pointerEvents === "none") return box;
    let base = element;
    while (base.parentElement && getComputedStyle(base).position === "static") base = base.parentElement;
    const from = base.getBoundingClientRect(), left = from.left + base.clientLeft + parseFloat(cover.left), top = from.top + base.clientTop + parseFloat(cover.top);
    const area = { left: Math.min(box.left, left), top: Math.min(box.top, top), right: Math.max(box.right, left + parseFloat(cover.width)), bottom: Math.max(box.bottom, top + parseFloat(cover.height)) };
    return Number.isNaN(area.left + area.top + area.right + area.bottom) ? box : area;
  };
  const test = (element) => {
    const box = element.getBoundingClientRect(), area = areaOf(element), middle = (from, to) => (from + to) / 2;
    const within = (value, from, to) => (to - from < 44 ? middle(from, to) : Math.min(to - 22, Math.max(from + 22, value)));
    const y = within(middle(box.top, box.bottom), area.top, area.bottom);
    let problem;
    // Cukup satu tempat seluas 44x44 yang bebas: di tengah, atau di awal teksnya kalau barisnya juga memuat tombol lain.
    for (const x of [within(middle(box.left, box.right), area.left, area.right), within(box.left, area.left, area.right)]) {
      problem = null;
      for (const [px, py] of [[x, y - 21], [x, y + 21], [x - 21, y], [x + 21, y]]) {
        if (px < 1 || py < 1 || px > innerWidth - 1 || py > innerHeight - 1) continue;
        const hit = document.elementFromPoint(px, py), owner = ownerOf(hit), whole = element.closest(".inspector-row");
        if (!owner && whole?.contains(hit)) continue; // seluruh baris membuka rincian
        if (owner === element || element.contains(hit) || (owner && owner.contains(element))) continue;
        if (element.matches("input, select, textarea") && element.closest("label")?.contains(hit)) continue;
        problem = owner ? `area sentuh "${name(element)}" tertutup "${name(owner)}"` : `area sentuh "${name(element)}" kurang dari 44px (${Math.round(area.right - area.left)}x${Math.round(area.bottom - area.top)})`;
        break;
      }
      if (!problem) return;
    }
    bad.add(problem);
  };
  let left = [...root.querySelectorAll(active)].filter((element) => seen(element) && !element.disabled && !inline(element) && (element.matches("label") || !element.closest("label:has(input[type=checkbox], input[type=radio])")));
  // Digulir per layar, bukan per tombol, supaya halaman panjang tetap cepat diukur.
  jump(0);
  left = left.filter((element) => { const box = element.getBoundingClientRect(); if (box.top < 0 || box.bottom > innerHeight - 90 || box.left < 0 || box.right > innerWidth) return true; test(element); return false; });
  const step = Math.max(60, innerHeight - 260);
  if (!layers.length) for (let top = step; left.length && top < document.documentElement.scrollHeight; top += step) { jump(top); left = left.filter((element) => { if (!usable(element.getBoundingClientRect())) return true; test(element); return false; }); }
  for (const element of left) { element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }); test(element); }
  jump(0);
  return [...bad];
}
