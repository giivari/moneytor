import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { folders } from "../src/components/shared/layout/navigation.ts";

const root = new URL("../", import.meta.url);
const stub = (code) => ({ format: "module", shortCircuit: true, source: code });

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/link" || specifier === "next/navigation") return next(`${specifier}.js`, context);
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

const { ActivityLogWorkspace } = await import("../src/components/settings/activity-log-workspace.tsx");

test("Setelan lists Log aktivitas, and its page builds the list from the same source as the panel", () => {
  assert.ok(folders.settings.views.some((item) => item.href === "/settings/activity-log" && item.label === "Log aktivitas"));
  const settingsPage = fs.readFileSync(new URL("../src/app/settings/page.tsx", import.meta.url), "utf8");
  assert.match(settingsPage, /folderGroups\(folders\.settings!\)/);
});

test("ActivityLogWorkspace speaks plainly: day bands, module, sentence, and actor; codes stay in the detail", () => {
  const html = renderToStaticMarkup(
    React.createElement(ActivityLogWorkspace, {
      initial: {
        ready: true,
        next: null,
        stats: {
          total: 12,
          last24Hours: 4,
          byDomain: { transaction: 8, sync: 4 },
        },
        items: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            createdAt: "2026-12-07T03:45:00.000Z",
            cursorTime: "2026-12-07T03:45:00.000Z",
            domain: "sync",
            action: "sync_ingest",
            actor: "sync_webhook",
            status: "success",
            summary: "Menerima webhook Gmail (2 email: 1 draft baru, 1 digabung)",
            entityType: "sync_batch",
            entityId: null,
            metadata: { total: 2, created: 1, merged: 1 },
          },
        ],
      },
    }),
  );

  assert.match(html, /24 jam terakhir/); assert.match(html, /Total tercatat/); assert.match(html, /Per modul: Transaksi 8, Sinkron 4\./);
  assert.match(html, /<h2 class="list-band">[^<]*7 Des[^<]*<\/h2>/); assert.match(html, />10[.:]45</);
  assert.match(html, /<strong title="Menerima 2 email: 1 draft baru, 1 digabung">/); assert.match(html, /Sinkron/); assert.match(html, />Email masuk</);
  // Kode aksi, ID, dan metadata hanya di panel rincian; filter tetap satu baris.
  assert.doesNotMatch(html, /sync_ingest|webhook Gmail|sync_batch|<table/);
  for (const label of ["Filter modul", "Filter pelaku", "Cari di log"]) assert.ok(html.includes(`aria-label="${label}`), label);
  const source = fs.readFileSync(new URL("../src/components/settings/activity-log-workspace.tsx", import.meta.url), "utf8");
  for (const text of ['["Kode aksi", entry.action]', '["ID objek", entry.entityId]', "entry.metadata", '["Kalimat asli", entry.summary]']) assert.ok(source.includes(text), text);
  assert.match(source, /label: "Segarkan"[^\n]*more: true/); assert.match(source, /label: "Ekspor halaman ini"[^\n]*more: true/);
});

test("ActivityLogWorkspace displays migration notice when audit table is not yet installed", () => {
  const html = renderToStaticMarkup(
    React.createElement(ActivityLogWorkspace, {
      initial: {
        ready: false,
        next: null,
        items: [],
      },
    }),
  );
  assert.match(html, /029_backfill_activity_audit_log\.sql/);
  assert.match(html, /Belum ada aktivitas yang cocok/);
});

test("plain log sentences keep names and amounts; an unknown sentence is shown as it is", async () => {
  const { plainSummary } = await import("../src/lib/audit/plain-summary.ts");
  for (const [stored, shown] of [
    ["Mencatat transaksi expense: Makan siang", "Mencatat pengeluaran: Makan siang"], ["Mengoreksi transaksi income", "Mengubah pemasukan"], ["Transaksi dibatalkan (transfer)", "Membatalkan transfer"],
    ["Mengabaikan draft sinkronisasi", "Melewati draft email"], ["Operasi investasi: price-refresh", "Memperbarui harga pasar"], ["Operasi investasi: belum-dikenal", "Operasi investasi: belum-dikenal"], ["Kalimat baru", "Kalimat baru"],
  ]) assert.equal(plainSummary({ summary: stored }), shown);
});
