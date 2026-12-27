// Token discipline stays enforceable: no stylesheet is exempt from stylelint, and no stylesheet outside tokens.css
// declares :root or !important.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { standardProblems } from "../scripts/ui-standard.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), "utf8");
function cssFiles(dir) {
  return fs.readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? cssFiles(`${dir}${entry.name}/`) : entry.name.endsWith(".css") ? [`${dir}${entry.name}`] : []);
}

test("stylelint ignoreFiles lists no source stylesheet", () => {
  const config = JSON.parse(read(".stylelintrc.json"));
  assert.deepEqual(config.ignoreFiles.filter((entry) => entry.startsWith("src")), []);
});

test("only tokens.css declares :root; no stylesheet uses !important", () => {
  for (const file of cssFiles("src/")) {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /!important/, `${file} uses !important`);
    if (path.basename(file) !== "tokens.css") assert.doesNotMatch(css, /:root/, `${file} declares :root`);
  }
});

test("user-select none is banned; user-select all (copy convenience) stays allowed", () => {
  const config = JSON.parse(read(".stylelintrc.json"));
  assert.deepEqual(config.rules["declaration-property-value-disallowed-list"], { "user-select": ["none"] });
  for (const file of cssFiles("src/")) assert.doesNotMatch(read(file), /user-select:\s*none/, `${file} disables selection`);
});

test("references/design-reference is excluded from tsconfig, eslint, stylelint, and has no node_modules", () => {
  const tsconfig = JSON.parse(read("tsconfig.json"));
  assert.ok(tsconfig.exclude.includes("references/design-reference"));
  const eslint = read("eslint.config.mjs");
  assert.match(eslint, /references\/design-reference\/\*\*/);
  const stylelint = JSON.parse(read(".stylelintrc.json"));
  assert.ok(stylelint.ignoreFiles.includes("references/design-reference/**"));
  assert.equal(fs.existsSync(new URL("references/design-reference/node_modules", root)), false);
});

function parseTokens(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)].map(([, k, v]) => [k, v]));
}
function luminance(hex) {
  const raw = hex.slice(1);
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(hexA, hexB) {
  const l1 = luminance(hexA), l2 = luminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("semantic and text colors meet WCAG AA contrast (>= 4.5:1) in light and dark modes", () => {
  const tokensCss = read("src/app/tokens.css");
  assert.match(tokensCss, /--font-sans:\s*"Segoe UI Variable",\s*"Segoe UI",\s*system-ui,\s*sans-serif/);
  const lightBlock = tokensCss.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const darkBlock = tokensCss.match(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const light = parseTokens(lightBlock);
  const dark = parseTokens(darkBlock);
  for (const [mode, palette] of [["light", light], ["dark", dark]]) {
    for (const bgKey of ["surface", "bg", "shell-bg"]) {
      for (const fgKey of ["ink", "muted", "dim", "positive", "negative", "warning", "info", "primary"]) {
        const ratio = contrastRatio(palette[fgKey], palette[bgKey]);
        assert.ok(ratio >= 4.5, `${mode} --${fgKey} (${palette[fgKey]}) on --${bgKey} (${palette[bgKey]}) = ${ratio.toFixed(2)}`);
      }
    }
    for (const tone of ["positive", "negative", "warning", "info"]) {
      const ratio = contrastRatio(palette[tone], palette[`${tone}-light`]);
      assert.ok(ratio >= 4.5, `${mode} --${tone} (${palette[tone]}) on --${tone}-light (${palette[`${tone}-light`]}) = ${ratio.toFixed(2)}`);
    }
    // Garis isian dan ikon di latar lembutnya: minimal 3:1.
    for (const bg of ["surface", "bg"]) assert.ok(contrastRatio(palette["control-border"], palette[bg]) >= 3, `${mode} --control-border on --${bg}`);
    const onPrimaryRatio = contrastRatio(palette["on-primary"], palette["primary"]);
    assert.ok(onPrimaryRatio >= 4.5, `${mode} --on-primary on --primary = ${onPrimaryRatio.toFixed(2)}`);
  }
});

test("no component TSX hardcodes hex colors outside CSS tokens", () => {
  const walkTsx = (dir) =>
    fs.readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walkTsx(`${dir}${entry.name}/`) : entry.name.endsWith(".tsx") ? [`${dir}${entry.name}`] : [],
    );
  for (const file of walkTsx("src/components/")) {
    const content = read(file);
    assert.doesNotMatch(content, /["'`]#[0-9a-fA-F]{3,8}["'`]/, `${file} hardcodes a hex color; use a CSS token in tokens.css`);
  }
});

const palettes = () => {
  const css = read("src/app/tokens.css");
  const light = parseTokens(css.match(/:root\s*\{([\s\S]*?)\n\}/)[1]);
  return [["light", light], ["dark", { ...light, ...parseTokens(css.match(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)[1]) }]];
};
const AREAS = ["home", "transactions", "sync", "assets", "credit", "investments", "planning", "insights"];

test("every module accent reads at 5:1 on all surfaces and its own soft fill, in both themes", () => {
  for (const [mode, p] of palettes()) for (const area of AREAS) {
    for (const bg of ["surface", "bg", "shell-bg", `accent-${area}-soft`]) {
      const ratio = contrastRatio(p[`accent-${area}`], p[bg]);
      assert.ok(ratio >= 5, `${mode} --accent-${area} on --${bg} = ${ratio.toFixed(2)}`);
    }
    assert.ok(contrastRatio(p["on-accent"], p[`accent-${area}`]) >= 4.5, `${mode} --on-accent on --accent-${area}`);
  }
  const shell = read("src/app/shell-nav.css");
  for (const area of AREAS) assert.match(shell, new RegExp(`\\[data-area="${area}"\\] \\{ --accent: var\\(--accent-${area}\\)`));
  assert.match(read("src/components/shared/layout/app-shell.tsx"), /className="app-shell" data-area=/);
});

test("buttons: hover, danger and disabled labels stay readable; disabled is clearly not the active button", () => {
  for (const [mode, p] of palettes()) {
    for (const [fg, bg] of [["on-primary", "primary-hover"], ["on-negative", "negative"], ["negative", "surface"], ["disabled-ink", "disabled-bg"]]) {
      const ratio = contrastRatio(p[fg], p[bg]);
      assert.ok(ratio >= 4.5, `${mode} --${fg} on --${bg} = ${ratio.toFixed(2)}`);
    }
    assert.ok(contrastRatio(p.primary, p["disabled-bg"]) >= 7, `${mode} disabled looks like the primary button`);
  }
  for (const file of cssFiles("src/")) {
    for (const [rule] of read(file).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/[^{}]*:disabled[^{}]*\{[^{}]*\}/g)) {
      assert.doesNotMatch(rule, /opacity|cursor:\s*(?:wait|not-allowed)/, `${file}: ${rule.trim().slice(0, 80)}`);
    }
  }
  assert.match(read("src/app/controls.css"), /button:disabled:has\(\.busy-label\) \{ cursor: progress; \}/);
});

test("the keyboard focus ring reads at 3:1 on every surface and is the only focus color", () => {
  for (const [mode, p] of palettes()) {
    for (const bg of ["surface", "bg", "shell-bg", "surface-sunken", "neutral-soft", "surface-hover", ...AREAS.map((area) => `accent-${area}-soft`)]) {
      const ratio = contrastRatio(p["focus-ring"], p[bg]);
      assert.ok(ratio >= 3, `${mode} --focus-ring on --${bg} = ${ratio.toFixed(2)}`);
    }
  }
  for (const file of cssFiles("src/")) {
    for (const [rule] of read(file).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/[^{}]*:focus-visible[^{}]*\{[^{}]*\}/g)) {
      const outline = rule.match(/outline:\s*([^;}]+)/)?.[1];
      if (outline && !/^(?:0|none)/.test(outline)) assert.match(outline, /var\(--focus-ring\)/, `${file}: ${rule.trim().slice(0, 90)}`);
    }
  }
});

test("dropdowns keep their arrow: no select style uses the background shorthand", () => {
  const tokens = read("src/app/tokens.css");
  assert.equal(tokens.match(/--select-arrow: url\(/g).length, 2, "one arrow per theme");
  assert.match(read("src/app/responsive.css"), /\nselect \{[^}]*background-image: var\(--select-arrow\)/);
  for (const file of cssFiles("src/")) {
    for (const [rule] of read(file).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/[^{}]*(?:\bselect|-select)\b[^{}]*\{[^{}]*\}/g)) {
      const [selector, body] = rule.split("{");
      if (!/(?:\bselect|-select)(?::[a-z-]+)?\s*(?:,|$)/m.test(selector.trim())) continue;
      assert.doesNotMatch(body, /(?:^|[;\s])background\s*:/, `${file}: ${selector.trim().slice(0, 80)}`);
    }
  }
});

test("motion uses tokens, and reduced motion removes movement but keeps short fades", () => {
  const tokens = read("src/app/tokens.css");
  for (const [name, value] of [["fast", "120ms"], ["normal", "200ms"], ["slow", "320ms"], ["fade", "120ms"]]) assert.match(tokens, new RegExp(`--duration-${name}: ${value};`));
  const reduced = tokens.match(/prefers-reduced-motion: reduce\) \{([\s\S]*)\n\}/)[1];
  for (const name of ["fast", "normal", "slow"]) assert.match(reduced, new RegExp(`--duration-${name}: 0ms`));
  assert.doesNotMatch(reduced, /--duration-fade/);
  for (const file of cssFiles("src/")) assert.doesNotMatch(read(file), /transition[^;}]*\s\.?\d[\d.]*m?s\b/, `${file}: use --duration-*`);
});

test("no webfont is loaded and the browser chrome matches the neutral shell", () => {
  const layout = read("src/app/layout.tsx");
  assert.doesNotMatch(layout, /next\/font/);
  for (const [, p] of palettes()) assert.ok(layout.includes(p["shell-bg"]));
  assert.ok(read("src/app/manifest.ts").includes(palettes()[0][1]["shell-bg"]));
});

test("rail labels are never cut: one width on every size, at least 12px, no ellipsis", () => {
  const nav = read("src/app/shell-nav.css"), tokens = read("src/app/tokens.css");
  assert.match(tokens, /--rail-width: 76px;/); assert.match(tokens, /--text-xs: 12px;/);
  assert.doesNotMatch(tokens + nav, /rail-width-collapsed/);
  const item = /\n\.rail-item \{([^}]*)\}/.exec(nav)[1];
  assert.match(item, /font-size: var\(--text-xs\)/); assert.doesNotMatch(item, /overflow|ellipsis/);
  assert.match(nav, /\.rail-item \.nav-label \{ white-space: nowrap; \}/);
});

test("a button, field, label, table head, or title outside the standard is reported, on the phone and on the laptop", () => {
  const item = (height, font, radius, extra = {}) => ({ name: "x", text: "Contoh", height, font, radius, weight: "600", upper: false, ...extra });
  const kpi = (others, extra = {}) => item(48, 14, 0, { main: 24, others, labels: [12, 12], border: "", fill: "", ...extra });
  const page = (device, button, field, extra = {}) => ({ device, buttons: [button], fields: [field], chips: [item(20, 12, 4), item(18, 12, 9, { count: true })], heads: device === "phone" ? [] : [item(38, 13, 0)], tables: device === "phone" ? 0 : 1, titles: [item(20, 14, 0, { card: true }), item(24, 16, 0)], rows: [item(device === "phone" ? 56 : 48, 14, 0)], pairs: [item(device === "phone" ? 56 : 48, 14, 0)], empties: [item(20, 14, 0, { gap: 16 })], bands: [item(device === "phone" ? 32 : 36, 13, 0)], kpis: [kpi(device === "phone" ? [16] : [16, 16, 16])], cut: [], money: [], ...extra });
  const phone = (extra) => page("phone", item(36, 14, 6), item(44, 16, 6), extra), touch = (extra) => page("touch", item(36, 13, 6), item(44, 14, 6), extra), mouse = (extra) => page("mouse", item(34, 13, 6), item(34, 14, 6), extra);
  for (const good of [phone(), touch(), mouse(), mouse({ buttons: [item(30, 13, 6, { row: true })] }), phone({ buttons: [item(30, 14, 6, { row: true }), item(44, 14, 6, { foot: true })] })]) assert.deepEqual(standardProblems(good), []);
  for (const make of [phone, touch, mouse]) for (const bad of [
    { buttons: [item(38, 13, 6)] }, { buttons: [item(make().buttons[0].height, 12, 6)] }, { buttons: [item(make().buttons[0].height, make().buttons[0].font, 8)] },
    { fields: [item(40, 14, 6)] }, { fields: [item(make().fields[0].height, 13, 6)] }, { chips: [item(24, 12, 4)] }, { chips: [item(20, 12, 10)] },
    { heads: [item(38, 12, 0, { upper: true })] }, { titles: [item(20, 15, 0, { card: true })] },
    { rows: [item(64, 14, 0)] }, { pairs: [item(64, 14, 0)] }, { empties: [item(20, 14, 0, { gap: 0 })] }, { bands: [item(40, 13, 0)] }, { money: [item(20, 14, 0)] },
    { kpis: [kpi([16], { main: 20 })] }, { kpis: [kpi([14])] }, { kpis: [kpi([16, 16, 16, 16])] }, { kpis: [kpi([16], { labels: [13] })] }, { kpis: [kpi([16], { border: "rgb(0, 0, 0)" })] },
  ]) assert.equal(standardProblems(make(bad)).length, 1, JSON.stringify(bad));
  assert.equal(standardProblems(mouse({ cut: [item(20, 14, 0)] })).length, 1); assert.equal(standardProblems(phone({ cut: [item(20, 14, 0)] })).length, 0);
  assert.equal(standardProblems(phone({ tables: 1 })).length, 1);
});

test("the phone starts and ends at the same place in every stylesheet and in scripts", () => {
  const phone = read("src/components/shared/ui/phone-query.ts").match(/PHONE_QUERY = "([^"]+)"/)[1];
  for (const file of cssFiles("src/")) for (const [, query] of read(file).matchAll(/@media ([^{]+?)\s*\{/g)) {
    if (/max-width: 767px/.test(query)) assert.equal(query.replace("(pointer: coarse), ", ""), phone, file); // area sentuh berlaku juga di tablet
    if (/min-width: 768px/.test(query)) assert.match(query, /min-width: 960px/, `${file}: ${query}`);
  }
});
