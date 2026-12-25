import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { resolveSource } from "./source-resolver.mjs";

// Ekspor dan snapshot pernah berhenti di 500 transaksi tanpa pemberitahuan (T9). Tes ini memakai lebih dari 1.000.
const name = process.env.MONEYTOR_EXPORT_DB_TEST;
const BULK = Number(process.env.EXPORT_TEST_ROWS ?? 1200);

/** Pembaca CSV minimal: cukup untuk berkas yang dihasilkan toCsvDocument. */
function parseCsv(text) {
  const rows = [[]];
  for (const match of text.replace(/^\uFEFF/, "").matchAll(/("(?:[^"]|"")*"|[^,\r\n]*)(,|\r\n|$)/g)) {
    if (match.index === text.length) break;
    rows.at(-1).push(match[1].startsWith('"') ? match[1].slice(1, -1).replaceAll('""', '"') : match[1]);
    if (match[2] === "\r\n") rows.push([]);
  }
  return rows.filter((row) => row.length > 1);
}

test("exports cover every transaction on disposable PostgreSQL", { skip: !/^moneytor_composable_verify_\d+$/.test(name ?? "") }, async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.pathname, `/${name}`); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, process.env.MONEYTOR_DB_TEST_PORT ?? "55433");
  const admin = new pg.Client({ connectionString: url.toString() }); await admin.connect();
  const schema = `export_${randomUUID().replaceAll("-", "")}`; let pool, hooks;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`); await admin.query(`SET search_path TO ${schema}`);
    for (const file of (await readdir(new URL("../db/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort())
      await admin.query(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
    url.searchParams.set("options", `-c search_path=${schema}`); process.env.DATABASE_URL = url.toString();
    hooks = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/session") return { url: "data:text/javascript,const s={credentialId:'disposable'};export async function requireOwnerSession(){return s};export async function currentOwnerSession(){return s}", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      return next(resolveSource(specifier, context) ?? specifier, context);
    } });
    const finance = await import("../src/lib/finance/service.ts");
    const { insertAssetWithOpening } = await import("../src/lib/repositories/assets.ts");
    const { parseXlsxBuffer } = await import("../src/lib/imports/parser.ts");
    const { exportFullSnapshotJson } = await import("../src/lib/exports/service.ts");
    const { verifySnapshotIntegrity } = await import("../src/lib/ops/backup-integrity.ts");
    const { GET } = await import("../src/app/api/exports/[operation]/route.ts");
    const { NextRequest } = await import("next/server.js");
    pool = (await import("../src/lib/db/pool.ts")).database();
    const download = (query) => GET(new NextRequest(`http://localhost/api/exports/download?${query}`), { params: Promise.resolve({ operation: "download" }) });

    const type = (await admin.query("SELECT id FROM asset_types WHERE system_key='bank_account'")).rows[0].id;
    const fee = (await admin.query("SELECT id FROM additional_charge_types WHERE system_key='admin_fee'")).rows[0].id;
    await admin.query("INSERT INTO currencies (code,display_name,minor_unit_exponent) VALUES ('EUR','Euro',2) ON CONFLICT DO NOTHING");
    const account = (displayName, currency) => insertAssetWithOpening({ displayName, currency, assetTypeId: type, normallyLiquid: true, normallySpendable: true,
      openingAmountMinor: 1_000_000_000n, openingEffectiveAt: new Date("2020-01-01") });
    // Empat jalur dengan akun sendiri: pencatatan berjalan bersamaan tanpa saling menunggu kunci akun.
    const lanes = [];
    for (let n = 0; n < 4; n++) lanes.push({ bank: await account(`Bank uji ${n}`, "IDR"), wallet: await account(`Dompet uji ${n}`, "IDR"), euro: await account(`Euro uji ${n}`, "EUR") });
    const draft = (i) => {
      const { bank, wallet, euro } = lanes[i % lanes.length];
      const base = { amountMinor: String(10_000 + i), occurredAt: new Date(Date.UTC(2023, 0, 1, 3) + i * 86_400_000 / 2).toISOString(), note: `Uji ${i}, "kutip"` };
      if (i % 40 === 0) return { ...base, kind: "expense", sourceAssetId: euro };
      if (i % 5 === 0) return { ...base, kind: "income", destinationAssetId: bank };
      if (i % 7 === 0) return { ...base, kind: "transfer", sourceAssetId: bank, destinationAssetId: wallet, transferFeeMinor: "2500" };
      return { ...base, kind: "expense", sourceAssetId: bank, charges: i % 3 ? [] : [{ typeId: fee, amountMinor: "1000" }] };
    };
    const ids = [];
    await Promise.all(lanes.map(async (_, lane) => { for (let i = lane; i < BULK; i += lanes.length) ids[i] = await finance.postActivity(draft(i), randomUUID()); }));
    // Yang tertua ikut dibatalkan dan dikoreksi: dulu justru baris inilah yang hilang.
    await finance.voidActivity(ids[1], randomUUID());
    await finance.replaceActivity(ids[2], { ...draft(2), amountMinor: "77777" }, randomUUID());

    const expected = (await admin.query(`SELECT f.currency_code AS currency, CASE f.status WHEN 'posted' THEN 'Aktif' WHEN 'voided' THEN 'Dibatalkan' ELSE 'Dikoreksi' END AS status,
        f.kind, count(*)::int AS rows, sum(f.base_amount_minor)::text AS base, sum(COALESCE(c.total,0))::text AS charges
      FROM financial_activities f LEFT JOIN (SELECT activity_id,sum(amount_minor) AS total FROM activity_charges GROUP BY activity_id) c ON c.activity_id=f.id
      GROUP BY 1,2,3 ORDER BY 1,2,3`)).rows;
    const databaseRows = expected.reduce((sum, row) => sum + row.rows, 0);
    assert.equal(databaseRows, BULK + 1);
    const KIND = { Pemasukan: "income", Pengeluaran: "expense", Transfer: "transfer" };
    /** Menjumlahkan sel nominal berkas dengan bigint, dikelompokkan sama seperti query di atas. */
    const summarize = (rows) => {
      const groups = new Map();
      const minor = (cell, currency) => { const [whole, part = ""] = String(cell).split("."); return BigInt(whole + (currency === "EUR" ? part.padEnd(2, "0") : "")); };
      for (const row of rows) {
        const key = [row[9], row[2], KIND[row[1]]].join("|"), group = groups.get(key) ?? { rows: 0, base: 0n, charges: 0n };
        group.rows++; group.base += minor(row[6], row[9]); group.charges += minor(row[7], row[9]); groups.set(key, group);
      }
      return Object.fromEntries([...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, g]) => [key, [g.rows, String(g.base), String(g.charges)]]));
    };
    const wanted = Object.fromEntries(expected.map((r) => [[r.currency, r.status, r.kind].join("|"), [r.rows, r.base, r.charges]]).sort(([a], [b]) => (a < b ? -1 : 1)));

    /** Batas waktu longgar: fungsi Vercel berhenti di 60 detik, dan databasenya lebih jauh daripada database lokal. */
    const timed = async (label, query) => {
      const started = performance.now(), response = await download(query), body = Buffer.from(await response.arrayBuffer()), ms = Math.round(performance.now() - started);
      assert.equal(response.status, 200, body.toString("utf8").slice(0, 200));
      t.diagnostic(`${label}: ${ms} ms, ${(body.length / 1e6).toFixed(2)} MB`);
      assert.ok(ms < 10_000, `${label} terlalu lama: ${ms} ms`);
      return body;
    };

    await t.test("CSV and XLSX hold every row and the same totals as the database", async () => {
      const csv = parseCsv((await timed("CSV", "type=transactions&format=csv")).toString("utf8")).slice(1);
      assert.equal(csv.length, databaseRows); assert.deepEqual(summarize(csv), wanted);
      const sheet = parseXlsxBuffer(await timed("XLSX", "type=transactions&format=xlsx"));
      const rows = sheet.rows.slice(1).map((row) => Array.from({ length: 12 }, (_, i) => row.cells[String.fromCharCode(65 + i)] ?? ""));
      assert.equal(rows.length, databaseRows); assert.deepEqual(summarize(rows), wanted);
    });

    await t.test("PDF prints every row and states the database count", async () => {
      const pdf = (await timed("PDF", "type=transactions&format=pdf")).toString("latin1");
      assert.ok(pdf.includes(`(${databaseRows} transaksi)`));
      assert.equal([...pdf.matchAll(/\((?:Aktif|Dibatalkan|Dikoreksi)\) Tj/g)].length, databaseRows);
    });

    await t.test("the JSON snapshot holds every transaction and every import batch", async () => {
      await admin.query(`INSERT INTO import_batches (id,idempotency_key,file_name,source_format,total_rows,imported_count,skipped_count,file_sha256)
        SELECT gen_random_uuid(),gen_random_uuid(),'uji-'||n||'.csv','csv',1,1,0,repeat(md5(n::text),2) FROM generate_series(1,60) n`);
      const text = (await timed("JSON", "type=snapshot")).toString("utf8"), snapshot = JSON.parse(text);
      assert.equal(snapshot.activities.length, databaseRows);
      assert.equal(new Set(snapshot.activities.map((a) => a.id)).size, databaseRows);
      const total = snapshot.activities.reduce((sum, a) => sum + BigInt(a.baseAmountMinor), 0n);
      assert.equal(total, expected.reduce((sum, r) => sum + BigInt(r.base), 0n));
      assert.equal(snapshot.importBatches.length, 60);
      assert.equal(verifySnapshotIntegrity(text).valid, true);
    });

    await t.test("Setelan → Data counts the same rows as the export", async () => {
      assert.equal(await finance.countActivities(), databaseRows);
    });

    await t.test("a failing part fails the snapshot instead of leaving it out", async () => {
      await admin.query("ALTER TABLE import_batches RENAME COLUMN file_name TO file_name_hidden");
      try {
        await assert.rejects(exportFullSnapshotJson());
        const response = await download("type=snapshot"); assert.equal(response.status, 500);
        assert.deepEqual(await response.json(), { error: "Gagal mengekspor data." });
      } finally { await admin.query("ALTER TABLE import_batches RENAME COLUMN file_name_hidden TO file_name"); }
    });
  } finally {
    await pool?.end(); hooks?.deregister(); await admin.query("SET search_path TO public"); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  }
});
