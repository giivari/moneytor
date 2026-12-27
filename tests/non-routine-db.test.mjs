// Tanda "Tidak rutin" (migrasi 031): menandai tidak menyentuh buku besar, dan rutin ditambah tidak rutin selalu sama dengan total.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import pg from "pg";
import { resolveSource } from "./source-resolver.mjs";

const name = process.env.MONEYTOR_NON_ROUTINE_DB_TEST;
test("tanda tidak rutin di PostgreSQL sekali pakai", { skip: !/^moneytor_composable_verify_\d+$/.test(name ?? "") }, async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.pathname, `/${name}`); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, process.env.MONEYTOR_DB_TEST_PORT ?? "55433");
  const admin = new pg.Client({ connectionString: url.toString() }); await admin.connect();
  const schema = `non_routine_${randomUUID().replaceAll("-", "")}`; let pool, hooks;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`); await admin.query(`SET search_path TO ${schema}`);
    for (const file of (await readdir(new URL("../db/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort())
      await admin.query(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
    url.searchParams.set("options", `-c search_path=${schema}`); process.env.DATABASE_URL = url.toString();
    hooks = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/session") return { url: "data:text/javascript,const s={credentialId:'disposable'};export async function requireOwnerSession(){return s};export async function currentOwnerSession(){return s}", shortCircuit: true };
      if (specifier === "@/lib/auth/http") return { url: "data:text/javascript,export function assertRequestOrigin(){};export async function boundedBody(r){return r.text()}", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      return next(resolveSource(specifier, context) ?? specifier, context);
    } });
    const finance = await import("../src/lib/finance/service.ts");
    const { postSplitBill } = await import("../src/lib/finance/split-bill-service.ts");
    const { insertAssetWithOpening, listAssets } = await import("../src/lib/repositories/assets.ts");
    const { readAnalytics } = await import("../src/lib/analytics/service.ts");
    const { readAggregates } = await import("../src/lib/analytics/queries.ts");
    const { reportingPeriod } = await import("../src/lib/analytics/periods.ts");
    const { exportFullSnapshotJson, exportDatasetFile } = await import("../src/lib/exports/service.ts");
    const { POST } = await import("../src/app/api/finance/[operation]/route.ts");
    const { NextRequest } = await import("next/server.js");
    pool = (await import("../src/lib/db/pool.ts")).database();

    const type = (await admin.query("SELECT id FROM asset_types WHERE system_key='bank_account'")).rows[0].id;
    const fee = (await admin.query("SELECT id FROM additional_charge_types WHERE system_key='admin_fee'")).rows[0].id;
    const category = (await admin.query("SELECT id FROM transaction_categories WHERE applies_to='expense' AND parent_id IS NOT NULL ORDER BY id LIMIT 1")).rows[0].id;
    const account = (displayName) => insertAssetWithOpening({ displayName, currency: "IDR", assetTypeId: type, normallyLiquid: true, normallySpendable: true,
      openingAmountMinor: 100_000_000n, openingEffectiveAt: new Date("2026-01-01T00:00:00Z") });
    const bank = await account("Bank uji"), wallet = await account("Dompet uji");
    const now = new Date("2026-10-20T08:00:00.000Z"), at = "2026-10-05T05:00:00.000Z", before = "2026-09-05T05:00:00.000Z";
    const expense = (amountMinor, extra = {}) => ({ kind: "expense", sourceAssetId: bank, amountMinor, categoryId: category, occurredAt: at, ...extra });
    const income = (amountMinor, extra = {}) => ({ kind: "income", destinationAssetId: bank, amountMinor, occurredAt: at, ...extra });
    const post = (draft) => finance.postActivity(draft, randomUUID());
    const mark = async (id) => (await finance.listActivities(true, null, {}, { id }))[0].nonRoutine;
    const balances = async () => Object.fromEntries((await listAssets(true)).map((item) => [item.id, item.balanceMinor]));
    const books = async () => (await admin.query(`SELECT (SELECT count(*)::int FROM financial_activities) AS activities,
      (SELECT count(*)::int FROM ledger_movements) AS movements, (SELECT count(*)::int FROM finance_operations) AS operations,
      (SELECT md5(string_agg((to_jsonb(f)-'non_routine')::text,'' ORDER BY id)) FROM financial_activities f) AS content`)).rows[0];
    const read = (options = {}) => readAnalytics({ period: { kind: "current_month" }, currency: "IDR", ...options }, now);
    const call = async (operation, body) => { const response = await POST(new NextRequest(`http://localhost/api/finance/${operation}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ operation }) }); return { status: response.status, body: await response.json() }; };
    const logs = async () => (await admin.query("SELECT action,summary,entity_id,metadata FROM activity_audit_logs WHERE action='activity_routine' ORDER BY created_at,id")).rows;

    await post(expense("200000", { charges: [{ typeId: fee, amountMinor: "2500" }] })); await post(income("9000000"));
    await finance.postActivity({ kind: "transfer", sourceAssetId: bank, destinationAssetId: wallet, amountMinor: "500000", transferFeeMinor: "6500", occurredAt: at }, randomUUID());
    const laptop = await post(expense("5000000", { charges: [{ typeId: fee, amountMinor: "10000" }], note: "Laptop" }));

    await t.test("tanpa transaksi bertanda laporannya sama dengan atau tanpa pilihan itu", async () => {
      const all = await read(), routine = await read({ routineOnly: true });
      assert.deepEqual({ ...routine, routineOnly: false }, all);
      assert.deepEqual([all.nonRoutineItems, all.comparison.nonRoutineCurrencies], [[], []]);
      assert.deepEqual(all.patternSummary, all.summary);
    });

    await t.test("menandai dan menghapus tanda: satu kolom berubah, saldo dan buku besar tetap, tanpa koreksi", async () => {
      const start = [await balances(), await books()];
      assert.deepEqual(await call("activity-routine", { id: laptop, nonRoutine: true }), { status: 200, body: { id: laptop, nonRoutine: true } });
      assert.equal(await mark(laptop), true); assert.deepEqual([await balances(), await books()], start);
      assert.equal((await call("activity-routine", { id: laptop, nonRoutine: true })).status, 200); assert.equal((await logs()).length, 1);
      assert.equal((await call("activity-routine", { id: laptop, nonRoutine: false })).body.nonRoutine, false);
      assert.equal(await mark(laptop), false); assert.deepEqual([await balances(), await books()], start);
      assert.deepEqual((await logs()).map((row) => [row.summary, row.entity_id]), [["Menandai tidak rutin: expense", laptop], ["Menghapus tanda tidak rutin: expense", laptop]]);
      await finance.setActivityRoutine(laptop, true);
    });

    await t.test("hanya pengeluaran dan pemasukan aktif yang bisa ditandai", async () => {
      const transfer = (await finance.listActivities(false)).find((item) => item.kind === "transfer").id;
      assert.match((await call("activity-routine", { id: transfer, nonRoutine: true })).body.error, /hanya untuk pengeluaran dan pemasukan/);
      assert.match((await call("activity-routine", { id: randomUUID(), nonRoutine: true })).body.error, /tidak ditemukan/);
      assert.equal((await call("activity-routine", { id: laptop, nonRoutine: "ya" })).status, 400);
      await assert.rejects(post({ kind: "transfer", sourceAssetId: bank, destinationAssetId: wallet, amountMinor: "1", occurredAt: at, nonRoutine: true }), /hanya untuk/);
      await assert.rejects(admin.query("UPDATE financial_activities SET non_routine=true WHERE id=$1", [transfer]), /non_routine_kind/);
    });

    let current = laptop, refund;
    await t.test("koreksi meneruskan tanda, melepasnya bila diminta, dan membuangnya saat jenisnya bukan lagi belanja atau pemasukan", async () => {
      current = await finance.replaceActivity(laptop, expense("5200000", { charges: [{ typeId: fee, amountMinor: "10000" }], note: "Laptop" }), randomUUID());
      assert.equal(await mark(current), true); assert.equal(await mark(laptop), true);
      const other = await post(expense("70000", { nonRoutine: true })); assert.equal(await mark(other), true);
      const key = randomUUID(), plain = await finance.replaceActivity(other, expense("70000", { nonRoutine: false }), key); assert.equal(await mark(plain), false);
      await assert.rejects(finance.replaceActivity(other, expense("70000"), key), /Kunci permintaan/);
      const again = await finance.replaceActivity(plain, expense("70000", { nonRoutine: true }), randomUUID()); assert.equal(await mark(again), true);
      const moved = await finance.replaceActivity(again, { kind: "transfer", sourceAssetId: bank, destinationAssetId: wallet, amountMinor: "70000", occurredAt: at }, randomUUID()); assert.equal(await mark(moved), false);
      await finance.voidActivity(moved, randomUUID());
      await assert.rejects(finance.setActivityRoutine(laptop, false), /sudah diubah atau dibatalkan/);
    });

    await t.test("refund mengikuti versi terbaru pengeluaran asalnya", async () => {
      refund = await finance.postActivity({ kind: "refund", destinationAssetId: bank, refundOfActivityId: current, amountMinor: "200000", occurredAt: at }, randomUUID());
      assert.equal(await mark(refund), true);
      await finance.setActivityRoutine(current, false); assert.equal(await mark(refund), false);
      await finance.setActivityRoutine(current, true); assert.equal(await mark(refund), true);
      await assert.rejects(finance.setActivityRoutine(refund, false), /mengikuti pengeluaran asalnya/);
      current = await finance.replaceActivity(current, expense("5200000", { charges: [{ typeId: fee, amountMinor: "10000" }], note: "Laptop baru" }), randomUUID());
      assert.equal(await mark(refund), true);
    });

    await t.test("split bill: hanya bagian sendiri yang bertanda", async () => {
      const request = { sourceAssetId: bank, totalMinor: "900000", occurredAt: at, categoryId: category, splits: [{ reimbursedMinor: "300000", person: "Budi" }] };
      const { status, body } = await call("split-bill", { ...request, nonRoutine: true, idempotencyKey: randomUUID() });
      assert.equal(status, 200); assert.equal(await mark(body.personalActivityId), true); assert.equal(await mark(body.transferActivityId), false);
      const plain = await postSplitBill(request, randomUUID()); assert.equal(await mark(plain.personalActivityId), false);
      await finance.voidActivity(plain.personalActivityId, randomUUID());
    });

    await t.test("rutin ditambah tidak rutin sama dengan total di setiap dimensi", async () => {
      await post(income("1500000", { nonRoutine: true })); await post(expense("80000", { occurredAt: before })); await post(expense("900000", { occurredAt: before, nonRoutine: true }));
      const client = await pool.connect();
      try {
        const period = reportingPeriod({ kind: "current_month" }, now), figures = ["incomeMinor", "spendingMinor", "netMinor", "feesMinor", "chargesMinor", "transferPrincipalMinor", "activityCount", "expenseCount", "refundCount"];
        const [all, routine, marked] = [await readAggregates(client, period, "IDR"), await readAggregates(client, period, "IDR", false, false), await readAggregates(client, period, "IDR", false, true)];
        const find = (rows, row) => rows.find((item) => item.dimension === row.dimension && item.key === row.key);
        assert.ok(all.length > 8);
        for (const row of all) for (const figure of figures)
          assert.equal(BigInt(find(routine, row)?.[figure] ?? 0) + BigInt(find(marked, row)?.[figure] ?? 0), BigInt(row[figure]), `${row.dimension} ${row.key} ${figure}`);
        for (const row of [...routine, ...marked]) assert.ok(find(all, row), `${row.dimension} ${row.key}`);
      } finally { client.release(); }
    });

    await t.test("Analitik: totalnya sebenarnya, polanya hanya transaksi rutin, dan satu pilihan mengubah semuanya", async () => {
      const all = await read(), routine = await read({ routineOnly: true }), sum = (rows, key) => rows.reduce((total, row) => total + BigInt(row[key]), 0n);
      assert.deepEqual(routine.summary, all.summary); assert.deepEqual(routine.byAccount, all.byAccount); assert.deepEqual(routine.byOrigin, all.byOrigin); assert.deepEqual(routine.creditAndBills, all.creditAndBills);
      const items = routine.nonRoutineItems, spending = items.filter((item) => item.kind !== "income");
      assert.deepEqual(items.map((item) => [item.kind, item.amountMinor]).sort(), [["expense", "5210000"], ["expense", "600000"], ["income", "1500000"], ["refund", "-200000"]]);
      assert.equal(BigInt(routine.patternSummary[0].spendingMinor) + sum(spending, "amountMinor"), BigInt(routine.summary[0].spendingMinor));
      assert.equal(BigInt(routine.patternSummary[0].incomeMinor) + 1500000n, BigInt(routine.summary[0].incomeMinor));
      for (const key of ["monthly", "daily", "byWeekday"]) { assert.equal(sum(routine[key], "spendingMinor"), BigInt(routine.patternSummary[0].spendingMinor), key); assert.equal(sum(all[key], "spendingMinor"), BigInt(all.summary[0].spendingMinor), key); }
      // Biaya transfer tidak punya kategori, jadi tetap di luar komposisi.
      assert.equal(sum(routine.byCategoryParent, "spendingMinor") + 6500n, BigInt(routine.patternSummary[0].spendingMinor));
      assert.equal(sum(routine.charges, "amountMinor"), BigInt(routine.patternSummary[0].chargesMinor));
      assert.equal(routine.comparison.currencies[0].spending.differenceMinor, String(209000 - 80000));
      assert.equal(all.comparison.currencies[0].spending.differenceMinor, String(BigInt(all.summary[0].spendingMinor) - 980000n));
      assert.deepEqual(routine.comparison.nonRoutineCurrencies, ["IDR"]);
      assert.equal(routine.expenseItems.find((item) => item.id === current).nonRoutine, true);
    });

    await t.test("ekspor dan salinan data memuat tandanya", async () => {
      const csv = (await exportDatasetFile("transactions", "csv")).body.toString(), lines = csv.trim().split("\r\n");
      assert.match(lines[0], /Tidak Rutin"?$/); assert.match(lines.find((line) => line.includes("Laptop baru")), /Ya"?$/);
      const copy = JSON.stringify((await exportFullSnapshotJson()).payload); assert.match(copy, /"nonRoutine":true/);
    });

    await t.test("saringan Tidak rutin di server mencakup seluruh riwayat, juga saat mencari dan berpindah halaman", async () => {
      const { GET } = await import("../src/app/api/finance/activities/route.ts"), { POST: search } = await import("../src/app/api/finance/search/route.ts");
      const list = async (query) => { const response = await GET(new NextRequest(`http://localhost/api/finance/activities?${new URLSearchParams(query)}`)); return { status: response.status, body: await response.json() }; };
      const find = async (body) => { const response = await search(new NextRequest("http://localhost/api/finance/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })); return { status: response.status, body: await response.json() }; };
      // Lima puluh satu catatan rutin yang lebih baru: halaman pertama tanpa saringan tidak memuat satu pun yang bertanda.
      for (let index = 0; index < 51; index++) await post(expense("1000", { occurredAt: `2026-10-06T05:00:${String(index).padStart(2, "0")}.000Z`, note: "Laptop rutin" }));
      assert.equal((await list({})).body.items.some((item) => item.nonRoutine), false);
      const ids = (rows) => rows.map((item) => item.id).sort(), all = await finance.listActivities(true), marked = all.filter((item) => item.nonRoutine), posted = marked.filter((item) => item.status === "posted");
      assert.ok(posted.some((item) => item.kind === "refund") && posted.some((item) => item.kind === "income") && marked.length > posted.length);
      const shown = await list({ nonRoutine: "true" }); assert.deepEqual(ids(shown.body.items), ids(posted)); assert.equal(shown.body.next, null);
      assert.deepEqual(ids((await list({ nonRoutine: "true", history: "true" })).body.items), ids(marked));
      assert.deepEqual(ids((await list({ nonRoutine: "true", kind: "income" })).body.items), ids(posted.filter((item) => item.kind === "income")));
      assert.deepEqual((await list({ nonRoutine: "false" })).body, (await list({})).body);
      assert.equal((await list({ nonRoutine: "ya" })).status, 400); assert.equal((await find({ query: "laptop", nonRoutine: "true" })).status, 400);
      const first = await find({ query: "laptop", nonRoutine: true, limit: 1 }), notes = posted.filter((item) => /laptop/i.test(item.note ?? ""));
      assert.equal(first.body.total, notes.length); assert.deepEqual(ids(first.body.items), ids(notes.slice(0, 1))); assert.ok((await find({ query: "laptop" })).body.total > 51);
      // Halaman demi halaman menghasilkan semuanya, tanpa ulangan.
      const paged = []; let after;
      do { const rows = await finance.listActivities(true, 2, { after }, { nonRoutine: true }); paged.push(...rows); after = rows.length === 2 ? { at: rows[1].cursorTime, id: rows[1].id } : null; } while (after);
      assert.deepEqual(paged.map((item) => item.id), marked.map((item) => item.id));
    });

    await t.test("pembatalan mengembalikan saldo dan mengeluarkannya dari laporan", async () => {
      const start = await balances(), id = await post(expense("321000", { nonRoutine: true })); assert.equal((await read()).nonRoutineItems.some((item) => item.id === id), true);
      await finance.voidActivity(id, randomUUID()); assert.deepEqual(await balances(), start); assert.equal((await read()).nonRoutineItems.some((item) => item.id === id), false);
      await assert.rejects(finance.setActivityRoutine(id, false), /sudah diubah atau dibatalkan/);
      await finance.voidActivity(refund, randomUUID()); await finance.voidActivity(current, randomUUID());
      assert.equal((await read()).nonRoutineItems.some((item) => item.id === current || item.id === refund), false);
    });
  } finally {
    hooks?.deregister(); await pool?.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  }
});
