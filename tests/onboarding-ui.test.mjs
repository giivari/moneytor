import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = new URL("../", import.meta.url);
const stub = (code) => ({ format: "module", shortCircuit: true, source: code });

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/navigation") {
      return next(`${specifier}.js`, context);
    }
    const base = specifier.startsWith("@/")
      ? new URL(`src/${specifier.slice(2)}`, root)
      : specifier.startsWith(".") && context.parentURL
        ? new URL(specifier, context.parentURL)
        : null;
    if (base && !/\.[a-z]+$/i.test(base.pathname)) {
      for (const ext of [".tsx", ".ts"]) {
        const url = new URL(base.href + ext);
        if (fs.existsSync(url)) return next(url.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("data:") || url.startsWith("node:")) return next(url, context);
    if (url.endsWith("/next/navigation.js")) {
      return stub("export function usePathname(){ return '/transactions/sync'; }");
    }
    if (url.endsWith(".css")) return stub("");
    if (/\.tsx?$/.test(url)) {
      return stub(
        ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText,
      );
    }
    return next(url, context);
  },
});

const { computeSpotlightRect, computeCalloutPosition } = await import("../src/components/onboarding/geometry.ts");
const { FEATURE_TOURS, resolveFeatureTour } = await import("../src/components/onboarding/tours.ts");
const { FeatureOnboarding } = await import("../src/components/onboarding/feature-onboarding.tsx");

test("computeSpotlightRect preserves tall targets (> 220px) and top positions without arbitrary offset shifts", () => {
  const tall = computeSpotlightRect(
    { top: 52, left: 24, width: 220, height: 420 },
    { width: 1280, height: 800 },
    6,
  );
  assert.deepEqual(tall, { top: 46, left: 18, width: 232, height: 432 });

  const clipped = computeSpotlightRect(
    { top: -20, left: 100, width: 400, height: 300 },
    { width: 1280, height: 800 },
    6,
  );
  assert.deepEqual(clipped, { top: 6, left: 94, width: 412, height: 280 });

  assert.equal(
    computeSpotlightRect({ top: 900, left: 100, width: 200, height: 100 }, { width: 1280, height: 800 }),
    null,
  );
});

test("computeCalloutPosition avoids overlapping tall or bottom-anchored spotlights and docks cleanly on mobile", () => {
  const desktopRight = computeCalloutPosition(
    { top: 46, left: 18, width: 232, height: 680 },
    { width: 420, height: 320 },
    { width: 1280, height: 800 },
  );
  assert.equal(desktopRight.placement, "right");
  assert.ok(desktopRight.left >= 18 + 232 + 14);

  const desktopAbove = computeCalloutPosition(
    { top: 520, left: 320, width: 640, height: 220 },
    { width: 420, height: 320 },
    { width: 1280, height: 800 },
  );
  assert.equal(desktopAbove.placement, "above");
  assert.ok(desktopAbove.top + 320 <= 520);

  const mobileTop = computeCalloutPosition(
    { top: 520, left: 16, width: 340, height: 120 },
    { width: 340, height: 280 },
    { width: 390, height: 844 },
  );
  assert.equal(mobileTop.placement, "mobile-top");

  const mobileBottom = computeCalloutPosition(
    { top: 80, left: 16, width: 340, height: 120 },
    { width: 340, height: 280 },
    { width: 390, height: 844 },
  );
  assert.equal(mobileBottom.placement, "mobile-bottom");
});

test("resolveFeatureTour covers all routes including Credit, Sync, and Log Aktivitas", () => {
  const routes = [
    ["/", "home"],
    ["/transactions", "transactions"],
    ["/transactions/sync", "sync"],
    ["/transactions/balance", "sync-balance"],
    ["/settings/sync", "sync-sources"],
    ["/transactions/imports", "imports"],
    ["/transactions/automation", "automation"],
    ["/credit", "credit"],
    ["/assets", "assets"],
    ["/assets/investments", "investments"],
    ["/planning", "planning"],
    ["/insights", "insights"],
    ["/settings", "settings"],
    ["/settings/data", "settings-data"],
    ["/settings/catalogs/providers", "settings-catalogs"],
    ["/settings/security/passkeys", "settings-security"],
    ["/settings/activity-log", "settings-activity-log"],
  ];

  for (const [path, expectedKey] of routes) {
    const resolved = resolveFeatureTour(path);
    assert.ok(resolved, `Route ${path} resolves a tour`);
    assert.equal(resolved.key, expectedKey);
  }
});

test("every onboarding step provides structured guidance points and valid selectors", () => {
  for (const tour of Object.values(FEATURE_TOURS)) {
    assert.ok(tour.steps.length >= 1, `${tour.key} has steps`);
    for (const step of tour.steps) {
      assert.ok(step.badge.length > 0);
      assert.ok(step.title.length > 0);
      assert.ok(step.description.length >= 40, `${tour.key}:${step.title} has detailed description`);
      assert.ok(step.targetSelector && step.targetSelector.length > 0);
    }
  }

  const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(read("src/components/shared/layout/app-shell.tsx"), /data-tour="nav-rail"/);
  assert.match(read("src/components/shared/layout/quick-add.tsx"), /data-tour="quick-add"/);
  assert.match(read("src/components/home/home-overview.tsx"), /tour="home-kpis"/);
  assert.match(read("src/components/transactions/activity-filters.tsx"), /data-tour="transactions-sort"/);
  assert.match(read("src/components/credit/credit-overview.tsx"), /tour="credit-summary"/);
  assert.match(read("src/components/settings/activity-log-workspace.tsx"), /data-tour="audit-timeline"/);

  const html = renderToStaticMarkup(React.createElement(FeatureOnboarding));
  assert.match(html, /Panduan fitur Draft Email/);
});

test("tours open only from the ? button or the page menu", () => {
  const source = fs.readFileSync(new URL("../src/components/onboarding/feature-onboarding.tsx", import.meta.url), "utf8");
  assert.equal((source.match(/setOpen\(true\)/g) ?? []).length, 2);
  assert.match(source, /const onOpen = \(\) => \{ setStepIndex\(0\); setOpen\(true\); \};/); // menu "⋯" di ponsel
  assert.match(source, /function replayCurrentTour\(\) \{\s*setStepIndex\(0\);\s*setOpen\(true\);/);
  assert.doesNotMatch(source, /localStorage|Tampilkan ulang/);
});
