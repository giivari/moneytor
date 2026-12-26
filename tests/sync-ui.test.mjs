import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readableMoneyMarkup } from "./rendered-money.mjs";

const root = new URL("../", import.meta.url);
const stub = (code) => ({ format: "module", shortCircuit: true, source: code });

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/navigation" || specifier === "next/link") {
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
      return stub("export function usePathname(){ return globalThis.testPath ?? '/transactions/sync'; } export function useSearchParams(){ return new URLSearchParams(globalThis.testQuery ?? ''); } export function useRouter(){ return { push(){}, replace(){}, refresh(){} }; }");
    }
    if (url.endsWith("/next/link.js")) {
      return stub('import React from "react"; export function useLinkStatus(){ return { pending: false }; } export default function Link(props){ const { unstable_dynamicOnHover, prefetch, ...rest } = props; return React.createElement("a", rest); }');
    }
    if (url.endsWith(".css")) return stub("");
    if (url.endsWith("/components/shared/layout/app-link.tsx")) {
      return stub('import React from "react"; export function AppLink(props){ return React.createElement("a", props); }');
    }
    if (url.endsWith("/components/feature-onboarding.tsx")) {
      return stub("export function FeatureOnboarding(){ return null; }");
    }
    if (url.endsWith("/components/shared/layout/global-search.tsx")) {
      return stub("export function GlobalSearch(){ return null; }");
    }
    if (url.endsWith("/components/shared/layout/quick-add.tsx")) {
      return stub('import React from "react"; export function QuickAdd(){ return React.createElement("button", null, "Catat"); } export function QuickAddShortcut(){ return null; }');
    }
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

const { SyncWorkspace } = await import("../src/components/sync/sync-workspace.tsx");
const { HomeOverview } = await import("../src/components/home/home-overview.tsx");
const { AppShell } = await import("../src/components/shared/layout/app-shell.tsx");
const { DraftBadge } = await import("../src/components/shared/layout/draft-count.tsx");

const render = (el) => readableMoneyMarkup(renderToStaticMarkup(el));

test("AppShell keeps Sinkron directly under Transaksi on the rail, and the dock opens Sinkron in one tap", () => {
  const out = render(React.createElement(AppShell, null, React.createElement("div", null, "Konten")));
  const rail = /<nav class="app-rail"[\s\S]*?<\/nav>/.exec(out)[0];
  assert.deepEqual([...rail.matchAll(/class="nav-label">([^<]+)</g)].map((m) => m[1]), ["Beranda", "Transaksi", "Sinkron", "Aset", "Kredit", "Investasi", "Rencana", "Analitik", "Setelan"]);
  assert.match(rail, /href="\/transactions\/sync"[^>]*>[\s\S]*?Sinkron/);
  const dock = /<nav class="app-dock"[\s\S]*?<\/nav>/.exec(out)[0];
  assert.match(dock, /<a [^>]*href="\/transactions\/sync"[^>]*aria-current="page"/);
  assert.deepEqual([...dock.matchAll(/<(?:a|button) [^>]*class="dock-item"[\s\S]*?<\/(?:a|button)>/g)].map((m) => m[0].replace(/<[^>]*>/g, "").trim()), ["Beranda", "Transaksi", "Sinkron", "Lainnya"]);
  assert.match(dock, /<div id="dock-more-menu"[\s\S]*href="\/assets"/);
  assert.doesNotMatch(out, /Buku Mutasi|nav-count/);
});

test("the draft badge hides at zero, caps at 99+, and always tells screen readers the real count", () => {
  const badge = (count) => render(React.createElement(DraftBadge, { count }));
  assert.equal(badge(0), "");
  for (const [count, shown] of [[4, "4"], [99, "99"], [100, "99+"], [120, "99+"]]) {
    assert.match(badge(count), new RegExp(`<span aria-hidden="true">${shown.replace("+", "\\+")}</span><span class="sr-only">, ${count} draft menunggu</span>`));
  }
});

test("the layout reads the draft count only for a signed-in owner and never blocks or breaks the page", () => {
  const layout = fs.readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /\(await currentOwnerSession\(\)\) \? \(await readPendingSyncSummary\(\)\)\.count : 0/);
  assert.match(layout, /catch \{\s*return 0;/);
  assert.doesNotMatch(layout, /await pendingDraftCount\(\)/);
  const shell = fs.readFileSync(new URL("../src/components/shared/layout/app-shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /\["\/unlock", "\/recover", "\/enroll"\]\.includes\(pathname\)\) return <>\{children\}<\/>;[\s\S]*DraftCountProvider/);
});

test("Draft email, Cocokkan saldo and Sumber email are pages of their own, each with its heading and only its content", () => {
  const workspace = { ready: true, pendingCount: 0, mappings: [], bankAdminFees: [], drafts: [] };
  const contents = [["drafts", "/transactions/sync", "Draft email", /Antrean draft bersih/], ["balance", "/transactions/balance", "Cocokkan saldo", /Biaya admin/i], ["sources", "/settings/sync", "Sumber email", /fetchDynamicGmailQuery/]];
  try {
    for (const [view, path, title, own] of contents) {
      globalThis.testPath = path;
      const out = render(React.createElement(SyncWorkspace, { view, workspace, assets: [], categories: [] }));
      assert.match(out, new RegExp(`<h1>${title}</h1>`));
      assert.match(out, new RegExp(`href="${path}"[^>]*aria-current="page"[^>]*><span>${title}<`));
      assert.equal(out.split('aria-current="page"').length - 1, 1);
      for (const [other, , , content] of contents) (other === view ? assert.match : assert.doesNotMatch)(out, content, `${view}: ${other}`);
      assert.equal(own.test(out), true);
      const page = fs.readFileSync(new URL(`../src/app${path}/page.tsx`, import.meta.url), "utf8");
      assert.ok(page.includes(`syncPage("${view}")`) && page.includes(`title: "${title}"`));
    }
  } finally { delete globalThis.testPath; }
});

test("old place names are gone from the interface", () => {
  const files = fs.readdirSync(new URL("../src/", import.meta.url), { recursive: true }).map(String).map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /^(?:components|app)\/.*\.tsx?$/.test(f) && !f.startsWith("app/api/"));
  assert.ok(files.length > 100);
  for (const file of files)
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"),
      /Buku Mutasi|Semua Mutasi|Mutasi terakhir|Otomatisasi (?:&|&amp;) Jadwal|Rekap Dompet (?:&|&amp;) Admin|Skrip Gmail<|Rekening (?:&|&amp;) Aset|Kredit (?:&|&amp;) Talangan|Portofolio Investasi"|title="Perencanaan"|(?:ke|>) ?Settings\b/, file);
});

test("SyncWorkspace renders pending email drafts with Shopee enrichment, and the Gmail setup page", () => {
  const workspace = {
    ready: true,
    pendingCount: 1,
    mappings: [],
    bankAdminFees: [
      {
        assetId: "55555555-5555-4555-8555-555555555551",
        assetName: "Mandiri Contoh",
        currency: "IDR",
        exponent: 0,
        adminFeeMinor: "12500",
        autoPostAdminFee: false,
        recordedThisMonth: false,
        recordedActivityId: null,
        recordedOccurredAt: null,
        recordedOn: null,
        schedule: null,
      },
    ],
    drafts: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        externalKey: "bni_wondr:REF001",
        provider: "bni_wondr",
        kind: "expense",
        status: "pending",
        occurredAt: "2026-12-06T02:34:31.000Z",
        amountMinor: "269827",
        feeMinor: "0",
        currency: "IDR",
        exponent: 0,
        merchantName: "Shopee · Produk Contoh",
        referenceCode: "REF001",
        accountHint: "789",
        suggestedAssetId: "22222222-2222-4222-8222-222222222222",
        suggestedCategoryId: null,
        note: "wondr BNI · QRIS",
        enrichmentNote: "Pesanan #2612070000ABCD · Produk Contoh",
        confirmedActivityId: null,
        resolvedAt: null,
        createdAt: "2026-12-06T02:35:00.000Z",
      },
    ],
  };
  const assets = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      displayName: "BNI Contoh",
      currency: "IDR",
      exponent: 0,
      assetTypeId: "t1",
      assetTypeName: "Rekening",
      assetGroupId: null,
      assetGroupName: null,
      providerId: null,
      providerName: null,
      paymentNetworkId: null,
      normallyLiquid: true,
      normallySpendable: true,
      safeSuffix: "789",
      note: null,
      isActive: true,
      openingMinor: "0",
      balanceMinor: "1000000",
      assetClass: "asset",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      displayName: "Tunai Dompet",
      currency: "IDR",
      exponent: 0,
      assetTypeId: "t2",
      assetTypeName: "Tunai",
      assetGroupId: null,
      assetGroupName: null,
      providerId: null,
      providerName: null,
      paymentNetworkId: null,
      normallyLiquid: true,
      normallySpendable: true,
      safeSuffix: null,
      note: null,
      isActive: true,
      openingMinor: "0",
      balanceMinor: "210000",
      assetClass: "asset",
    },
  ];
  const categories = [
    {
      id: "44444444-4444-4444-8444-444444444444",
      displayName: "Belanja Harian",
      systemKey: null,
      isBuiltIn: false,
      isActive: true,
      appliesTo: "expense",
      parentId: null,
    },
    {
      id: "55555555-5555-4555-8555-555555555555",
      displayName: "Makanan & minuman",
      systemKey: null,
      isBuiltIn: false,
      isActive: true,
      appliesTo: "expense",
      parentId: null,
    },
    {
      id: "66666666-6666-4666-8666-666666666666",
      displayName: "Kopi & camilan",
      systemKey: null,
      isBuiltIn: false,
      isActive: true,
      appliesTo: "expense",
      parentId: "55555555-5555-4555-8555-555555555555",
    },
  ];

  const out = render(React.createElement(SyncWorkspace, { view: "drafts", workspace, assets, categories }));
  assert.match(out, /<h1>Draft email<\/h1>/);
  const sources = render(React.createElement(SyncWorkspace, { view: "sources", workspace, assets, categories }));
  assert.match(sources, /Bank \/ E-Wallet Lain/);
  assert.match(sources, /fetchDynamicGmailQuery/);
  assert.match(out, /Shopee · Produk Contoh/);
  assert.match(out, /Digabung otomatis dengan rincian Shopee/);
  assert.match(out, /Rp269\.827/);
  assert.match(out, />Catat<\/button>/);
  assert.match(out, />Ubah<\/button>/);
  assert.match(out, />Abaikan<\/button>/);
  assert.match(out, /Makanan &amp; minuman/);
  assert.doesNotMatch(out, /Kopi &amp; camilan/);
  assert.doesNotMatch(out, /Biaya admin \(opsional\)/);
  const balance = render(React.createElement(SyncWorkspace, { view: "balance", workspace, assets, categories }));
  assert.match(balance, /Biaya Admin Bank Bulanan/);
  assert.match(balance, /Belum dicatat/);
  assert.match(balance, /Catat Admin/);
  assert.match(balance, /Rekap Sisa Dompet \(Tunai\)/);
  assert.match(sources, /SYNC_INGEST_SECRET/);
  const assetFormSource = fs.readFileSync(new URL("../src/components/assets/asset-form-dialog.tsx", import.meta.url), "utf8");
  assert.match(assetFormSource, /Pantau transaksi otomatis dari Gmail untuk rekening ini/);
  assert.match(assetFormSource, /asset-sync-save/);
  const draftListSource = fs.readFileSync(new URL("../src/components/sync/sync-draft-list.tsx", import.meta.url), "utf8");
  assert.match(draftListSource, /allowedKinds: \["expense", "income", "transfer", "repay", "refund"\]/);
  assert.match(draftListSource, /link-confirmed/);
  assert.doesNotMatch(draftListSource, /sync-draft-details/);
});

test("SyncWorkspace displays Sub-kategori select alongside parent Kategori when a child category is selected", () => {
  const workspace = {
    ready: true,
    pendingCount: 1,
    mappings: [],
    bankAdminFees: [
      {
        assetId: "55555555-5555-4555-8555-555555555551",
        assetName: "Mandiri Contoh",
        currency: "IDR",
        exponent: 0,
        adminFeeMinor: "12500",
        autoPostAdminFee: false,
        recordedThisMonth: false,
        recordedActivityId: null,
        recordedOccurredAt: null,
        recordedOn: null,
        schedule: null,
      },
    ],
    drafts: [
      {
        id: "11111111-1111-4111-8111-111111111112",
        externalKey: "mandiri_livin:REF002",
        provider: "mandiri_livin",
        kind: "expense",
        status: "pending",
        occurredAt: "2026-12-06T03:00:00.000Z",
        amountMinor: "25000",
        feeMinor: "0",
        currency: "IDR",
        exponent: 0,
        merchantName: "Kopi Contoh",
        referenceCode: "REF002",
        accountHint: "9510",
        suggestedAssetId: null,
        suggestedCategoryId: "66666666-6666-4666-8666-666666666666",
        note: "Livin' Mandiri · QRIS",
        enrichmentNote: null,
        confirmedActivityId: null,
        resolvedAt: null,
        createdAt: "2026-12-06T03:01:00.000Z",
      },
    ],
  };
  const categories = [
    {
      id: "55555555-5555-4555-8555-555555555555",
      displayName: "Makanan & minuman",
      systemKey: null,
      isBuiltIn: false,
      isActive: true,
      appliesTo: "expense",
      parentId: null,
    },
    {
      id: "66666666-6666-4666-8666-666666666666",
      displayName: "Kopi & camilan",
      systemKey: null,
      isBuiltIn: false,
      isActive: true,
      appliesTo: "expense",
      parentId: "55555555-5555-4555-8555-555555555555",
    },
  ];

  const out = render(React.createElement(SyncWorkspace, { view: "drafts", workspace, assets: [], categories }));
  assert.match(out, /aria-label="Kategori"/);
  assert.match(out, /aria-label="Sub-kategori"/);
  assert.match(out, /Makanan &amp; minuman/);
  assert.match(out, /Kopi &amp; camilan/);
});

test("HomeOverview displays pendingSync alert card linking to /transactions/sync when drafts wait", () => {
  const snapshot = {
    throughDay: "2027-01-06",
    planningReady: true,
    currencies: [
      {
        currency: "IDR",
        exponent: 0,
        totalMinor: "1000000",
        netWorthMinor: "1000000",
        liabilitiesMinor: "0",
        creditDebtMinor: "0",
        eligibleMinor: "1000000",
        reservedMinor: "0",
        coveredMinor: "0",
        liquidMinor: "1000000",
        spendableMinor: "1000000",
        expenseMinor: "0",
        availableMinor: "1000000",
        dueMinor: "0",
        uncoveredMinor: "0",
        unpricedCount: 0,
      },
    ],
    assets: [
      {
        id: "a1",
        displayName: "Mandiri Contoh",
        providerName: "Bank",
        assetTypeName: "Rekening",
        currency: "IDR",
        exponent: 0,
        balanceMinor: "1000000",
        normallyLiquid: true,
        normallySpendable: true,
        isActive: true,
      },
    ],
    investment: { hasHoldings: false, totals: [] },
    recent: [],
    pendingSync: {
      count: 2,
      items: [
        {
          id: "d1",
          provider: "mandiri_livin",
          kind: "expense",
          occurredAt: "2026-12-06T03:47:32.000Z",
          amountMinor: "80000",
          feeMinor: "0",
          currency: "IDR",
          exponent: 0,
          merchantName: "Toko Roti Contoh",
          enrichmentNote: null,
        },
      ],
    },
  };
  const out = render(React.createElement(HomeOverview, { snapshot, date: "Senin, 7 Desember 2026" }));
  assert.match(out, /Draft email \(2\)/);
  assert.match(out, /Toko Roti Contoh/);
  assert.match(out, /Rp80\.000/);
  assert.match(out, /href="\/transactions\/sync"/);
});

const { WalletRecapPanel } = await import("../src/components/sync/wallet-recap-panel.tsx");
const jakartaDay = (at) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

test("wallet recap starts without an account and cannot be filled in until one is chosen", () => {
  const account = (id, displayName, assetTypeName) => ({ id, displayName, assetTypeName, currency: "IDR", exponent: 0, isActive: true, assetClass: "asset", note: null, balanceMinor: "5000" });
  const out = render(React.createElement(WalletRecapPanel, { categories: [], assets: [account("a1", "Bank Contoh", "Rekening bank"), account("a2", "ShopeePay", "Dompet digital"), account("a3", "Uang saku", "Tunai")] }));
  assert.match(out, /<option value="" disabled="" selected="">Pilih akun<\/option>/);
  assert.doesNotMatch(out, /<option value="a[123]" selected/);
  assert.deepEqual([...out.matchAll(/<option value="(a\d)"/g)].map((match) => match[1]), ["a3", "a1", "a2"]);
  assert.match(out, /<input[^>]*disabled=""[^>]*placeholder="Pilih akun lebih dulu"/);
  assert.match(out, /<button type="submit"[^>]*disabled=""/);
});

test("Catat Admin is disabled once this month is recorded, with a separate way to record again", () => {
  const today = jakartaDay(new Date());
  const show = (extra) => render(React.createElement(WalletRecapPanel, { assets: [], categories: [], bankAdminFees: [{ assetId: "a1", assetName: "Bank Contoh", currency: "IDR", exponent: 0, adminFeeMinor: "12500",
    autoPostAdminFee: false, schedule: null, recordedThisMonth: false, recordedActivityId: null, recordedOccurredAt: null, recordedOn: null, ...extra }] }));
  const main = (out) => out.match(/<button[^>]*finance-secondary sync-btn-compact[^>]*>/)[0];
  const open = show({}); assert.doesNotMatch(main(open), /disabled/); assert.doesNotMatch(open, /Catat lagi/);
  const recorded = show({ recordedThisMonth: true, recordedActivityId: "x", recordedOccurredAt: new Date().toISOString(), recordedOn: today });
  assert.match(main(recorded), /disabled=""/); assert.match(recorded, /aria-label="Catat lagi biaya admin Bank Contoh"/);
  assert.match(show({ schedule: { nextOn: "2027-01-05" } }), /Jadwal otomatis aktif, berikutnya 5 Januari 2027/);
  const undated = show({ schedule: { nextOn: null } }); assert.match(undated, /Jadwal otomatis aktif/); assert.doesNotMatch(undated, /berikutnya/);
});

test("drafts without a matched account show an empty required choice and a disabled Catat for every kind", () => {
  const account = (id, displayName, currency = "IDR") => ({ id, displayName, currency, exponent: 0, isActive: true, assetClass: "asset", assetTypeName: "Rekening", note: null, balanceMinor: "0" });
  const assets = [account("a1", "BCA Pertama"), account("a2", "Mandiri Kedua"), account("a3", "Rekening Dolar", "USD")];
  const show = (kind, extra = {}) => {
    const draft = { id: "d1", externalKey: "k", provider: "bni_wondr", kind, status: "pending", occurredAt: "2026-12-06T02:34:31.000Z", amountMinor: "1000", feeMinor: "0",
      currency: "IDR", exponent: 0, merchantName: "Toko", referenceCode: null, accountHint: null, suggestedAssetId: null, suggestedCategoryId: null, note: null, enrichmentNote: null,
      confirmedActivityId: null, resolvedAt: null, createdAt: "2026-12-06T02:35:00.000Z", ...extra };
    const out = render(React.createElement(SyncWorkspace, { view: "drafts", workspace: { ready: true, pendingCount: 1, mappings: [], bankAdminFees: [], drafts: [draft] }, assets, categories: [] }));
    return out.slice(out.indexOf("sync-draft-card"), out.indexOf("</article>"));
  };
  const catat = (card) => card.match(/<button[^>]*finance-secondary sync-btn-compact[^>]*>/)[0];
  for (const kind of ["expense", "income", "transfer"]) {
    const card = show(kind);
    assert.match(catat(card), /disabled=""/, kind);
    assert.match(card, /id="sync-account-issue-d1"/, kind);
    assert.doesNotMatch(card, /<option[^>]*value="a[123]"[^>]*selected/, kind);
    assert.doesNotMatch(card, /Rekening Dolar/, kind);
  }
  for (const kind of ["expense", "income"]) {
    const card = show(kind, { suggestedAssetId: "a2" });
    assert.doesNotMatch(catat(card), /disabled/, kind);
    assert.match(card, /<option value="a2" selected="">Mandiri Kedua/, "akun hasil pencocokan terlihat");
    assert.match(card, /<option value="a1">BCA Pertama/, "dan masih bisa diganti");
  }
  assert.match(catat(show("transfer", { suggestedAssetId: "a2" })), /disabled=""/);
  assert.match(show("expense", { currency: "EUR" }), /Belum ada akun aktif bermata uang EUR/);
});
