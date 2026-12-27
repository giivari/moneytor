import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { resolveSource } from "./source-resolver.mjs";

// T12: biaya admin satu bulan tidak boleh tercatat dua kali tanpa konfirmasi.
const name = process.env.MONEYTOR_SYNC_DB_TEST;

test("bank admin fees on disposable PostgreSQL", { skip: !/^moneytor_composable_verify_\d+$/.test(name ?? "") }, async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.pathname, `/${name}`); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, process.env.MONEYTOR_DB_TEST_PORT ?? "55433");
  const admin = new pg.Client({ connectionString: url.toString() }); await admin.connect();
  const schema = `sync_${randomUUID().replaceAll("-", "")}`; let pool, hooks;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`); await admin.query(`SET search_path TO ${schema}`);
    for (const file of (await readdir(new URL("../db/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort())
      await admin.query(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
    url.searchParams.set("options", `-c search_path=${schema}`); process.env.DATABASE_URL = url.toString();
    process.env.MONETA_ORIGIN = "http://localhost:3000";
    hooks = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/session") return { url: "data:text/javascript,const s={credentialId:'disposable'};export async function requireOwnerSession(){return s};export async function currentOwnerSession(){return s}", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      return next(resolveSource(specifier, context) ?? specifier, context);
    } });
    const finance = await import("../src/lib/finance/service.ts");
    const automation = await import("../src/lib/automation/service.ts");
    const { jakartaToday, addDays } = await import("../src/lib/automation/schedule.ts");
    const { insertAssetWithOpening } = await import("../src/lib/repositories/assets.ts");
    const { encodeAssetTermsNote } = await import("../src/lib/domain/asset-terms.ts");
    const { readBankAdminFeesStatus } = await import("../src/lib/sync/admin-fee.ts");
    const { POST } = await import("../src/app/api/sync/route.ts");
    const { NextRequest } = await import("next/server.js");
    pool = (await import("../src/lib/db/pool.ts")).database();

    const type = (await admin.query("SELECT id FROM asset_types WHERE system_key='bank_account'")).rows[0].id;
    const category = (await admin.query("SELECT id FROM transaction_categories WHERE system_key='fees_bank_admin'")).rows[0].id;
    const other = (await admin.query("SELECT id FROM transaction_categories WHERE applies_to='expense' AND is_active AND system_key<>'fees_bank_admin' AND system_key<>'bank_admin_fee' LIMIT 1")).rows[0].id;
    const account = (displayName) => insertAssetWithOpening({ displayName, currency: "IDR", assetTypeId: type, normallyLiquid: true, normallySpendable: true,
      openingAmountMinor: 1_000_000n, openingEffectiveAt: new Date("2020-01-01"), note: encodeAssetTermsNote("", { adminFeeMinor: 12500n }) });
    const record = async (assetId, occurredOn, extra = {}) => {
      const response = await POST(new NextRequest("http://localhost:3000/api/sync", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ action: "record-bank-admin", assetId, occurredOn, amountMinor: "12500", idempotencyKey: randomUUID(), ...extra }) }));
      const body = await response.json(); return { status: response.status, body };
    };
    const count = async (assetId) => (await admin.query("SELECT count(*)::int AS n FROM financial_activities WHERE source_asset_id=$1 AND status='posted'", [assetId])).rows[0].n;
    const status = async (assetId) => (await readBankAdminFeesStatus()).find((item) => item.assetId === assetId);
    const today = jakartaToday();

    await t.test("a second record in the same month is refused with the facts, and other accounts or months are not", async () => {
      const [bank, second] = [await account("Bank satu"), await account("Bank dua")];
      assert.equal((await record(bank, "2026-03-05")).status, 200);
      const refused = await record(bank, "2026-03-20");
      assert.equal(refused.status, 409);
      assert.deepEqual(refused.body.confirmation.recorded, { count: 1, on: "2026-03-05", amountMinor: "12500" });
      assert.equal(refused.body.confirmation.month, "2026-03"); assert.equal(refused.body.confirmation.schedule, null);
      assert.equal(await count(bank), 1);
      assert.equal((await record(second, "2026-03-20")).status, 200);
      assert.equal((await record(bank, "2026-04-01")).status, 200);
      assert.equal((await record(bank, "2026-02-30")).status, 400);
    });
    await t.test("a confirmation is good for one record of the same account, month and amount", async () => {
      const [bank, second] = [await account("Bank tiga"), await account("Bank empat")];
      for (const id of [bank, second]) await record(id, "2026-05-05");
      await record(bank, "2026-06-05");
      const confirmation = (await record(bank, "2026-05-10")).body.confirmation.token;
      assert.equal((await record(second, "2026-05-10", { confirmation })).status, 409);
      assert.equal((await record(bank, "2026-06-10", { confirmation })).status, 409);
      assert.equal((await record(bank, "2026-05-10", { confirmation, amountMinor: "13000" })).status, 409);
      const key = randomUUID();
      assert.equal((await record(bank, "2026-05-10", { confirmation, idempotencyKey: key })).status, 200);
      const again = await record(bank, "2026-05-10", { confirmation });
      assert.equal(again.status, 409); assert.equal(again.body.confirmation.recorded.count, 2);
      // Balasan yang hilang lalu dikirim ulang dengan kunci yang sama tetap satu catatan.
      assert.equal((await record(bank, "2026-05-10", { confirmation, idempotencyKey: key })).status, 200);
      assert.equal(await count(bank), 3);
    });
    await t.test("simultaneous requests leave exactly one record", async () => {
      const bank = await account("Bank lima");
      const results = await Promise.all(Array.from({ length: 4 }, () => record(bank, "2026-05-05")));
      assert.deepEqual(results.map((result) => result.status).sort(), [200, 409, 409, 409]); assert.equal(await count(bank), 1);
    });
    await t.test("the fee lands on the chosen day at noon Jakarta time and lowers the balance once", async () => {
      const bank = await account("Bank tanggal"), saved = await record(bank, "2026-05-05");
      const row = (await admin.query("SELECT occurred_at,category_id,(SELECT sum(amount_minor)::text FROM ledger_movements WHERE asset_id=$2) AS balance FROM financial_activities WHERE id=$1", [saved.body.activityId, bank])).rows[0];
      assert.equal(row.occurred_at.toISOString(), "2026-05-05T05:00:00.000Z"); assert.equal(row.category_id, category); assert.equal(row.balance, "-12500");
    });
    await t.test("a voided fee frees its month", async () => {
      const bank = await account("Bank enam"), first = await record(bank, "2026-05-05");
      await finance.voidActivity(first.body.activityId, randomUUID());
      assert.equal((await record(bank, "2026-05-06")).status, 200);
    });
    await t.test("months follow Jakarta time", async () => {
      const bank = await account("Bank tujuh");
      const post = (occurredAt, categoryId = category) => finance.postActivity({ kind: "expense", amountMinor: "9000", sourceAssetId: bank, categoryId, occurredAt }, randomUUID());
      await post("2026-07-31T17:30:00.000Z"); // 1 Agustus 00.30 WIB
      assert.equal((await record(bank, "2026-07-15")).status, 200);
      assert.deepEqual((await record(bank, "2026-08-15")).body.confirmation.recorded, { count: 1, on: "2026-08-01", amountMinor: "9000" });
      await post("2026-09-10T03:00:00.000Z", other);
      assert.equal((await record(bank, "2026-09-15")).status, 200);
    });
    await t.test("the screen and the server agree on a fee posted by any other path", async () => {
      const bank = await account("Bank delapan");
      assert.equal((await status(bank)).recordedThisMonth, false);
      await finance.postActivity({ kind: "expense", amountMinor: "12500", sourceAssetId: bank, categoryId: category, occurredAt: new Date(`${today}T00:10:00+07:00`).toISOString() }, randomUUID());
      const item = await status(bank); assert.equal(item.recordedThisMonth, true); assert.equal(item.recordedOn, today);
      assert.equal((await record(bank, today)).status, 409);
    });
    await t.test("an active schedule asks first and names only a date that exists", async () => {
      const bank = await account("Bank sembilan"), tomorrow = addDays(today, 1);
      const rule = await automation.saveRule({ title: "Biaya admin", kind: "expense", amountMode: "fixed", amountMinor: "12500", executionMode: "auto_post", sourceAssetId: bank,
        categoryId: category, frequency: "daily", localTime: "00:00", startOn: today });
      assert.deepEqual((await status(bank)).schedule, { nextOn: null });
      const early = await record(bank, "2026-01-05");
      assert.equal(early.status, 409); assert.equal(early.body.confirmation.recorded, null); assert.deepEqual(early.body.confirmation.schedule, { nextOn: null });
      await automation.reconcileAutomation();
      const item = await status(bank);
      assert.deepEqual(item.schedule, { nextOn: tomorrow }); assert.equal(item.recordedThisMonth, true, "yang dicatat jadwal ikut dihitung");
      assert.equal((await record(bank, "2026-01-05", { confirmation: early.body.confirmation.token })).status, 409, "jadwal berubah, konfirmasi lama gugur");
      const fresh = (await record(bank, "2026-01-05")).body.confirmation; assert.deepEqual(fresh.schedule, { nextOn: tomorrow });
      assert.equal((await record(bank, "2026-01-05", { confirmation: fresh.token })).status, 200);
      await automation.setRuleStatus(rule, "paused");
      assert.equal((await status(bank)).schedule, null); assert.equal((await record(bank, "2026-02-05")).status, 200);
    });
    await t.test("an inactive category is refused instead of posting an uncountable fee", async () => {
      const bank = await account("Bank sepuluh");
      await admin.query("UPDATE transaction_categories SET is_active=false WHERE system_key IN ('fees_bank_admin','bank_admin_fee')");
      const refused = await record(bank, "2026-05-05");
      assert.equal(refused.status, 400); assert.match(refused.body.error, /Kategori biaya admin sedang nonaktif/); assert.equal(await count(bank), 0);
    });

    // Satu draft satu catatan: form dan tombol Catat memakai id draft sebagai kunci, lewat pencatatan biasa maupun split bill.
    const financeRoute = await import("../src/app/api/finance/[operation]/route.ts");
    const RECORDED = "Draft ini sudah tercatat. Periksa di Transaksi sebelum mencatat lagi.";
    const call = async (handler, path, body, context) => {
      const response = await handler(new NextRequest(`http://localhost:3000${path}`, { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: JSON.stringify(body) }), context);
      return { status: response.status, body: await response.json() };
    };
    const sync = (body) => call(POST, "/api/sync", body);
    const save = (operation, body) => call(financeRoute.POST, `/api/finance/${operation}`, body, { params: Promise.resolve({ operation }) });
    const at = "2026-03-01T05:00:00.000Z";
    const newDraft = async () => {
      const bank = await account(`Bank ${randomUUID()}`), id = randomUUID();
      await admin.query("INSERT INTO sync_drafts(id,external_key,provider,kind,occurred_at,amount_minor,merchant_name) VALUES($1,$2,'mandiri_livin','expense',$3,100000,'Toko Contoh')", [id, id, at]);
      const fields = { kind: "expense", amountMinor: "100000", sourceAssetId: bank, categoryId: other, occurredAt: at, note: "Toko Contoh" };
      return { id, bank,
        catat: () => sync({ action: "confirm", id, feeMinor: "0", ...fields }),
        simpan: (extra = {}) => save("post", { idempotencyKey: id, draft: { ...fields, ...extra } }),
        split: (reimbursedMinor = "40000") => save("split-bill", { idempotencyKey: id, sourceAssetId: bank, totalMinor: "100000", occurredAt: at, categoryId: other, note: "Toko Contoh", splits: [{ reimbursedMinor, person: "Budi" }] }),
        tandai: (activityId) => sync({ action: "link-confirmed", id, activityId, kind: "expense", categoryId: other }),
        status: async () => (await admin.query("SELECT status FROM sync_drafts WHERE id=$1", [id])).rows[0].status,
        spent: async () => (await admin.query("SELECT (-sum(amount_minor))::text AS n FROM ledger_movements WHERE asset_id=$1 AND activity_id IS NOT NULL", [bank])).rows[0].n };
    };
    const refused = (result) => { assert.equal(result.status, 400); assert.equal(result.body.error, RECORDED); };

    await t.test("a failed mark leaves one transaction, whether retried from the form or with Catat", async () => {
      await admin.query("CREATE FUNCTION fail_mark() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$");
      for (const retry of ["form", "catat"]) {
        const draft = await newDraft(), first = await draft.simpan();
        assert.equal(first.status, 200);
        await admin.query("CREATE TRIGGER fail_mark BEFORE UPDATE ON sync_drafts FOR EACH ROW EXECUTE FUNCTION fail_mark()");
        assert.equal((await draft.tandai(first.body.id)).status, 400);
        await admin.query("DROP TRIGGER fail_mark ON sync_drafts");
        assert.equal(await draft.status(), "pending");
        if (retry === "form") {
          assert.equal((await draft.simpan()).body.id, first.body.id);
          assert.equal((await draft.simpan({ amountMinor: "90000" })).status, 400);
          for (let i = 0; i < 2; i += 1) assert.equal((await draft.tandai(first.body.id)).status, 200);
        } else assert.equal((await draft.catat()).body.activityId, first.body.id);
        assert.equal(await draft.status(), "confirmed"); assert.equal(await draft.spent(), "100000"); assert.equal(await count(draft.bank), 1);
      }
    });
    await t.test("split bill then Catat, and a plain save then split bill: the second is refused", async () => {
      const a = await newDraft(), b = await newDraft(), c = await newDraft();
      assert.equal((await a.split()).status, 200); refused(await a.catat()); refused(await a.simpan());
      assert.equal(await a.status(), "pending");
      assert.equal((await b.simpan()).status, 200); refused(await b.split());
      assert.equal((await c.catat()).status, 200); refused(await c.split());
      for (const draft of [a, b, c]) assert.equal(await draft.spent(), "100000");
    });
    await t.test("split bill and Catat sent together: exactly one is recorded", async () => {
      for (let round = 0; round < 6; round += 1) {
        const draft = await newDraft(), sends = [draft.split, draft.catat, draft.simpan];
        const results = await Promise.all(round % 2 ? sends.slice(0, 2).reverse().map((send) => send()) : [draft.split(), draft.simpan()]);
        assert.deepEqual(results.map((result) => result.status).sort(), [200, 400], `putaran ${round}`);
        refused(results.find((result) => result.status === 400)); assert.equal(await draft.spent(), "100000");
      }
    });
    await t.test("a repeated split bill stays one, and a changed one is refused", async () => {
      const draft = await newDraft(), first = await draft.split(), again = await draft.split();
      assert.equal(first.status, 200); assert.equal(again.body.personalActivityId, first.body.personalActivityId);
      assert.equal((await draft.split("50000")).status, 400); assert.equal(await draft.spent(), "100000");
      assert.equal((await draft.tandai(first.body.personalActivityId)).status, 200); assert.equal(await draft.status(), "confirmed");
    });
    await t.test("outside drafts every new key still records, by both paths", async () => {
      const bank = await account("Bank tanpa draft"), draft = { kind: "expense", amountMinor: "10000", sourceAssetId: bank, categoryId: other, occurredAt: at };
      const split = { sourceAssetId: bank, totalMinor: "10000", occurredAt: at, splits: [{ reimbursedMinor: "4000", person: "Budi" }] };
      for (let i = 0; i < 2; i += 1) {
        assert.equal((await save("post", { idempotencyKey: randomUUID(), draft })).status, 200);
        assert.equal((await save("split-bill", { idempotencyKey: randomUUID(), ...split })).status, 200);
      }
      assert.equal((await admin.query("SELECT (-sum(amount_minor))::text AS n FROM ledger_movements WHERE asset_id=$1 AND activity_id IS NOT NULL", [bank])).rows[0].n, "40000");
    });
    // Cocokkan saldo: saldo akhir sama dengan yang diisi, dan satu kunci hanya mencatat sekali.
    const recap = async (assetId, physicalMinor, mode, extra = {}) => {
      const response = await POST(new NextRequest("http://localhost:3000/api/sync", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ action: "wallet-recap", assetId, physicalMinor, mode, idempotencyKey: randomUUID(), ...extra }) }));
      return { status: response.status, body: await response.json() };
    };
    const recorded = async (assetId) => (await admin.query(`SELECT ((SELECT amount_minor FROM asset_opening_states WHERE asset_id=$1)+(SELECT sum(amount_minor) FROM ledger_movements WHERE asset_id=$1))::text AS balance,
      (SELECT array_agg(DISTINCT a.kind::text) FROM financial_activities a JOIN ledger_movements m ON m.activity_id=a.id WHERE m.asset_id=$1 AND a.status='posted') AS kinds,
      (SELECT count(DISTINCT activity_id)::int FROM ledger_movements WHERE asset_id=$1 AND activity_id IS NOT NULL) AS n`, [assetId])).rows[0];
    await t.test("a balance recap ends at the typed balance and is recorded once", async () => {
      for (const [physical, mode, kind] of [["900000", "expense", "expense"], ["1250000", "income", "income"], ["900000", "adjustment", "adjustment"], ["1250000", "adjustment", "adjustment"]]) {
        const bank = await account(`Saldo ${mode} ${physical}`), extra = { idempotencyKey: randomUUID(), ...(mode === "expense" ? { categoryId: other } : {}) };
        const first = await recap(bank, physical, mode, extra);
        assert.equal(first.status, 200); assert.equal(first.body.balanced, false);
        // Respons pertama hilang: kiriman ulang dengan kunci yang sama.
        const again = await recap(bank, physical, mode, extra);
        assert.equal(again.status, 200); assert.equal(again.body.balanced, true);
        assert.deepEqual(await recorded(bank), { balance: physical, kinds: [kind], n: 1 });
      }
    });
    await t.test("a difference is explained by a refund, then the rest becomes one adjustment outside income and expense", async () => {
      const bank = await account("Saldo dirinci"), post = async (draft) => { const response = await save("post", { idempotencyKey: randomUUID(), draft: { occurredAt: new Date().toISOString(), ...draft } }); assert.equal(response.status, 200); return response.body.id; };
      const flows = async () => (await admin.query("SELECT COALESCE(sum(base_amount_minor) FILTER (WHERE kind='income'),0)::text AS income, COALESCE(sum(base_amount_minor) FILTER (WHERE kind='expense'),0)::text AS expense FROM financial_activities WHERE status='posted'")).rows[0];
      const spent = await post({ kind: "expense", amountMinor: "100000", sourceAssetId: bank, categoryId: other });
      const target = String(BigInt((await recorded(bank)).balance) + 52000n), before = await flows();
      await post({ kind: "refund", amountMinor: "35000", destinationAssetId: bank, refundOfActivityId: spent });
      assert.equal(BigInt(target) - BigInt((await recorded(bank)).balance), 17000n);
      const extra = { idempotencyKey: randomUUID() };
      await Promise.all([recap(bank, target, "adjustment", extra), recap(bank, target, "adjustment", extra)]);
      assert.equal((await recap(bank, target, "adjustment", extra)).status, 200);
      assert.deepEqual(await recorded(bank), { balance: target, kinds: ["adjustment", "expense", "refund"], n: 3 });
      assert.deepEqual(await flows(), before);
    });
    await t.test("the same recap sent twice at once is recorded once", async () => {
      for (let round = 0; round < 6; round += 1) {
        const bank = await account(`Saldo bersamaan ${round}`), extra = { idempotencyKey: randomUUID() };
        const results = await Promise.all([recap(bank, "900000", "expense", extra), recap(bank, "900000", "expense", extra)]);
        assert.ok(results.some((result) => result.status === 200));
        assert.deepEqual(await recorded(bank), { balance: "900000", kinds: ["expense"], n: 1 });
      }
    });
  } finally {
    await pool?.end(); hooks?.deregister(); await admin.query("SET search_path TO public"); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  }
});
