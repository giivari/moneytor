// Standar tombol, isian, label, dan tabel (docs/FRONTEND.md, "Standar elemen"). Diukur di Chrome oleh scripts/test-layout.mjs.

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
  const free = ".page-tab, .info-button, .inspector-row-trigger, .mutasi-open, .mutasi-month, .mutasi-list-mobile button, .assets-group-header, .home-figures-phone button, .home-links a, .home-tasks a.finance-secondary:empty, .insight-carousel-pagination button, .entry-kinds, .entry-row, .category-panel, .category-page, .notice, summary, .settings-list-row, [role=menuitem], [role=option], [role=switch], [role=tab], svg *";
  const items = all("button, a, input[type=submit]").filter((element) => !element.closest(free)).map((element) => ({ ...read(element), icon: element.matches(".icon-button"), row: !!element.closest("td, li, [data-row]") }));
  const wrapped = ".entry-kinds, .balance-money, .entry-amount-line, .entry-row, .entry-date-field, .header-search, .category-panel, .category-page, .balance-line-row";
  return {
    buttons: items.filter((item) => item.border || item.fill), links: items.filter((item) => !item.border && !item.fill),
    fields: [...all("input:not([type=checkbox], [type=radio], [type=hidden], [type=file], [type=range], [type=submit]), select, textarea").filter((element) => !element.closest(wrapped)), ...all(".balance-money").filter((element) => !element.closest(".balance-line-row"))]
      .map((element) => ({ ...read(element), area: element.tagName === "TEXTAREA" })),
    chips: all(".ui-chip, .count-pill, [class*=badge], [class*=status], [class*=pill], [class*=tag]").filter((element) => (element.childElementCount === 0 && element.innerText?.trim()) || element.matches(".ui-chip")).map((element) => ({ ...read(element), count: element.matches(".count-pill, [class*=badge]:not(.ui-chip)") && /^\d+$/.test(element.innerText.trim()) })).filter((item) => item.fill || item.border),
    heads: all("thead:not(.sr-only) th, .balance-head, .credit-contract-head").map(read),
    tables: all("table").filter((element) => getComputedStyle(element).display === "table").length,
    titles: all("h2, h3").filter((element) => !element.matches(".mutasi-day, .sr-only") && !element.closest("dialog, .dialog-heading, .inspector-header")).map((element) => ({ ...read(element), card: !!element.closest(".ui-card, .surface, .insight-panel, .settings-detail-surface, .security-group") })),
  };
}

/** Yang di luar standar, satu kalimat per ukuran. `sample.device`: "phone", "touch" (tablet), atau "mouse". */
export function standardProblems(sample) {
  const phone = sample.device === "phone", big = sample.device !== "mouse", problems = new Set();
  const say = (kind, item, wanted) => problems.add(`${kind} "${item.text}" (${item.name}) ${item.height}px, huruf ${item.font}px, sudut ${item.radius}px; standar ${wanted}`);
  const near = (value, wanted) => Math.abs(value - wanted) <= 0.6;
  for (const item of sample.buttons) {
    const height = big ? 44 : item.row ? 30 : 34, font = phone ? 15 : 13;
    if (!near(item.height, height) || !near(item.radius, 6) || (!item.icon && item.font !== font)) say("tombol", item, `${height}/${font}/6`);
  }
  for (const item of sample.fields) {
    const height = big ? 44 : 34, font = phone ? 16 : 14;
    if ((item.area ? item.height < 76 : !near(item.height, height)) || !near(item.radius, 6) || item.font !== font) say("isian", item, `${item.area ? "min 76" : height}/${font}/6`);
  }
  for (const item of sample.chips) if (item.count ? item.font !== 12 : !near(item.height, 20) || item.font !== 12 || item.radius !== 4) say("label", item, "20/12/4");
  for (const item of sample.heads) if (!near(item.height, 38) || item.font !== 13 || item.upper) say("kepala tabel", item, "38/13, bukan huruf besar");
  for (const item of sample.titles) if (item.font !== (item.card ? 14 : 16) || item.weight !== "600") say("judul", item, `${item.card ? 14 : 16} tebal`);
  if (phone && sample.tables) problems.add(`${sample.tables} tabel di ponsel, seharusnya daftar baris`);
  return [...problems];
}
