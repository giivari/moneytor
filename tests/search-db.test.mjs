import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { resolveSource } from "./source-resolver.mjs";

// Pencarian dulu hanya melihat 50 transaksi terbaru (T8). Tes ini memakai 5.000, dan yang dicari adalah yang tertua.
const name = process.env.MONEYTOR_SEARCH_DB_TEST;
const BULK = 5000;

test("search covers every active transaction on disposable PostgreSQL", { skip: !/^moneytor_composable_verify_\d+$/.test(name ?? "") }, async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.pathname, `/${name}`); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, process.env.MONEYTOR_DB_TEST_PORT ?? "55433");
  const admin = new pg.Client({ connectionString: url.toString() }); await admin.connect();
  const schema = `search_${randomUUID().replaceAll("-", "")}`; let pool, hooks;
  const logged = [], original = {};
  try {
    await admin.query(`CREATE SCHEMA ${schema}`); await admin.query(`SET search_path TO ${schema}`);
    for (const file of (await readdir(new URL("../db/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort())
      await admin.query(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
    url.searchParams.set("options", `-c search_path=${schema}`); process.env.DATABASE_URL = url.toString();
    process.env.MONETA_ORIGIN = "http://localhost:3000";
    globalThis.searchSession = true;
    hooks = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/session") return { url: "data:text/javascript,const s={credentialId:'disposable'};export async function requireOwnerSession(){if(!globalThis.searchSession)throw Error('no session');return s};export async function currentOwnerSession(){return globalThis.searchSession?s:null}", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      return next(resolveSource(specifier, context) ?? specifier, context);
    } });
    const finance = await import("../src/lib/finance/service.ts");
    const { insertAssetWithOpening } = await import("../src/lib/repositories/assets.ts");
    const { POST } = await import("../src/app/api/finance/search/route.ts");
    const { NextRequest } = await import("next/server.js");
    pool = (await import("../src/lib/db/pool.ts")).database();
    for (const method of ["log", "info", "warn", "error"]) { original[method] = console[method]; console[method] = (...args) => logged.push(args.join(" ")); }
    const send = (body, headers = {}) => POST(new NextRequest("http://localhost:3000/api/finance/search", {
      method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
    const search = async (query, options = {}) => { const response = await send({ query, ...options }), data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data; };
    const notes = async (query, options) => (await search(query, options)).items.map((item) => item.note);

    const type = (await admin.query("SELECT id FROM asset_types WHERE system_key='bank_account'")).rows[0].id;
    const fee = (await admin.query("SELECT id FROM additional_charge_types WHERE system_key='admin_fee'")).rows[0].id;
    const category = (await admin.query("SELECT id,display_name FROM transaction_categories WHERE applies_to='expense' AND is_active ORDER BY id LIMIT 1")).rows[0];
    await admin.query("INSERT INTO currencies (code,display_name,minor_unit_exponent) VALUES ('USD','Dolar',2) ON CONFLICT DO NOTHING");
    const account = (displayName, currency = "IDR") => insertAssetWithOpening({ displayName, currency, assetTypeId: type, normallyLiquid: true, normallySpendable: true,
      openingAmountMinor: 1_000_000_000n, openingEffectiveAt: new Date("2010-01-01") });
    const [bulk, bank, wallet, dollar] = [await account("Rekening massal"), await account("Bank Zamrud"), await account("Dompet Nilam"), await account("Kas Dolar", "USD")];
    let day = 0;
    const post = (draft) => finance.postActivity({ kind: "expense", sourceAssetId: bank, occurredAt: new Date(Date.UTC(2011, 0, 1 + day++)).toISOString(), ...draft }, randomUUID());
    // Semua yang dicari di bawah ini lebih tua daripada 5.000 transaksi massal.
    await post({ amountMinor: "23000", note: "Kopi susu gang", categoryId: category.id });
    await post({ amountMinor: "50000", note: "Kopi biji" });
    await post({ amountMinor: "20500", note: "Servis A07", charges: [{ typeId: fee, amountMinor: "2500" }] });
    await post({ amountMinor: "71000", note: "Diskon 100%_murni" });
    await post({ amountMinor: "72000", note: "O'Brien \"kutip\"; DROP TABLE assets;--" });
    await post({ kind: "transfer", amountMinor: "81000", destinationAssetId: wallet, note: "Pindah saldo" });
    await post({ sourceAssetId: dollar, amountMinor: "1250", note: "Langganan luar" });
    await post({ sourceAssetId: dollar, amountMinor: "2300000", note: "Laptop luar" });
    const voided = await post({ amountMinor: "91000", note: "Safir batal" });
    const corrected = await post({ amountMinor: "92000", note: "Safir lama" });
    await finance.voidActivity(voided, randomUUID());
    await finance.replaceActivity(corrected, { kind: "expense", sourceAssetId: bank, amountMinor: "93000", occurredAt: "2011-03-01T00:00:00.000Z", note: "Safir baru" }, randomUUID());
    // Baris massal ditulis langsung: yang diuji adalah pembacaan, dan lewat pencatatan biasa butuh beberapa menit.
    await admin.query("SET session_replication_role=replica");
    await admin.query(`INSERT INTO financial_activities (id,kind,base_amount_minor,currency_code,source_asset_id,occurred_at,note,status)
      SELECT gen_random_uuid(),'expense',1000000+n,'IDR',$1,'2020-01-01'::timestamptz+(n/3)*interval '1 hour','Massal nomor '||n||repeat(' catatan panjang',n%6),'posted' FROM generate_series(1,${BULK}) n`, [bulk]);
    await admin.query("SET session_replication_role=DEFAULT"); await admin.query("ANALYZE financial_activities");

    await t.test("the oldest rows are found by note, category, either account and amount", async () => {
      assert.deepEqual(await notes("SUSU gang"), ["Kopi susu gang"]);
      assert.ok((await notes(category.display_name)).includes("Kopi susu gang"));
      assert.equal((await search("zamrud")).total, 7);
      assert.deepEqual(await notes("nilam"), ["Pindah saldo"]);
      for (const query of ["23000", "23.000", "Rp 23.000", "Rp23.000"]) assert.deepEqual((await notes(query)).sort(), ["Kopi susu gang", "Laptop luar", "Servis A07"], query);
      assert.deepEqual(await notes("20.500"), ["Servis A07"]);
    });
    await t.test("words combine text and amount, and numbers also match text", async () => {
      assert.deepEqual(await notes("kopi 23.000"), ["Kopi susu gang"]);
      assert.deepEqual(await notes("23.000 zamrud kopi"), ["Kopi susu gang"]);
      assert.deepEqual(await notes("kopi 50.001"), []);
      assert.deepEqual(await notes("a07"), ["Servis A07"]);
      const partial = await search("23"); // "23" hanya cocok sebagai teks; Rp23.000 tidak ikut.
      assert.ok(partial.total > 0 && partial.items.every((item) => item.note.includes("23")));
    });
    await t.test("USD amounts are read with two decimals", async () => {
      for (const query of ["12,50", "12.50", "12,5", "USD 12,50"]) assert.deepEqual(await notes(query), ["Langganan luar"], query);
      assert.deepEqual(await notes("1250"), await notes("massal 1250"));
      assert.deepEqual(await notes("luar 23.000,00"), ["Laptop luar"]);
    });
    await t.test("wildcards, quotes and SQL are plain text", async () => {
      assert.deepEqual(await notes("100%_"), ["Diskon 100%_murni"]);
      assert.deepEqual(await notes("%_"), ["Diskon 100%_murni"]);
      assert.equal((await search("%%")).total, 0); assert.equal((await search("__")).total, 0);
      assert.deepEqual(await notes("o'brien \"kutip\";"), ["O'Brien \"kutip\"; DROP TABLE assets;--"]);
      assert.equal((await search("' OR 1=1 --")).total, 0);
    });
    await t.test("corrected and voided rows appear only on request, with their status", async () => {
      assert.deepEqual(await notes("safir"), ["Safir baru"]);
      const all = await search("safir", { history: true });
      assert.equal(all.total, 3);
      assert.deepEqual(Object.fromEntries(all.items.map((item) => [item.note, item.status])), { "Safir baru": "posted", "Safir lama": "superseded", "Safir batal": "voided" });
      assert.deepEqual(await finance.listActivities(false, 1, {}, { id: voided }), []);
      assert.equal((await finance.listActivities(true, 1, {}, { id: voided }))[0].id, voided);
    });
    await t.test("paging walks every result once, in both directions, and the kind filter narrows the total", async () => {
      for (const direction of ["desc", "asc"]) {
        const seen = []; let after;
        for (;;) { const page = await search("massal 77", { direction, after }); seen.push(...page.items.map((item) => item.id)); assert.ok(page.items.length <= 50); if (!page.next) { assert.equal(seen.length, page.total); break; } after = page.next; }
        assert.ok(seen.length > 50); assert.equal(new Set(seen).size, seen.length);
      }
      assert.equal((await search("zamrud", { kind: "transfer" })).total, 1);
      const small = await search("massal", { limit: 6 }); assert.equal(small.items.length, 6); assert.equal(small.total, BULK);
    });
    await t.test("bad requests are refused without echoing the query", async () => {
      globalThis.searchSession = false; assert.equal((await send({ query: "rahasia" })).status, 401); globalThis.searchSession = true;
      assert.equal((await send({ query: "rahasia" }, { origin: "http://evil.example" })).status, 400);
      for (const body of [{}, { query: 5 }, { query: "a" }, { query: "rahasia".repeat(20) }, { query: "rahasia", limit: 51 }, { query: "rahasia", kind: "x" }, { query: "rahasia", after: { at: "x", id: "y" } }, "{"]) {
        const response = await send(body); assert.equal(response.status, 400); assert.doesNotMatch(await response.text(), /rahasia/);
      }
    });
    await t.test("a database failure is generic and nothing is logged", async () => {
      await admin.query("ALTER TABLE assets RENAME COLUMN display_name TO hidden_name");
      try { const response = await send({ query: "rahasia" }); assert.equal(response.status, 500); assert.deepEqual(await response.json(), { error: "Pencarian gagal. Coba lagi." }); }
      finally { await admin.query("ALTER TABLE assets RENAME COLUMN hidden_name TO display_name"); }
      assert.deepEqual(logged, []);
    });
    await t.test("5,000 rows answer quickly", async () => {
      let started = performance.now(); await finance.listActivities(false, 51); started = performance.now() - started;
      t.diagnostic(`daftar biasa tanpa pencarian, sebagai pembanding: ${started.toFixed(0)} ms`);
      for (const query of ["massal", "tidakada", "1.234.567", "satu dua tiga empat lima"]) {
        const times = [];
        for (let i = 0; i < 7; i++) { const started = performance.now(); await search(query); times.push(performance.now() - started); }
        const median = times.sort((a, b) => a - b)[3];
        t.diagnostic(`"${query}": median ${median.toFixed(0)} ms, terlama ${times[6].toFixed(0)} ms`);
        assert.ok(median < 300, `${query} terlalu lama: ${median} ms`);
      }
    });
  } finally {
    Object.assign(console, original);
    await pool?.end(); hooks?.deregister(); await admin.query("SET search_path TO public"); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  }
});
