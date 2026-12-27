// T1: an email draft never gets an account (or a refunded expense) by guessing, neither in the list nor in the editor.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import fs from "node:fs";
import ts from "typescript";

registerHooks({
  resolve(specifier, context, next) {
    const url = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}`, import.meta.url)
      : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (url && !/\.[a-z]+$/i.test(url.pathname)) {
      const file = new URL(`${url.href}.ts`);
      if (fs.existsSync(file)) return next(file.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!/\.ts$/.test(url)) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText };
  },
});

const { draftAccountIssue, draftAccountOptions, draftCategory, draftRecordError, initialDraftState } = await import("../src/lib/sync/draft-form.ts");
const { ACTIVITY_LABELS, activityAmount } = await import("../src/components/transactions/activity-meta.ts");
const { activityTitle } = await import("../src/lib/finance/activity-title.ts");
const { canCover, likelyOrigins, originProblem, refundableMinor } = await import("../src/components/transactions/editor/refund-origin-rules.ts");
const { keepsAccountRole, resolveEditorAccounts } = await import("../src/components/transactions/editor/account-selection.ts");
const { lastUsedAccounts, lastUsedFrom, NOTHING_USED, withLatest } = await import("../src/components/transactions/editor/last-used.ts");

const asset = (id, extra = {}) => ({ id, displayName: id, currency: "IDR", exponent: 0, isActive: true, assetClass: "asset",
  normallySpendable: true, normallyLiquid: true, note: null, balanceMinor: "100", ...extra });
const bca = asset("bca"), mandiri = asset("mandiri"), archived = asset("lama", { isActive: false });
const usd = asset("usd", { currency: "USD", exponent: 2 }), card = asset("kartu", { assetClass: "liability", normallySpendable: false });
const receivable = asset("piutang", { assetClass: "receivable", normallySpendable: false });
const all = [usd, bca, mandiri, archived, card, receivable];
const draft = (kind, extra = {}) => ({ id: "d", kind, currency: "IDR", exponent: 0, amountMinor: "38000", feeMinor: "0", merchantName: "Toko",
  suggestedAssetId: null, suggestedCategoryId: null, ...extra });
const accounts = draftAccountOptions(all, "IDR");
const required = { currency: "IDR", exponent: 0 };

test("draft tanpa akun terpetakan terbuka kosong dan belum bisa dicatat, untuk ketiga jenis", () => {
  for (const [kind, message] of [["expense", /Pilih akun dulu/], ["income", /Pilih akun dulu/], ["transfer", /asal dan tujuan/]]) {
    const form = initialDraftState(draft(kind), accounts);
    assert.equal(form.sourceAssetId, "", kind);
    assert.equal(form.destinationAssetId, "", kind);
    assert.match(draftAccountIssue(form, accounts, "IDR"), message);
  }
});

test("akun hasil pencocokan masuk ke sisi yang benar dan pilihan pengguna menggantikannya", () => {
  const open = (kind) => initialDraftState(draft(kind, { suggestedAssetId: "mandiri" }), accounts);
  assert.equal(open("expense").sourceAssetId, "mandiri");
  assert.equal(draftAccountIssue(open("expense"), accounts, "IDR"), null);
  assert.equal(open("income").destinationAssetId, "mandiri");
  assert.equal(open("income").sourceAssetId, "");
  assert.equal(draftAccountIssue(open("income"), accounts, "IDR"), null);
  assert.equal(draftAccountIssue({ ...open("expense"), sourceAssetId: "bca" }, accounts, "IDR"), null);
  assert.match(draftAccountIssue({ ...open("expense"), sourceAssetId: "" }, accounts, "IDR"), /Pilih akun dulu/);
});

test("transfer wajib dua akun yang berbeda", () => {
  const form = initialDraftState(draft("transfer", { suggestedAssetId: "mandiri" }), accounts);
  assert.equal(form.destinationAssetId, "");
  assert.match(draftAccountIssue(form, accounts, "IDR"), /Pilih akun tujuan/);
  assert.match(draftAccountIssue({ ...form, sourceAssetId: "", destinationAssetId: "bca" }, accounts, "IDR"), /Pilih akun asal/);
  assert.match(draftAccountIssue({ ...form, destinationAssetId: "mandiri" }, accounts, "IDR"), /harus berbeda/);
  assert.equal(draftAccountIssue({ ...form, destinationAssetId: "bca" }, accounts, "IDR"), null);
});

test("pilihan akun hanya yang aktif dan semata uang; akun lain dianggap belum dipilih", () => {
  assert.deepEqual(accounts.map((item) => item.id), ["bca", "mandiri", "kartu", "piutang"]);
  for (const suggestedAssetId of ["usd", "lama", "tidak-ada"]) {
    assert.equal(initialDraftState(draft("expense", { suggestedAssetId }), accounts).sourceAssetId, "", suggestedAssetId);
  }
  assert.match(draftAccountIssue({ kind: "expense", sourceAssetId: "usd", destinationAssetId: "" }, accounts, "IDR"), /Pilih akun dulu/);
});

test("tanpa akun yang cocok, alasannya disebutkan beserta mata uangnya", () => {
  const euro = draftAccountOptions(all, "EUR");
  assert.deepEqual(euro, []);
  for (const kind of ["expense", "income", "transfer"]) {
    assert.match(draftAccountIssue(initialDraftState(draft(kind), euro), euro, "EUR"), /Belum ada akun aktif bermata uang EUR/);
  }
  assert.match(draftAccountIssue(initialDraftState(draft("transfer"), [usd]), [usd], "USD"), /butuh dua akun aktif bermata uang USD/);
});

test("Penyesuaian: bertanda menurut arah saldo, warnanya netral, dan catatan bawaan lama hanya diganti di tampilan", () => {
  const item = { kind: "adjustment", baseAmountMinor: "17000", currency: "IDR", exponent: 0, charges: [], note: "Rekap sisa dompet (kelebihan fisik)", recurringRuleName: null, categoryName: null };
  const up = activityAmount({ ...item, destinationAssetId: "bca", sourceAssetId: null }), down = activityAmount({ ...item, sourceAssetId: "bca", destinationAssetId: null });
  assert.match(up.text, /^\+Rp\s?17\.000$/); assert.match(down.text, /^−Rp\s?17\.000$/);
  assert.deepEqual([up.tone, down.tone], ["", ""]);
  assert.equal(ACTIVITY_LABELS.adjustment, "Penyesuaian");
  assert.equal(activityTitle(item, "Penyesuaian"), "Pencocokan saldo");
  assert.equal(activityTitle({ ...item, note: "Rekap sisa dompet (pengeluaran harian tunai)" }, ""), "Pencocokan saldo");
  assert.equal(activityTitle({ ...item, note: "Rekap sisa dompet kantor" }, ""), "Rekap sisa dompet kantor");
});

const editor = (input) => resolveEditorAccounts({ assets: all, adjustmentReason: "reconciliation", accountId: "", destinationId: "", ...input });

test("Ubah: kelima jenis membiarkan akun kosong sampai dipilih, termasuk asal transfer dan pelunasan", () => {
  for (const kind of ["expense", "income", "transfer", "repay", "refund"]) {
    const empty = editor({ kind, requireAccountChoice: required });
    assert.equal(empty.account, undefined, kind);
    assert.equal(empty.destination, undefined, kind);
    assert.equal(editor({ kind, accountId: "bca", requireAccountChoice: required }).account.id, "bca", kind);
    for (const accountId of ["usd", "lama"]) assert.equal(editor({ kind, accountId, requireAccountChoice: required }).account, undefined, `${kind} ${accountId}`);
  }
  for (const [kind, destinationId] of [["transfer", "mandiri"], ["repay", "kartu"]]) {
    const onlyDestination = editor({ kind, destinationId, requireAccountChoice: required });
    assert.equal(onlyDestination.destination.id, destinationId, kind);
    assert.equal(onlyDestination.account, undefined, `${kind}: asal tidak ditebak`);
    const onlySource = editor({ kind, accountId: "bca", requireAccountChoice: required });
    assert.equal(onlySource.destination, undefined, `${kind}: tujuan tidak ditebak`);
  }
  assert.equal(editor({ kind: "transfer", accountId: "piutang", requireAccountChoice: required }).destination, undefined);
});

test("Ubah: selama akun kosong, mata uang dan exponent mengikuti draft", () => {
  const usdDraft = { currency: "USD", exponent: 2 };
  for (const kind of ["expense", "income", "transfer", "repay", "refund"]) {
    const empty = editor({ kind, requireAccountChoice: usdDraft });
    assert.equal(empty.currency, "USD", kind);
    assert.equal(empty.exponent, 2, kind);
    assert.deepEqual(empty.effectivePrimaryPool.map((item) => item.id), ["usd"], kind);
  }
  const paid = { ...bca, id: "villi", displayName: "Piutang · kak villi", assetClass: "receivable", balanceMinor: "0" }, owing = { ...paid, id: "budi", balanceMinor: "5000" };
  const move = (input) => resolveEditorAccounts({ assets: [bca, mandiri, paid, owing], kind: "transfer", adjustmentReason: "reconciliation", accountId: "", destinationId: "", ...input });
  assert.deepEqual(move({}).effectivePrimaryPool.map((item) => item.id), ["bca", "mandiri", "budi"], "piutang lunas tidak ditawarkan sebagai asal");
  assert.ok(move({ accountId: "bca" }).effectiveDestinationOptions.some((item) => item.id === "villi"), "tetapi tetap bisa menjadi tujuan");
  assert.ok(move({ savedAccountId: "villi", accountId: "villi" }).account, "transaksi lama yang diubah tetap memakai akunnya");
  const plain = resolveEditorAccounts({ assets: [], kind: "expense", adjustmentReason: "reconciliation", accountId: "", destinationId: "" });
  assert.deepEqual([plain.currency, plain.exponent], ["IDR", 0]);
});

const ids = (items) => items.map((item) => item.id);

test("piutang tidak ditawarkan untuk uang keluar, masuk, refund, dan bayar utang; akun transaksi lama tetap ada", () => {
  for (const kind of ["expense", "income", "refund", "repay"]) {
    const open = editor({ kind, accountId: "piutang" });
    assert.equal(open.account, undefined, kind);
    assert.ok(!ids(open.effectivePrimaryPool).includes("piutang"), kind);
    assert.deepEqual(ids(editor({ kind, assets: [receivable] }).effectivePrimaryPool), [], `${kind}: tidak kembali ke semua akun`);
    const old = editor({ kind, accountId: "piutang", savedAccountId: "piutang" });
    assert.equal(old.account.id, "piutang", kind);
    assert.ok(ids(old.effectivePrimaryPool).includes("piutang"), kind);
  }
  assert.deepEqual(ids(editor({ kind: "repay", assets: [bca, receivable], accountId: "bca" }).effectiveDestinationOptions), []);
  for (const kind of ["transfer", "adjustment"]) assert.equal(editor({ kind, accountId: "piutang" }).account.id, "piutang", kind);
  assert.equal(editor({ kind: "transfer", accountId: "bca", destinationId: "piutang" }).destination.id, "piutang");
});

test("akun diurutkan dari yang paling sering dipakai; yang belum pernah dipakai tetap pada urutannya", () => {
  const open = editor({ kind: "transfer", assets: [bca, mandiri, card, receivable], accountUses: { kartu: 1, mandiri: 4 }, destinationUses: { piutang: 2 } });
  assert.deepEqual(ids(open.effectivePrimaryPool), ["mandiri", "kartu", "bca", "piutang"]);
  assert.deepEqual(ids(open.effectiveDestinationOptions), ["piutang", "bca", "mandiri", "kartu"]);
});

test("Ubah: daftar kosong disertai alasan; akun yang tidak cocok jenisnya tidak ikut ditawarkan", () => {
  const none = editor({ kind: "expense", requireAccountChoice: { currency: "EUR", exponent: 2 } });
  assert.match(none.accountEmptyReason, /bermata uang EUR/);
  const oneAccount = editor({ kind: "transfer", accountId: "usd", requireAccountChoice: { currency: "USD", exponent: 2 } });
  assert.match(oneAccount.destinationEmptyReason, /Belum ada akun lain bermata uang USD/);
  const noDebt = resolveEditorAccounts({ assets: [bca, mandiri], kind: "repay", adjustmentReason: "reconciliation", accountId: "bca", destinationId: "", requireAccountChoice: required });
  assert.deepEqual(noDebt.effectiveDestinationOptions, []);
  assert.match(noDebt.destinationEmptyReason, /kredit atau pinjaman bermata uang IDR/);
  assert.equal(editor({ kind: "expense", requireAccountChoice: required }).accountEmptyReason, null);
});

const spent = (id, net, extra = {}) => ({ id, kind: "expense", status: "posted", currency: "IDR", baseAmountMinor: "100000", netMinor: String(net), sourceAssetId: "bca", occurredAt: "2026-12-01T05:00:00.000Z", ...extra });
test("Refund: kemungkinan besar diurutkan dari nominal terdekat, lalu akun yang sama, lalu terbaru, paling banyak lima", () => {
  const items = [spent("jauh", 90000), spent("kurang", 49999), spent("lain", 50000, { sourceAssetId: "gopay", occurredAt: "2026-12-20T05:00:00.000Z" }), spent("lama", 50000), spent("baru", 50000, { occurredAt: "2026-12-10T05:00:00.000Z" }),
    spent("usd", 50000, { currency: "USD" }), spent("batal", 50000, { status: "voided" }), spent("dekat", 51000), spent("baru", 50000, { occurredAt: "2026-12-10T05:00:00.000Z" }), spent("terjauh", 99000)];
  const at = { currency: "IDR", needMinor: 50000n, accountId: "bca" };
  assert.deepEqual(likelyOrigins(items, at).map((item) => item.id), ["baru", "lama", "lain", "dekat", "jauh"]);
  assert.deepEqual(likelyOrigins(items, { ...at, needMinor: null }), [], "nominal kosong: yang terbaru dulu, tanpa tebakan");
});
test("Refund: sisa yang tidak cukup tidak ditawarkan, dan asal yang sudah dipilih diberi alasan tanpa diganti", () => {
  const money = (minor) => `Rp${minor}`, partly = spent("a", 30000);
  assert.equal(canCover(partly, "IDR", 30000n), true); assert.equal(canCover(partly, "IDR", 30001n), false); assert.equal(canCover(spent("b", 0), "IDR", null), false);
  assert.equal(originProblem(partly, "IDR", 30000n, null, money), null); assert.equal(originProblem(partly, "IDR", null, null, money), null);
  assert.equal(originProblem(partly, "IDR", 30001n, null, money), "Nominal melebihi sisanya, Rp30000.");
  assert.match(originProblem(partly, "USD", 1n, null, money), /memakai IDR/); assert.match(originProblem(spent("b", 0), "IDR", null, null, money), /seluruhnya/);
  const own = { originId: "a", amountMinor: "20000" };
  assert.equal(refundableMinor(partly, own), 50000n, "refund yang diubah boleh memakai lagi nominal lamanya"); assert.equal(refundableMinor(spent("c", 30000), own), 30000n);
  assert.equal(originProblem(partly, "IDR", 50000n, own, money), null); assert.notEqual(originProblem(partly, "IDR", 50001n, own, money), null);
});

test("Ubah: ganti jenis tidak membalik akun penerima menjadi akun pembayar", () => {
  assert.equal(keepsAccountRole("expense", "transfer"), true);
  assert.equal(keepsAccountRole("expense", "repay"), true);
  assert.equal(keepsAccountRole("income", "refund"), true);
  assert.equal(keepsAccountRole("income", "transfer"), false);
  assert.equal(keepsAccountRole("expense", "refund"), false);
});

test("di luar draft pun akun pertama di daftar tidak pernah dipilihkan", () => {
  for (const kind of ["expense", "income", "transfer", "borrow", "repay", "refund", "adjustment"]) {
    const empty = editor({ kind });
    assert.equal(empty.account, undefined, kind);
    assert.equal(empty.destination, undefined, kind);
    assert.deepEqual([empty.currency, empty.exponent], ["IDR", 0], kind);
  }
  const picked = editor({ kind: "transfer", accountId: "bca", destinationId: "kartu" });
  assert.deepEqual([picked.account.id, picked.destination.id], ["bca", "kartu"]);
  // Bayar tagihan: tujuan sudah pasti dan menentukan mata uang sampai akun asal dipilih.
  const dollars = [bca, usd, asset("kartu-usd", { currency: "USD", exponent: 2, assetClass: "liability" })];
  const bill = editor({ kind: "transfer", assets: dollars, destinationId: "kartu-usd" });
  assert.deepEqual([bill.account, bill.destination.id, bill.currency, bill.exponent], [undefined, "kartu-usd", "USD", 2]);
  assert.equal(editor({ kind: "transfer", assets: dollars, accountId: "bca", destinationId: "kartu-usd" }).destination, undefined);
});

test("akun dan kategori terakhir dipakai dibaca per jenis, tanpa hasil otomatisasi dan talangan split bill", () => {
  const item = (kind, sourceAssetId, destinationAssetId, categoryId = null, extra = {}) => ({ kind, sourceAssetId, destinationAssetId, categoryId, note: categoryId && `catatan ${categoryId}`, ...extra });
  const usesOf = (kind) => (kind === "income" ? ["gaji"] : ["kopi", "makan", "kopi"]).map((categoryId) => ({ categoryId, note: `catatan ${categoryId}` }));
  const history = [
    item("expense", "kartu", null, "listrik", { recurringRuleName: "PLN" }),
    item("transfer", "mandiri", "piutang"),
    item("expense", "bca", null, "kopi"),
    item("income", null, "mandiri", "gaji"),
    item("transfer", "bca", "mandiri"),
    item("expense", "mandiri", null, "makan"),
    item("expense", "mandiri", null, "kopi"),
  ];
  assert.deepEqual(lastUsedFrom("expense", history, all), { accountId: "bca", destinationId: "", categoryUses: usesOf("expense"), accountUses: { bca: 1, mandiri: 2 }, destinationUses: {} });
  assert.deepEqual(lastUsedFrom("income", history, all), { accountId: "mandiri", destinationId: "", categoryUses: usesOf("income"), accountUses: { mandiri: 1 }, destinationUses: {} });
  assert.deepEqual(lastUsedFrom("transfer", history, all), { accountId: "bca", destinationId: "mandiri", categoryUses: [], accountUses: { bca: 1 }, destinationUses: { mandiri: 1 } });
  assert.deepEqual(lastUsedFrom("borrow", history, all), NOTHING_USED);
  // Hanya ada hasil otomatisasi: akun tetap tidak ditebak, tetapi "Sering dipakai" tetap ada.
  assert.deepEqual(lastUsedFrom("expense", history.slice(0, 1), all), { ...NOTHING_USED, categoryUses: [{ categoryId: "listrik", note: "catatan listrik" }] });
  const next = withLatest(lastUsedFrom("expense", history, all), { accountId: "mandiri", destinationId: "", categoryId: "makan", note: " Nasi padang " });
  assert.deepEqual(next, { accountId: "mandiri", destinationId: "", categoryUses: [{ categoryId: "makan", note: "Nasi padang" }, ...usesOf("expense")], accountUses: { bca: 1, mandiri: 3 }, destinationUses: {} });
  // Piutang tidak menjadi akun awal, walaupun catatan terbaru memakainya.
  assert.equal(lastUsedFrom("expense", [item("expense", "piutang", null, "makan"), ...history], all).accountId, "bca");
  assert.equal(lastUsedFrom("income", [item("income", null, "piutang", "gaji")], all).accountId, "");
});

test("akun terakhir dipakai diabaikan bila sudah tidak aktif, atau tidak cocok membayar tujuan yang sudah ditentukan", () => {
  const activeOnly = all.filter((entry) => entry.isActive);
  const from = (accountId, fixed) => lastUsedAccounts({ accountId, destinationId: "mandiri", categoryUses: [] }, activeOnly, fixed);
  assert.deepEqual(from("bca"), { accountId: "bca", destinationId: "mandiri" });
  assert.equal(from("lama").accountId, "");
  assert.deepEqual(from("bca", "kartu"), { accountId: "bca", destinationId: "kartu" });
  for (const id of ["kartu", "piutang", "usd", "lama"]) assert.equal(from(id, "kartu").accountId, "", id);
});

test("a suggested category counts only while the form could still offer it", () => {
  const item = (extra) => ({ id: "c", displayName: "Belanja", appliesTo: "expense", isActive: true, systemKey: null, parentId: null, ...extra });
  const read = (extra, kind = "expense") => draftCategory(draft(kind, { suggestedCategoryId: "c" }), [item(extra)])?.id;
  assert.equal(read({}), "c");
  for (const extra of [{ id: "lain" }, { isActive: false }, { appliesTo: "income" }, { systemKey: "bank_admin_fee" }]) assert.equal(read(extra), undefined);
  assert.equal(read({}, "transfer"), undefined);
});

test("a reused key reads as a draft that was already recorded, never as a technical message", () => {
  const recorded = "Draft ini sudah tercatat. Periksa di Transaksi sebelum mencatat lagi.";
  assert.equal(draftRecordError(new Error("Kunci permintaan sudah digunakan untuk perubahan lain"), "x"), recorded);
  assert.equal(draftRecordError(new Error(recorded), "x"), recorded);
  assert.equal(draftRecordError(new Error("Koneksi terputus."), "x"), "Koneksi terputus.");
  assert.equal(draftRecordError(null, "Gagal."), "Gagal.");
});
