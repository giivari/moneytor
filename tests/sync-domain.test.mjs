import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import fs from "node:fs";
import ts from "typescript";

registerHooks({
  resolve(specifier, context, next) {
    const url = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}`, import.meta.url)
      : specifier.startsWith(".") && context.parentURL
        ? new URL(specifier, context.parentURL)
        : null;
    if (url && !/\.[a-z]+$/i.test(url.pathname)) {
      for (const ext of [".ts", ".tsx"]) {
        const file = new URL(url.href + ext);
        if (fs.existsSync(file)) return next(file.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (/\.tsx?$/.test(url)) {
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText,
      };
    }
    return next(url, context);
  },
});

const { parseSyncEmail } = await import("../src/lib/sync/parsers/index.ts");
const { parseIdrAmountMinor, parseIndonesianDateTime } = await import("../src/lib/sync/parsers/common.ts");
const { buildDynamicGmailQuery, extractEmailSenderDomain, normalizeSenderDomain } = await import("../src/lib/sync/domain-config.ts");
const { shouldAutoMergeShopee, buildMergedEnrichment, planWalletRecap } = await import("../src/lib/sync/merge.ts");
const { syncIngestAuthorization } = await import("../src/lib/sync/auth.ts");
const {
  extractMerchantSearchTokens,
  normalizeMerchantSignature,
  parentCategorySystemKey,
  suggestCategoryKeyFromMerchant,
} = await import("../src/lib/sync/category-suggest.ts");

test("amount and date helpers parse Livin dot-thousands, Shopee comma-thousands, and WIB timestamps", () => {
  assert.equal(parseIdrAmountMinor("Rp 80.000,00", "id_dot"), 80000n);
  assert.equal(parseIdrAmountMinor("Rp269.827", "id_dot"), 269827n);
  assert.equal(parseIdrAmountMinor("Rp 32,438", "en_comma"), 32438n);
  assert.equal(parseIdrAmountMinor("Rp 2,000", "en_comma"), 2000n);
  assert.equal(parseIndonesianDateTime("6 Des 2026", "10:47:32 WIB"), "2026-12-06T03:47:32.000Z");
  assert.equal(parseIndonesianDateTime("07 Des 2026 09:43:56"), "2026-12-07T02:43:56.000Z");
});

test("Livin by Mandiri parser handles QRIS, Debit, Transfer with fee, Top-Up, and Income", () => {
  const qris = parseSyncEmail({
    from: "noreply@bankmandiri.co.id",
    subject: "Pembayaran Berhasil",
    bodyText: [
      "Pembayaran Berhasil",
      "Halo NAMA PENGGUNA,",
      "Berikut adalah detail transaksi Anda dengan QR:",
      "Penerima",
      "Toko Roti Contoh",
      "KOTA CONTOH - ID",
      "Tanggal 6 Des 2026",
      "Jam 10:47:32 WIB",
      "Nominal Transaksi Rp 80.000,00",
      "No. Referensi 2612060000000001",
      "No. Ref. QRIS 612400000001",
      "Sumber Dana",
      "NAMA PENGGUNA",
      "****1234",
    ].join("\n"),
  });
  assert.ok(qris);
  assert.equal(qris.provider, "mandiri_livin");
  assert.equal(qris.kind, "expense");
  assert.equal(qris.amountMinor, "80000");
  assert.equal(qris.feeMinor, "0");
  assert.equal(qris.merchantName, "Toko Roti Contoh");
  assert.equal(qris.accountHint, "1234");
  assert.equal(qris.externalKey, "mandiri_livin:2612060000000001");

  const transfer = parseSyncEmail({
    from: "livin@bankmandiri.co.id",
    subject: "Transfer Berhasil",
    bodyText: [
      "Transfer Berhasil",
      "Penerima",
      "REKAN CONTOH",
      "Tanggal 6 Des 2026",
      "Jam 11:00:00 WIB",
      "Nominal Transaksi Rp 250.000,00",
      "Biaya Admin Rp 2.500,00",
      "No. Referensi 2612060000000002",
      "Sumber Dana",
      "****1234",
    ].join("\n"),
  });
  assert.ok(transfer);
  assert.equal(transfer.kind, "transfer");
  assert.equal(transfer.amountMinor, "250000");
  assert.equal(transfer.feeMinor, "2500");

  const income = parseSyncEmail({
    from: "livin@bankmandiri.co.id",
    subject: "Dana Masuk ke Rekening Anda",
    bodyText: [
      "Dana Masuk",
      "Pengirim",
      "PERUSAHAAN CONTOH",
      "Tanggal 6 Des 2026",
      "Jam 08:00:00 WIB",
      "Nominal Rp 5.000.000,00",
      "No. Referensi 2612060000000003",
    ].join("\n"),
  });
  assert.ok(income);
  assert.equal(income.kind, "income");
  assert.equal(income.amountMinor, "5000000");
  assert.equal(income.merchantName, "PERUSAHAAN CONTOH");
});

test("wondr by BNI parser handles side-by-side QRIS table, Transfer with fee, and Income", () => {
  const qrisHtml = `
    <p>Terima kasih udah bertransaksi dengan wondr by BNI! Kamu baru aja bayar pakai QRIS</p>
    <table>
      <tr><th>Penerima</th><th>Sumber dana</th></tr>
      <tr><td>Shopee Indonesia</td><td>NAMA PENGGUNA</td></tr>
      <tr><td>KOTA CONTOH, ID</td><td>TAPLUS MUDA • ********789</td></tr>
    </table>
    <p>Tanggal 06 Des 2026</p>
    <p>Waktu 09:34:31 WIB</p>
    <p>Nominal Rp269.827</p>
    <p>Total Rp269.827</p>
    <p>Jenis transaksi QRIS</p>
    <p>Reference ID 2026120600000001</p>
  `;
  const qris = parseSyncEmail({
    from: "notifikasi@bni.co.id",
    subject: "Transaksi QRIS wondr by BNI",
    bodyHtml: qrisHtml,
  });
  assert.ok(qris);
  assert.equal(qris.provider, "bni_wondr");
  assert.equal(qris.kind, "expense");
  assert.equal(qris.amountMinor, "269827");
  assert.equal(qris.merchantName, "Shopee Indonesia");
  assert.equal(qris.accountHint, "789");
  assert.equal(qris.externalKey, "bni_wondr:2026120600000001");
  assert.equal(qris.isShopeeLike, true);

  const transfer = parseSyncEmail({
    from: "notifikasi@bni.co.id",
    subject: "Transfer Berhasil",
    bodyText: [
      "wondr by BNI",
      "Penerima",
      "DOMPET CONTOH",
      "Tanggal 06 Des 2026",
      "Waktu 12:15:00 WIB",
      "Nominal Rp150.000",
      "Biaya admin Rp2.500",
      "Total Rp152.500",
      "Jenis transaksi BI-FAST",
      "Reference ID 2026120600000002",
      "Sumber dana",
      "TAPLUS • ********789",
    ].join("\n"),
  });
  assert.ok(transfer);
  assert.equal(transfer.kind, "transfer");
  assert.equal(transfer.amountMinor, "150000");
  assert.equal(transfer.feeMinor, "2500");

  const income = parseSyncEmail({
    from: "notifikasi@bni.co.id",
    subject: "Kamu terima transfer masuk",
    bodyText: [
      "wondr by BNI",
      "Pengirim",
      "REKAN PENGIRIM",
      "Tanggal 06 Des 2026",
      "Waktu 14:00:00 WIB",
      "Nominal Rp750.000",
      "Reference ID 2026120600000003",
    ].join("\n"),
  });
  assert.ok(income);
  assert.equal(income.kind, "income");
  assert.equal(income.amountMinor, "750000");
});

test("Shopee parser reads comma thousands, product title, service fee, and merges cleanly with bank draft", () => {
  const shopee = parseSyncEmail({
    from: "info@shopee.co.id",
    subject: "Pembayaran untuk pesanan #2612070000ABCD telah terkonfirmasi",
    bodyText: [
      "RINCIAN PESANAN",
      "No. Pesanan: #2612070000ABCD",
      "Tanggal Pemesanan: 07 Des 2026 09:41:35",
      "1. VITAMIN CONTOH 10 TABLET",
      "Subtotal: Rp 7,438",
      "Ongkos Kirim: Rp 23,000",
      "Biaya Layanan: Rp 2,000",
      "Total Pembayaran: Rp 32,438",
      "RINCIAN PEMBAYARAN",
      "Metode Pembayaran: Kartu Kredit/Debit",
      "Tanggal Pembayaran: 07 Des 2026 09:43:56",
      "Total Dibayarkan: Rp 32,438",
    ].join("\n"),
  });
  assert.ok(shopee);
  assert.equal(shopee.provider, "shopee");
  assert.equal(shopee.amountMinor, "32438");
  assert.equal(shopee.merchantName, "Shopee · VITAMIN CONTOH 10 TABLET");
  assert.equal(shopee.externalKey, "shopee:2612070000ABCD");

  const bankDebit = {
    provider: "mandiri_livin",
    kind: "expense",
    occurredAt: "2026-12-07T02:44:10.000Z",
    amountMinor: "32438",
    feeMinor: "0",
    merchantName: "SHOPEE INDONESIA",
  };
  assert.equal(shouldAutoMergeShopee(bankDebit, shopee), true);
  assert.equal(shouldAutoMergeShopee(shopee, bankDebit), true);

  // Mismatch amount or >45 min gap must NOT merge
  assert.equal(
    shouldAutoMergeShopee({ ...bankDebit, amountMinor: "99000" }, shopee),
    false,
  );
  assert.equal(
    shouldAutoMergeShopee({ ...bankDebit, occurredAt: "2026-12-07T05:00:00.000Z" }, shopee),
    false,
  );

  const enriched = buildMergedEnrichment(shopee.merchantName, shopee.note);
  assert.equal(enriched.merchantName, "Shopee · VITAMIN CONTOH 10 TABLET");
  assert.match(enriched.enrichmentNote, /Pesanan #2612070000ABCD/);
});

test("planWalletRecap handles shortage, surplus, balanced, and large bigint accurately", () => {
  const shortage = planWalletRecap(210000n, 125000n);
  assert.equal(shortage.status, "shortage");
  assert.equal(shortage.absDifferenceMinor, "85000");
  assert.equal(shortage.suggestedKind, "expense");

  const surplus = planWalletRecap(100000n, 150000n);
  assert.equal(surplus.status, "surplus");
  assert.equal(surplus.absDifferenceMinor, "50000");
  assert.equal(surplus.suggestedKind, "income");

  const balanced = planWalletRecap(50000n, 50000n);
  assert.equal(balanced.status, "balanced");
  assert.equal(balanced.suggestedKind, null);

  const huge = planWalletRecap(9007199254740993n, 9007199254740000n);
  assert.equal(huge.absDifferenceMinor, "993");
});

test("syncIngestAuthorization uses timing-safe Bearer validation", () => {
  assert.equal(syncIngestAuthorization("Bearer abc", undefined), 503);
  assert.equal(syncIngestAuthorization("Bearer wrong", "secret-token"), 401);
  assert.equal(syncIngestAuthorization(null, "secret-token"), 401);
  assert.equal(syncIngestAuthorization("Bearer secret-token", "secret-token"), "ok");
});

test("domain normalization and dynamic Gmail query builder support custom domains and fallback defaults", () => {
  assert.equal(normalizeSenderDomain("https://notif@BCA.CO.ID/"), "bca.co.id");
  assert.equal(normalizeSenderDomain("  "), "");
  assert.throws(() => normalizeSenderDomain("bukan-domain"));
  assert.equal(extractEmailSenderDomain("myBCA <alert@info.bca.co.id>"), "info.bca.co.id");

  const fallback = buildDynamicGmailQuery([]);
  assert.deepEqual(fallback.domains, ["bankmandiri.co.id", "bni.co.id", "shopee.co.id"]);
  assert.match(fallback.gmailQuery, /from:\(bankmandiri\.co\.id OR bni\.co\.id OR shopee\.co\.id\)/);

  const combined = buildDynamicGmailQuery(["seabank.co.id", "bca.co.id", "seabank.co.id"]);
  assert.deepEqual(combined.domains, ["bca.co.id", "seabank.co.id"]);
  assert.match(combined.gmailQuery, /from:\(bca\.co\.id OR seabank\.co\.id\)/);
});

test("automatic ingest rejects forged senders while manual paste stays lenient", () => {
  const spoofed = '"notif@bca.co.id" <evil@attacker.com>';
  assert.equal(extractEmailSenderDomain(spoofed), "attacker.com");
  assert.equal(extractEmailSenderDomain("notif@bca.co.id evil@attacker.com"), null);
  assert.equal(extractEmailSenderDomain("Bank <notif@bca.co.id> <evil@attacker.com>"), "attacker.com");
  const receipt = { subject: "Transaksi berhasil", bodyText: "Penerima: X\nNominal: Rp 750.000" };
  assert.equal(parseSyncEmail({ ...receipt, from: spoofed }, { customDomains: ["bca.co.id"] }), null);

  const presets = [
    ["mandiri_livin", "bankmandiri.co.id", "Livin by Mandiri\nPenerima: Toko\nNominal Transaksi: Rp 5.000.000"],
    ["bni_wondr", "bni.co.id", "wondr by BNI\nPenerima: Toko\nNominal: Rp 5.000.000\nTotal: Rp 5.000.000"],
    ["shopee", "shopee.co.id", "Rincian Pesanan\nTotal Pembayaran: Rp 32,438"],
  ];
  for (const [provider, domain, bodyText] of presets) {
    const parse = (from, options) => parseSyncEmail({ from, subject: "Notifikasi", bodyText }, options);
    for (const from of ["evil@attacker.com", `"info@${domain}" <evil@attacker.com>`, `x@${domain}.attacker.com`, `x@not${domain}`, undefined]) {
      assert.equal(parse(from), null, `${provider} must reject ${from}`);
    }
    assert.equal(parse(`Bank <info@${domain}>`)?.provider, provider);
    assert.equal(parse(`Bank <info@notif.${domain}>`)?.provider, provider);
    assert.equal(parse(undefined, { allowAnyCustomDomain: true })?.provider, provider);
  }
});

test("generic receipt parser handles custom Indonesian bank/e-wallet emails and ignores pure OTP alerts", () => {
  const bcaExpense = parseSyncEmail(
    {
      from: "myBCA <notifikasi@bca.co.id>",
      subject: "Transaksi QRIS Berhasil",
      bodyText: [
        "Transaksi QRIS berhasil diproses",
        "Merchant: KOPI KENANGAN JAKARTA",
        "Tanggal: 07 Des 2026",
        "Waktu: 11:20:00 WIB",
        "Nominal: Rp 35.000,00",
        "Biaya Admin: Rp 0",
        "No. Referensi: BCA998877",
        "Sumber Dana: Tahapan ****4321",
      ].join("\n"),
    },
    { customDomains: ["bca.co.id"] },
  );
  assert.ok(bcaExpense);
  assert.equal(bcaExpense.provider, "custom");
  assert.equal(bcaExpense.senderDomain, "bca.co.id");
  assert.equal(bcaExpense.kind, "expense");
  assert.equal(bcaExpense.amountMinor, "35000");
  assert.equal(bcaExpense.merchantName, "KOPI KENANGAN JAKARTA");
  assert.equal(bcaExpense.accountHint, "4321");
  assert.equal(bcaExpense.externalKey, "custom:bca.co.id:BCA998877");

  const seaIncome = parseSyncEmail(
    {
      from: "SeaBank <noreply@seabank.co.id>",
      subject: "Dana Masuk ke Rekening Anda",
      bodyText: [
        "Transfer masuk berhasil diterima",
        "Pengirim: KLIEN CONTOH",
        "Tanggal: 07 Des 2026 12:00:00 WIB",
        "Jumlah: Rp 1.250.000",
        "Ref ID: SEA12345",
      ].join("\n"),
    },
    { customDomains: ["seabank.co.id"] },
  );
  assert.ok(seaIncome);
  assert.equal(seaIncome.kind, "income");
  assert.equal(seaIncome.amountMinor, "1250000");
  assert.equal(seaIncome.merchantName, "KLIEN CONTOH");

  const otpOnly = parseSyncEmail(
    {
      from: "notifikasi@bca.co.id",
      subject: "Kode OTP Transaksi Anda",
      bodyText: "Jangan bagikan kode OTP 123456 kepada siapa pun.",
    },
    { customDomains: ["bca.co.id"] },
  );
  assert.equal(otpOnly, null);
});

test("category-suggest extracts clean tokens and classifies common Indonesian merchants safely", () => {
  assert.equal(normalizeMerchantSignature("Shopee · BRICK*3MTIX BY XXI - QRIS"), "brick 3mtix by xxi qris");
  assert.deepEqual(extractMerchantSearchTokens("QR KF 0348 DRAMAGA"), ["kf", "dramaga"]);
  assert.deepEqual(extractMerchantSearchTokens("BRICK*3MTIX BY XXI - QRIS"), ["3mtix", "xxi"]);

  assert.equal(suggestCategoryKeyFromMerchant("expense", "BRICK*3MTIX BY XXI - QRIS"), "entertainment_events");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "QR KF 0348 DRAMAGA"), "health_doctor");
  assert.equal(
    suggestCategoryKeyFromMerchant("expense", "Shopee · CETIRIZINE HCL GENERIK HJ 10 MG 1 STRIP @ 10 TABLET SALUT SELAPUT"),
    "health_doctor",
  );
  assert.equal(suggestCategoryKeyFromMerchant("expense", "KANTIN B-1 SIGNATURE GRAN"), "food_dining");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "Warung Hana , BGR TGH"), "food_dining");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "Nasi Goreng Mutiara"), "food_dining");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "GOGOKU BAKERY"), "food_snacks");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "cireng 2 bidadari"), "food_snacks");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "Tahu bulat R1"), "food_snacks");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "SPBU PERTAMINA 34161"), "transport_fuel");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "GRAB*A-12345"), "transport_ride");
  assert.equal(suggestCategoryKeyFromMerchant("expense", "PLN PRABAYAR"), "housing_electricity");

  assert.equal(suggestCategoryKeyFromMerchant("income", "Cashback Promo"), "other_cashback");
  assert.equal(suggestCategoryKeyFromMerchant("income", "Gaji Bulanan"), "salary_main");

  assert.equal(suggestCategoryKeyFromMerchant("expense", "[VM]-Advance Product"), null);
  assert.equal(suggestCategoryKeyFromMerchant("expense", "Toko ABC 123"), null);
  assert.equal(suggestCategoryKeyFromMerchant("transfer", "KANTIN B-1 SIGNATURE GRAN"), null);

  assert.equal(parentCategorySystemKey("food_snacks"), "food");
  assert.equal(parentCategorySystemKey("health_doctor"), "health");
  assert.equal(parentCategorySystemKey("entertainment_events"), "entertainment");
});
