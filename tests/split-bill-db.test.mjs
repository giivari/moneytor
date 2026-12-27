// (c) Split bill atomik: pengeluaran pribadi + transfer talangan + akun piutang dalam SATU transaksi dan SATU kunci.
// Isolated PostgreSQL 16 only (container credit, port 55434):
//   MONEYTOR_CREDIT_DB_TEST=moneytor_credit_verify DATABASE_URL=postgres://moneytor_credit_verify:<password>@127.0.0.1:55434/moneytor_credit_verify npm run test:splitbill:db
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import pg from "pg";
import { resolveSource } from "./source-resolver.mjs";

const enabled = process.env.MONEYTOR_CREDIT_DB_TEST === "moneytor_credit_verify";
test("(c) split bill atomik (PostgreSQL terisolasi)", { skip: !enabled }, async (t) => {
  const target = new URL(process.env.DATABASE_URL);
  assert.equal(target.hostname, "127.0.0.1"); assert.equal(target.port, "55434"); assert.equal(target.pathname, `/${process.env.MONEYTOR_CREDIT_DB_TEST}`);
  const admin = new pg.Client({ connectionString: target.toString() });
  await admin.connect();
  assert.equal((await admin.query("SELECT current_database() AS name")).rows[0].name, process.env.MONEYTOR_CREDIT_DB_TEST);
  const schema = `split_test_${randomUUID().replaceAll("-", "")}`;
  let pool, hooks;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}`);
    for (const name of (await readdir(new URL("../db/migrations/", import.meta.url))).filter((n) => n.endsWith(".sql")).sort()) {
      await admin.query(await readFile(new URL(`../db/migrations/${name}`, import.meta.url), "utf8"));
    }
    target.searchParams.set("options", `-c search_path=${schema}`); process.env.DATABASE_URL = target.toString();
    hooks = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/session") return { url: "data:text/javascript,export async function requireOwnerSession(){if(!globalThis.__splitTestAuthorized)throw new Error('Unauthorized');return {credentialId:'synthetic'}}export async function currentOwnerSession(){return null}", shortCircuit: true };
      return next(resolveSource(specifier, context) ?? specifier, context);
    } });
    const { insertAssetWithOpening, listAssets } = await import("../src/lib/repositories/assets.ts");
    const { postSplitBill } = await import("../src/lib/finance/split-bill-service.ts");
    const { database } = await import("../src/lib/db/pool.ts");
    pool = database();
    globalThis.__splitTestAuthorized = true;

    const typeId = (await admin.query("SELECT id FROM asset_types WHERE system_key='bank_account'")).rows[0].id;
    const chargeTypeId = (await admin.query("SELECT id FROM additional_charge_types ORDER BY id LIMIT 1")).rows[0].id;
    const wallet = await insertAssetWithOpening({ displayName: "Dompet sintetis", currency: "IDR", assetTypeId: typeId, normallyLiquid: true,
      normallySpendable: true, openingAmountMinor: 1000000n, openingEffectiveAt: new Date("2026-01-01T00:00:00Z"), assetClass: "asset" });
    const count = async (sql, params = []) => (await admin.query(sql, params)).rows[0].n;
    const counts = async () => ({
      activities: await count("SELECT count(*)::int AS n FROM financial_activities"),
      assets: await count("SELECT count(*)::int AS n FROM assets"),
      operations: await count("SELECT count(*)::int AS n FROM split_bill_operations"),
      keys: await count("SELECT count(*)::int AS n FROM finance_operations"),
    });
    const base = () => ({ sourceAssetId: wallet, totalMinor: "300000", reimbursedMinor: "200000", occurredAt: "2026-03-01T05:00:00.000Z",
      person: "Budi", note: "Makan malam" });

    await t.test("membuat akun piutang receivable, pengeluaran pribadi, dan transfer talangan sekaligus", async () => {
      const key = randomUUID(), before = await counts();
      const result = await postSplitBill({ ...base(), charges: [{ typeId: chargeTypeId, amountMinor: "5000" }] }, key);
      assert.equal(result.receivableCreated, true);
      const receivable = (await listAssets()).find((item) => item.id === result.receivableAssetId);
      assert.equal(receivable.assetClass, "receivable");
      assert.equal(receivable.displayName, "Piutang & Talangan");
      assert.equal(receivable.balanceMinor, "200000");
      assert.equal((await listAssets()).find((item) => item.id === wallet).balanceMinor, String(1000000 - 305000));
      const after = await counts();
      assert.deepEqual([after.activities - before.activities, after.assets - before.assets, after.operations - before.operations], [2, 1, 1]);
      const personal = (await admin.query("SELECT kind,base_amount_minor::text AS base FROM financial_activities WHERE id=$1", [result.personalActivityId])).rows[0];
      assert.deepEqual(personal, { kind: "expense", base: "100000" });
    });

    await t.test("pengulangan request dengan kunci sama mengembalikan hasil yang sama tanpa posting ganda", async () => {
      const key = randomUUID(), request = { ...base(), totalMinor: "120000", reimbursedMinor: "40000" };
      const first = await postSplitBill(request, key), before = await counts();
      const again = await postSplitBill({ ...request }, key);
      assert.deepEqual(again, { ...first, receivableCreated: first.receivableCreated });
      assert.deepEqual(await counts(), before);
      await assert.rejects(() => postSplitBill({ ...request, reimbursedMinor: "50000" }, key), /Kunci permintaan/);
      assert.deepEqual(await counts(), before);
    });

    await t.test("memakai akun piutang yang sudah ada dan tidak membuat akun kedua", async () => {
      const before = await counts();
      const result = await postSplitBill({ ...base(), totalMinor: "50000", reimbursedMinor: "50000" }, randomUUID());
      assert.equal(result.receivableCreated, false);
      assert.equal(result.personalActivityId, null); // 100% talangan: tanpa pengeluaran pribadi
      const after = await counts();
      assert.deepEqual([after.activities - before.activities, after.assets - before.assets], [1, 0]);
    });

    await t.test("gagal di tengah (biaya tambahan tidak valid): tidak ada pengeluaran, transfer, atau akun piutang", async () => {
      // Mata uang baru supaya akun piutang harus dibuat; kegagalan terjadi setelah akun itu dibuat dalam transaksi.
      await admin.query("INSERT INTO currencies (code,display_name,minor_unit_exponent,is_active) VALUES ('EUR','Euro',2,true) ON CONFLICT DO NOTHING");
      const euro = await insertAssetWithOpening({ displayName: "Dompet EUR", currency: "EUR", assetTypeId: typeId, normallyLiquid: true,
        normallySpendable: true, openingAmountMinor: 100000n, openingEffectiveAt: new Date("2026-01-01T00:00:00Z"), assetClass: "asset" });
      const before = await counts();
      await assert.rejects(() => postSplitBill({ ...base(), sourceAssetId: euro, totalMinor: "10000", reimbursedMinor: "4000",
        charges: [{ typeId: randomUUID(), amountMinor: "100" }] }, randomUUID()));
      assert.deepEqual(await counts(), before);
    });

    await t.test("gagal saat transfer talangan (setelah pengeluaran pribadi diposting): semuanya dibatalkan", async () => {
      await admin.query(`CREATE FUNCTION fail_transfer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.kind='transfer' AND NEW.note LIKE 'Talangan Gagal%' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END $$`);
      await admin.query("CREATE TRIGGER fail_transfer BEFORE INSERT ON financial_activities FOR EACH ROW EXECUTE FUNCTION fail_transfer()");
      const before = await counts();
      await assert.rejects(() => postSplitBill({ ...base(), person: "Gagal" }, randomUUID()), /injected failure/);
      assert.deepEqual(await counts(), before);
      await admin.query("DROP TRIGGER fail_transfer ON financial_activities");
    });

    await t.test("receivableAssetId eksplisit harus akun receivable aktif bermata uang sama", async () => {
      const before = await counts();
      await assert.rejects(() => postSplitBill({ ...base(), receivableAssetId: wallet }, randomUUID()), /piutang/i);
      assert.deepEqual(await counts(), before);
    });

    await t.test("validasi nominal: talangan 0 atau melebihi total ditolak", async () => {
      await assert.rejects(() => postSplitBill({ ...base(), reimbursedMinor: "0" }, randomUUID()));
      await assert.rejects(() => postSplitBill({ ...base(), reimbursedMinor: "300001" }, randomUUID()));
    });

    await t.test("split bill multi-teman atomik: 1 pengeluaran + N transfer + akun piutang per teman + idempoten + rollback penuh", async () => {
      const key = randomUUID(), before = await counts();
      const multiReq = {
        sourceAssetId: wallet,
        totalMinor: "300000",
        occurredAt: "2026-03-02T05:00:00.000Z",
        note: "Makan tim",
        splits: [
          { person: "Ani", reimbursedMinor: "90000" },
          { person: "Citra", reimbursedMinor: "60000" },
        ],
      };
      const first = await postSplitBill(multiReq, key);
      assert.equal(first.receivableCreated, true);
      assert.equal(first.transfers.length, 2);
      assert.notEqual(first.transfers[0].receivableAssetId, first.transfers[1].receivableAssetId);
      const after = await counts();
      assert.deepEqual([after.activities - before.activities, after.assets - before.assets, after.operations - before.operations], [3, 2, 1]);
      const replay = await postSplitBill(multiReq, key);
      assert.equal(replay.personalActivityId, first.personalActivityId);
      assert.deepEqual(
        replay.transfers.map((x) => [x.transferActivityId, x.receivableAssetId]),
        first.transfers.map((x) => [x.transferActivityId, x.receivableAssetId]),
      );
      assert.deepEqual(await counts(), after);

      // Kegagalan pada teman ke-2 membatalkan pengeluaran, transfer ke-1, dan akun piutang baru teman ke-1.
      await admin.query(`CREATE OR REPLACE FUNCTION fail_second_split() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.kind='transfer' AND NEW.note LIKE 'Talangan GagalKedua%' THEN RAISE EXCEPTION 'injected second failure'; END IF; RETURN NEW; END $$`);
      await admin.query("CREATE TRIGGER fail_second_split BEFORE INSERT ON financial_activities FOR EACH ROW EXECUTE FUNCTION fail_second_split()");
      const beforeFail = await counts();
      await assert.rejects(() => postSplitBill({
        sourceAssetId: wallet,
        totalMinor: "200000",
        occurredAt: "2026-03-03T05:00:00.000Z",
        splits: [
          { person: "TemanBaruRollback", reimbursedMinor: "70000" },
          { person: "GagalKedua", reimbursedMinor: "50000" },
        ],
      }, randomUUID()), /injected second failure/);
      assert.deepEqual(await counts(), beforeFail);
      await admin.query("DROP TRIGGER fail_second_split ON financial_activities");
    });

    await t.test("piutang dilunasi sebagian, lalu penuh, lalu split bill lagi dengan orang yang sama: akunnya tetap satu", async () => {
      const { postReceivableSettlement } = await import("../src/lib/finance/receivable-settlement-service.ts");
      const { summarizeBalances } = await import("../src/lib/domain/net-worth.ts");
      const { isSettledReceivable, receivablePerson } = await import("../src/lib/domain/receivables.ts");
      const mine = async () => (await listAssets()).filter((item) => /kak villi/i.test(item.displayName));
      const worth = async () => summarizeBalances(await listAssets(true), [], "2026-12-31").get("IDR").netWorth;
      const split = () => postSplitBill({ sourceAssetId: wallet, totalMinor: "50000", occurredAt: "2026-03-05T05:00:00.000Z", splits: [{ person: "kak villi", reimbursedMinor: "50000" }] }, randomUUID());
      const settle = (receivedAmountMinor) => mine().then(([{ id }]) => postReceivableSettlement({ receivableAssetId: id, destinationAssetId: wallet, receivedAmountMinor, settlementMode: "partial", occurredAt: "2026-03-06T05:00:00.000Z" }, randomUUID()));
      const start = await worth();
      assert.equal((await split()).receivableCreated, true);
      const [created] = await mine();
      assert.deepEqual([created.displayName, receivablePerson(created), created.balanceMinor, isSettledReceivable(created)], ["Piutang · kak villi", "kak villi", "50000", false]);
      await settle("20000");
      assert.deepEqual((await mine()).map((item) => [item.balanceMinor, isSettledReceivable(item)]), [["30000", false]]);
      await settle("30000");
      // Lunas: hanya tampilannya yang disembunyikan, akunnya tetap aktif sehingga ditemukan lagi menurut nama.
      assert.deepEqual((await mine()).map((item) => [item.balanceMinor, item.isActive, isSettledReceivable(item)]), [["0", true, true]]);
      assert.equal((await split()).receivableCreated, false);
      assert.deepEqual((await mine()).map((item) => [item.id, item.balanceMinor, isSettledReceivable(item)]), [[created.id, "50000", false]]);
      assert.equal(await worth(), start);
    });
    hooks.deregister();
  } finally {
    globalThis.__splitTestAuthorized = false;
    await pool?.end();
    await admin.query("RESET search_path").catch(() => {});
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
