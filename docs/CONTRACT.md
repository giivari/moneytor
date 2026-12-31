# Kontrak data backend -> frontend

Sumber: `src/lib/finance/summary.ts` (`financeSnapshot`), `src/lib/finance/types.ts`, `src/app/api/finance/**`.
Perubahan bentuk data wajib dicatat di sini (dengan contoh respons) sebelum frontend menyesuaikan.

## Aturan nominal

- Semua nominal uang adalah **string** berisi bilangan bulat minor unit (IDR eksponen 0, jadi `"1500000"` = Rp1.500.000). Bisa negatif (mis. `netWorthMinor`, `availableMinor`).
- Jangan `Number()`/float; pakai `BigInt` atau `parseMinor`/`formatMinor` dari `@/lib/domain/money`. Semua field berakhiran `Minor` mengikuti aturan ini.
- Request: nominal juga dikirim sebagai string (`amountMinor`, `openingAmountMinor`, `expectedMinor`, `correctedMinor`, `transferFeeMinor`, `charges[].amountMinor`, `creditInstallments.principalMinor|interestMinor`). Pengecualian: `creditInstallments.count` bertipe number.
- `exponent` (number) menyertai nominal yang perlu diformat; `currency` kode ISO 3 huruf.

## `financeSnapshot({ includeRecent = true, includeExpenses = true })`

Fungsi server (bukan route HTTP); wajib sesi pemilik; satu transaksi `REPEATABLE READ READ ONLY`. Mengembalikan:

| Field | Tipe | Arti |
|---|---|---|
| `assets` | `FinanceAsset[]` | Semua akun (lihat bawah), termasuk yang diarsipkan |
| `recent` | `FinanceActivity[]` | 6 aktivitas terbaru; `[]` jika `includeRecent=false` |
| `pendingAutomations` | `WorkspaceInstance[]` | Instans otomasi menunggu tindakan; `[]` jika `includeRecent=false` |
| `pendingSync?` | `{ count: number; items: SyncPendingSummary[] }` | Jumlah & maks 3 draft email terbaru berstatus `pending` (`count: 0, items: []` jika `includeRecent=false` atau belum dimigrasi) |
| `investment` | `{ totals: InvestmentTotal[]; hasHoldings: boolean }` | Ringkasan investasi per mata uang |
| `planningReady` | boolean | Skema perencanaan sudah termigrasi; jika false, reserved/due = 0 |
| `throughDay` | string `YYYY-MM-DD` | Cakrawala perencanaan (hari ini + 30 hari) |
| `currencies` | `CurrencySummary[]` | Satu entri per mata uang |

`CurrencySummary`:

| Field | Tipe | Arti |
|---|---|---|
| `currency` | string | Kode mata uang |
| `exponent` | number | Eksponen minor unit |
| `totalMinor` | string | Total aset: saldo non-kredit + kelebihan bayar kredit + nilai pasar investasi |
| `liquidMinor` | string | Saldo akun aktif `normallyLiquid`, bukan piutang |
| `eligibleMinor` | string | Saldo akun aktif `normallySpendable`, bukan piutang (sebelum cadangan) |
| `creditDebtMinor` | string | Tagihan kredit jatuh tempo s.d. `throughDay` |
| `liabilitiesMinor` | string | Seluruh kewajiban kredit belum lunas |
| `netWorthMinor` | string | Kekayaan bersih = aset - seluruh kewajiban |
| `reservedMinor` | string | Dana yang dicadangkan |
| `dueMinor` | string | Kewajiban jatuh tempo s.d. `throughDay` + `creditDebtMinor` |
| `coveredMinor` | string | Bagian `dueMinor` yang sudah ditutup cadangan |
| `uncoveredMinor` | string | Bagian `dueMinor` belum tertutup (`dueMinor = coveredMinor + uncoveredMinor`) |
| `spendableMinor` | string | `eligibleMinor - reservedMinor` |
| `availableMinor` | string | "Dana siap pakai" = `eligibleMinor - reservedMinor - uncoveredMinor` (`availableFunds`) |
| `expenseMinor` | string | Pengeluaran bulan berjalan; `"0"` jika `includeExpenses=false` |
| `unpricedCount` | number | Jumlah posisi investasi tanpa harga |

`FinanceAsset`: `id`, `displayName`, `currency`, `exponent`, `assetTypeId`, `assetTypeName`, `assetGroupId|null`, `assetGroupName|null`, `providerId|null`, `providerName|null`, `paymentNetworkId|null`, `normallyLiquid`, `normallySpendable` (boolean), `safeSuffix|null`, `note|null`, `isActive`, `openingMinor` (string), `balanceMinor` (string), `assetClass` (`"asset"|"liability"|"receivable"`), `creditInstallments?` (`{ activityId, seq, period "YYYY-MM", principalMinor, interestMinor, status "scheduled"|"cancelled", cancelledByActivityId? }[]`).

`FinanceActivity`: `id`, `cursorTime?`, `kind` (`income|expense|transfer|borrow|repay|refund|adjustment`), `baseAmountMinor`, `currency`, `exponent`, `sourceAssetId|null`, `sourceName|null`, `destinationAssetId|null`, `destinationName|null`, `categoryId|null`, `categoryRootId?|null` (kategori utamanya; sama dengan `categoryId` bila itu sendiri kategori utama, `null` bila tanpa kategori), `categoryName|null`, `occurredAt`, `createdAt?`, `note|null`, `status` (`posted|voided|superseded`), `replacesActivityId|null`, `refundOfActivityId?|null`, `adjustmentReason?|null`, `refundedMinor?`, `netMinor?` (pada `expense` berstatus `posted`: total refund rantai dari `refunded_in_chain` dan pengeluaran bersih dari `spending_effects`), `charges[]` (`{ id, typeId, typeName, systemKey?, amountMinor }`), `creditInstallments?` (`{ count, principalMinor, interestMinor }`), serta field opsional otomasi (`recurringRuleName`, `eventInstanceId`, `automationInstanceId`, `eventSource*`, dll.; lihat `types.ts`).

`InvestmentTotal`: `currency`, `exponent`, `marketMinor`, `pendingBuyMinor`, `costBasisMinor`, `pricedCostBasisMinor`, `unrealizedMinor`, `realizedMinor` (string), `unpricedCount` (number).

## `/api/finance/*`

Semua route: respons `Cache-Control: no-store`; tanpa sesi pemilik -> `401 {"error":"Sesi berakhir"}`. POST juga memeriksa origin (`assertRequestOrigin`), `Content-Type: application/json`, dan batas ukuran body. Kegagalan POST -> `400 {"error": "<pesan>"}`.

### GET `/api/finance/activities`

Query: `history=true|false` (sertakan void/superseded), `direction=desc|asc` (default `desc`), `orderBy=occurred|created` (default `occurred`; mengurutkan berdasar `occurred_at` vs `created_at` input sistem), `kind=income|expense|transfer|borrow|repay|refund|adjustment` (opsional), `nonRoutine=true|false` (default `false`; `true` hanya transaksi bertanda "Tidak rutin" di seluruh riwayat, termasuk refund dari pengeluaran bertanda), `after=<JSON {"at": timestamp, "id": uuid}>` (kursor, maks 200 karakter).
Respons: `{ items: FinanceActivity[] (maks 50), next: { at: string, id: string } | null }`. Parameter salah -> `400 {"error":"Urutan transaksi tidak valid"}`; gagal baca -> `500`.

`GET /api/finance/activities?nonRoutine=true&direction=desc`
```json
{ "items": [{ "id": "7d15a316-4b94-42a8-8ef3-dcff420b2285", "kind": "expense", "status": "posted", "baseAmountMinor": "2400000", "currency": "IDR", "exponent": 0, "note": "Laptop", "sourceName": "Rekening Contoh", "occurredAt": "2026-01-05T03:00:00.000Z", "nonRoutine": true, "charges": [] }], "next": null }
```
(Isi `items` disingkat; bentuk responsnya tidak berubah.)

### GET `/api/finance/activities/[id]`

Satu transaksi dalam versi terakhirnya, hanya membaca. Koreksi membuat catatan baru, jadi id lama diikuti lewat `replaces_activity_id` sampai penggantinya yang terbaru; `item.id` bisa berbeda dari id yang diminta.
Respons: `{ item: FinanceActivity }`; `item.status` `posted` atau `voided` (dibatalkan). Id bukan UUID -> `400 {"error":"Transaksi tidak valid"}`; tidak ada -> `404 {"error":"Transaksi ini tidak ditemukan."}`; gagal baca -> `500`.

```json
{ "item": { "id": "8c1f0c52-6d0e-4c1a-9a57-2f3f5f0b7a11", "replacesActivityId": "1d0f6a3e-0f0b-4c39-8a55-0f6a3e1d7b22", "kind": "expense", "status": "posted", "baseAmountMinor": "18000", "currency": "IDR", "exponent": 0, "note": null, "sourceName": "Dompet Contoh", "categoryId": "4b7e2c11-8a0d-4f63-9d52-6c1e0f7a2b33", "categoryRootId": "50000000-0000-4000-8000-000000000001", "categoryName": "Kopi & jajan", "occurredAt": "2026-01-05T03:00:00.000Z", "charges": [] } }
```
(Isi `item` disingkat; bentuknya sama dengan `items` di `GET /activities`.)

### POST `/api/finance/search`

Mencari di semua transaksi. Memakai POST supaya kata pencarian ada di isi permintaan, bukan di URL yang bisa tercatat di log.

Body: `query` (wajib, 2-80 karakter, maks 5 kata), `history` (boolean, default `false`; `true` menyertakan void/superseded), `limit` (1-50, default 50), serta `direction`, `orderBy`, `kind`, `nonRoutine`, dan `after` seperti `GET /activities` (`after` berupa objek, `nonRoutine` berupa boolean).

- Semua kata harus cocok, urutannya bebas. Tiap kata, termasuk angka, dicocokkan sebagai teks biasa (tanpa membedakan huruf besar) ke catatan, kategori, akun asal, atau akun tujuan. `%` dan `_` tidak punya arti khusus.
- Kata berupa nominal juga cocok bila **persis sama** dengan nominal pokok atau pokok ditambah biaya, dibaca menurut `minor_unit_exponent` mata uangnya: `23.000`, `23000`, `Rp23.000`; untuk USD `12,50` dan `12.50`.
- `Rp` yang berdiri sendiri di depan nominal diabaikan. Kode mata uang (`USD`) cocok dengan mata uang transaksi.

Respons: `{ items: FinanceActivity[], total: number, next: { at, id } | null }`; `total` adalah jumlah semua hasil dengan filter yang sama.

```json
{ "query": "kopi 23.000", "limit": 6 }
```
```json
{ "items": [{ "id": "8c1f0c52-6d0e-4c1a-9a57-2f3f5f0b7a11", "kind": "expense", "status": "posted", "baseAmountMinor": "23000", "currency": "IDR", "exponent": 0, "note": "Kopi susu", "sourceName": "Dompet Contoh", "categoryId": "4b7e2c11-8a0d-4f63-9d52-6c1e0f7a2b33", "categoryRootId": "50000000-0000-4000-8000-000000000001", "categoryName": "Kopi", "occurredAt": "2026-01-05T03:00:00.000Z", "charges": [] }], "total": 1, "next": null }
```
(Isi `items` disingkat; bentuknya sama dengan `GET /activities`.) Pencarian tidak sah -> `400 {"error":"Ketik minimal 2 karakter."}` atau `{"error":"Pencarian tidak valid"}`; gagal baca -> `500 {"error":"Pencarian gagal. Coba lagi."}`. Pesan tidak pernah memuat kata pencarian.

### GET `/api/finance/[operation]`

- `options` -> `{ assets: FinanceAsset[], currencies: { code, exponent }[], catalogs: { providers, paymentNetworks, assetTypes, assetGroups, transactionCategories, chargeTypes } }` (aset aktif saja, `listAssets(false)`).
- `asset-opening?id=<uuid>` -> `AssetOpeningHistory`: `{ originalMinor, effectiveMinor, currency, exponent, corrections: { id, previousMinor, correctedMinor, note|null, createdAt }[] }`.
- `asset-detail?id=<uuid>` -> `AssetDetailInfo`: `{ assetId, paymentNetworkName|null, openingEffectiveAt|null, createdAt, adminAutomationStatus ("active"|"paused"|"archived"|null), activitySummary: { activityCount (number), incomeMinor, expenseMinor, transferInMinor, transferOutMinor }, recentActivities: { id, kind, direction ("in"|"out"), amountMinor, chargesMinor, categoryName|null, counterpartyName|null, note|null, occurredAt }[] }`.
- operasi GET lain -> `404 {"error":"Tidak tersedia"}`; kegagalan -> `500 {"error": ...}`.

### POST `/api/finance/[operation]`

Body JSON objek. Respons sukses `200`; operasi tak dikenal -> `404 {"error":"Tidak tersedia"}`.

| operation | Body | Respons |
|---|---|---|
| `asset-create` | `displayName, assetTypeId, assetGroupId?, providerId?, paymentNetworkId?, normallyLiquid, normallySpendable, safeSuffix? (maks 4), note? (maks 1000), assetClass?, currency, openingAmountMinor (>= "0"), openingEffectiveAt (ISO)` | `{ id }` |
| `asset-update` | `id` + field aset di atas (tanpa saldo awal) | `{ ok: true }` |
| `asset-opening-correct` | `assetId, expectedMinor, correctedMinor, note?, idempotencyKey` | `{ id }` |
| `asset-archive` / `asset-restore` | `id` | `{ ok: true }` |
| `catalog-create` | `catalog, displayName, appliesTo? ("income"|"expense", untuk transactionCategories)` | `{ item }` |
| `catalog-rename` | `catalog, id, displayName` | `{ ok: true }` |
| `catalog-archive` / `catalog-restore` / `catalog-delete` | `catalog, id` | `{ ok: true }` |
| `post` | `draft: ActivityDraft, idempotencyKey, creditCycle? ("current"|"next"), creditInstallments? { count, principalMinor, interestMinor }` | `{ id }` |
| `replace` | `id, draft, idempotencyKey, creditCycle?, creditInstallments?` | `{ id }` (koreksi = reversal + posting baru) |
| `void` | `id, idempotencyKey` | `{ id }` (movement pembalik) |

`catalog` salah satu dari: `providers, paymentNetworks, assetTypes, assetGroups, transactionCategories, chargeTypes, instrumentTypes`.
`ActivityDraft`: `{ kind, amountMinor, sourceAssetId?, destinationAssetId?, categoryId?, charges?: { typeId, amountMinor }[], transferFeeMinor?, occurredAt, note? }`.
`idempotencyKey` maks 36 karakter; pengulangan dengan kunci sama tidak menggandakan posting. String teks dibatasi panjang (`displayName` 120, id 36).
Kesalahan lifecycle/koreksi saldo awal mengembalikan pesan spesifik (`400`); selain itu `400 {"error":"Perubahan tidak dapat disimpan. Periksa data dan coba lagi."}`.

## Tambahan: asset_class dan split bill atomik (migrasi 016)

`asset_class` selalu ditulis eksplisit di semua jalur pembuatan akun. `asset-create` tanpa `assetClass` kini disimpan sebagai `"asset"` secara eksplisit
(bukan default kolom). Akun piutang HARUS dikirim `assetClass: "receivable"`; jalur lama klien (asset-create tanpa kelas) tetap berjalan tetapi
menghasilkan akun `asset`, jadi frontend sebaiknya beralih ke `split-bill` di bawah.

### POST `/api/finance/asset-class-change`

Request: `{ "id": "<uuid aset>", "assetClass": "asset" | "liability" | "receivable", "idempotencyKey": "<uuid>" }`
Respons: `{ "assetId": "<uuid>", "assetClass": "receivable", "changed": true }`; `changed:false` bila kelas sudah sama (tidak ada catatan baru).
Ditolak (`400`, pesan "Kelas akun tidak dapat diubah selama masih ada jadwal cicilan...") bila akun punya `credit_installments` berstatus `scheduled`.
Kunci yang sama dengan isi berbeda -> `400 "Kunci permintaan sudah digunakan untuk perubahan lain"`. Setiap perubahan dicatat di tabel `asset_class_changes`.

### POST `/api/finance/split-bill`

Satu transaksi DB, satu `idempotencyKey`: pengeluaran pribadi (bila porsi pribadi > 0) + transfer talangan ke akun piutang + pembuatan akun piutang bila belum ada.
Request:
```json
{ "idempotencyKey": "<uuid>", "sourceAssetId": "<uuid>", "totalMinor": "300000", "reimbursedMinor": "200000",
  "occurredAt": "2026-03-01T05:00:00.000Z", "categoryId": "<uuid>?", "charges": [{ "typeId": "<uuid>", "amountMinor": "5000" }],
  "person": "Budi?", "note": "Makan malam?", "receivableAssetId": "<uuid>?" }
```
- `totalMinor` = pokok yang keluar dari akun sumber (porsi pribadi + talangan), tanpa biaya tambahan; `charges` menempel pada pengeluaran pribadi (wajib ada porsi pribadi).
- `receivableAssetId` opsional: harus akun `receivable` aktif, mata uang sama. Jika kosong: pakai akun receivable aktif pertama di mata uang itu, atau buat "Piutang & Talangan" (`assetClass: "receivable"`).
Respons: `{ "personalActivityId": "<uuid>|null", "transferActivityId": "<uuid>", "receivableAssetId": "<uuid>", "receivableCreated": true, "transfers": [{ "transferActivityId": "<uuid>", "receivableAssetId": "<uuid>", "receivableCreated": true, "person": "Budi?" }] }`.
Mode multi-teman (1–50 teman dalam satu transaksi DB & satu `idempotencyKey`): kirim `splits: [{ "reimbursedMinor": "100000", "person": "Budi?", "receivableAssetId": "<uuid>?" }, ...]` menggantikan `reimbursedMinor`/`person`/`receivableAssetId` di root; bila `person` diisi tanpa `receivableAssetId`, server memakai atau membuat akun `receivable` bernama `"Piutang · <person>"` di dalam transaksi yang sama, dan menyertakan array `transfers` di respons.
Ulangan dengan kunci dan isi sama mengembalikan respons yang sama tanpa posting ganda. Gagal di tengah = tidak ada yang tersimpan. Jalur lama (`asset-create` + dua `post`) tetap tersedia.

### POST `/api/finance/settle-receivable` (migrasi 024)

Satu transaksi DB, satu `idempotencyKey`: pelunasan piutang/talangan ke rekening pilihan, dengan penanganan selisih pembulatan.
Request:
```json
{ "idempotencyKey": "<uuid>", "receivableAssetId": "<uuid>", "destinationAssetId": "<uuid>", "receivedAmountMinor": "20000",
  "settlementMode": "partial", "occurredAt": "2026-03-01T05:00:00.000Z", "note": "opsional" }
```
- `receivableAssetId`: akun `receivable` aktif dengan saldo > 0. `destinationAssetId`: akun `asset` aktif (bukan kredit/piutang), mata uang sama.
- `settlementMode`: `"partial"` | `"close_with_adjustment"` (hanya berpengaruh bila diterima < sisa).
- Sisa piutang dibaca di server di dalam transaksi (akun dikunci). Catatan penyesuaian: `Selisih pembulatan pelunasan · <nama piutang>`.

| Kasus | Posting | Saldo piutang |
|---|---|---|
| diterima = sisa | transfer piutang -> tujuan sebesar diterima | 0 |
| diterima > sisa (mis. 20.000 untuk 19.900) | transfer sebesar sisa + income selisih (100) ke tujuan | 0 |
| diterima < sisa, `partial` (16.500 dari 17.000) | transfer sebesar diterima | 500 |
| diterima < sisa, `close_with_adjustment` | transfer sebesar diterima + expense selisih (500) dari piutang | 0 |

Respons: `{ "transferActivityId": "<uuid>", "adjustmentActivityId": "<uuid>|null", "adjustmentKind": "income|expense|null", "settlementMode": "partial" }`.
Ulangan dengan kunci dan isi sama mengembalikan respons yang sama tanpa posting ganda; kunci sama dengan isi berbeda -> `400 "Kunci permintaan sudah digunakan untuk perubahan lain"`. Gagal di tengah = tidak ada yang tersimpan. Tabel: `receivable_settlement_operations` (append-only).
Penyesuaian memakai kategori bawaan `other_income` / `other_expense` bila aktif.

Catatan otomatisasi: transaksi dari aturan otomatisasi yang catatannya kosong kini diberi catatan = nama aturan (`title`) saat diposting.

## Tambahan: jenis aktivitas utang dan koreksi (migrasi 017)

`ActivityDraft.kind` (POST `/api/finance/post`, `replace`) kini menerima `borrow | repay | refund | adjustment` selain `income | expense | transfer`.
Tipe TypeScript: `ActivityKind` tetap 3 jenis lama (dipakai UI, otomasi, impor); `DebtActivityKind` dan `AnyActivityKind` ada di `src/lib/finance/types.ts`.
**Peringatan frontend:** `GET /api/finance/activities` dan `financeSnapshot().recent` dapat mengembalikan `kind` baru walau tipe `FinanceActivity.kind` masih `ActivityKind`;
komponen yang mengindeks label berdasarkan `kind` perlu menangani empat jenis ini (belum diubah, di luar lingkup backend).
Nominal tetap string minor unit. Aturan: borrow BUKAN pemasukan; pokok repay BUKAN pengeluaran, bunga adalah biaya; refund mengurangi pengeluaran (bukan pemasukan);
adjustment dilaporkan terpisah. Otomasi, recurring, dan impor tetap hanya 3 jenis lama; jenis baru bukan pemicu otomasi.

| kind | Field | Ledger (satu pergerakan per sisi aset) | Syarat |
|---|---|---|---|
| `borrow` | `sourceAssetId` (liability), `destinationAssetId`, `amountMinor` | liability `-P`, tujuan `+P` | sumber `asset_class='liability'`; tanpa kategori/biaya |
| `repay` | `sourceAssetId` (pembayar), `destinationAssetId` (liability), `amountMinor`, `charges?: [{typeId (system_key loan_interest "Bunga pinjaman"), amountMinor}]` (maks 1) | pembayar `-P`, liability `+P`, bunga `-I` di pembayar | tujuan liability |
| `refund` | `destinationAssetId`, `amountMinor`, `refundOfActivityId` | tujuan `+P` | asal = pengeluaran posted, mata uang sama; kategori disalin dari asal; total refund aktif <= pokok + biaya asal; pengeluaran asal tidak dapat di-void/dikoreksi selama masih ada refund aktif |
| `adjustment` | tepat satu dari `destinationAssetId` (naik) atau `sourceAssetId` (turun), `amountMinor`, `adjustmentReason` (`reconciliation` \| `opening_debt`) | `+P` atau `-P` | `opening_debt`: hanya `sourceAssetId` dan akun liability; saldo awal akun tetap 0 |

Jadwal pokok: `borrow` dan `opening_debt` boleh membawa `creditCycle` + `creditInstallments { count >= 2, principalMinor, interestMinor: "0" }` (bunga selalu dibukukan saat `repay`);
tanpa jadwal seluruh pokok menjadi tagihan saat ini. `creditDebtMinor`/`availableMinor` memakai rumus yang sama.

Contoh `repay`:
```json
{ "draft": { "kind": "repay", "amountMinor": "1000000", "sourceAssetId": "<uuid>", "destinationAssetId": "<uuid liability>",
  "charges": [{ "typeId": "<uuid loan_interest>", "amountMinor": "50000" }], "occurredAt": "2026-03-01T05:00:00.000Z" }, "idempotencyKey": "<uuid>" }
```
Respons: `{ "id": "<uuid>" }`. Contoh `refund`: `{ "draft": { "kind": "refund", "amountMinor": "40000", "destinationAssetId": "<uuid>", "refundOfActivityId": "<uuid expense>", "occurredAt": "..." }, "idempotencyKey": "<uuid>" }`.

`FinanceActivity` mendapat `refundOfActivityId?: string|null`, `adjustmentReason?: "reconciliation"|"opening_debt"|null`, serta pada aktivitas `expense` berstatus `posted` langsung memuat `refundedMinor?: string` dan `netMinor?: string` (dari `refunded_in_chain` dan `spending_effects`).
GET `/api/finance/activities?kind=` menerima ketujuh jenis.
Analitik (`FinancialMeasures`) mendapat `adjustmentInMinor`, `adjustmentOutMinor`, `debtBorrowedMinor`, `debtRepaidMinor`, `refundCount` (string, opsional);
`expensePrincipalMinor`/`spendingMinor` sudah dikurangi refund (bisa negatif per kategori) dan memuat bunga repay; `incomeMinor` tidak terpengaruh.
`monthlyExpenses`/`expenseMinor` dan anggaran terpakai juga mengurangi refund dan menghitung bunga repay.
Ekspor transaksi memberi label "Pinjaman cair", "Pelunasan pinjaman", "Refund", "Penyesuaian saldo".

## Tambahan: katalog bertingkat dan sifat kategori (migrasi 018/019)

Sumber isi katalog bawaan: `docs/CATALOG.md` (seed 019). Kategori dua tingkat: induk (`parentId: null`) dan anak. Anak selalu sejenis dengan induknya (income/expense).
`nature` (sifat, hanya pengeluaran): `need | want | obligation | social | saving`; anak tanpa sifat mewarisi sifat induk saat dibuat.
`parentId` dan `nature` hanya boleh berubah dari `null` ke nilai (sekali); setelah terisi terkunci. Sifat efektif: `effectiveNature = natureOverride ?? nature ?? sifat induk`.

`GET /api/finance/options` (`catalogs.transactionCategories[]`) dan `listCatalog("transactionCategories")` kini memuat `parentId`, `nature`, `natureOverride`, `effectiveNature`.
Contoh nyata (fixture `tests/catalog-db.test.mjs`):
```json
{"id":"50000000-0000-4000-8000-000000000120","displayName":"Makan di luar","systemKey":"food_dining","isBuiltIn":true,"isActive":true,
 "appliesTo":"expense","parentId":"50000000-0000-4000-8000-000000000001","nature":"want","natureOverride":null,"effectiveNature":"want"}
```
- `POST /api/finance/catalog-create` dengan `catalog: "transactionCategories"` menerima `parentId?` (induk tingkat 1, jenis sama). Tanpa `parentId` kategori menjadi induk. Respons `{ item }` memuat field di atas.
- `POST /api/finance/category-nature` body `{ "id": "<uuid kategori pengeluaran>", "nature": "saving" | null }` -> `{ "ok": true }`. Override milik pengguna; `null` menghapusnya; entri bawaan tidak diubah.
- Entri demo 002 yang tidak terpakai dinonaktifkan; jenis aset baru (`time_deposit, gold, prepaid_card, credit_card, paylater, loan, receivable`) dan jenis biaya baru (`cash_withdrawal_fee, stamp_duty, penalty_fee, shipping_fee, top_up_fee`) tersedia.
- Analitik (`byCategory` tidak berubah): `byCategoryParent: DimensionRow[]` (pengeluaran dikelompokkan ke induk; kategori induk adalah grupnya sendiri; `key`=id induk atau `uncategorized`)
  dan `byNature: DimensionRow[]` (`key` = sifat efektif atau `none` = "Tanpa sifat"; nama Indonesia: Kebutuhan, Keinginan, Kewajiban, Sosial, Tabungan). Refund dihitung negatif seperti pada `byCategory`.
- Catatan: `listCatalog` masih menjalankan pembersihan runtime lama untuk penyedia/jaringan demo (hapus bila tak terpakai) dan menandai kategori "biaya admin" sebagai bawaan `bank_admin_fee`; tidak diubah di tugas ini.

## Tambahan: rekonsiliasi angka (migrasi 020)

Satu definisi pengeluaran untuk semua laporan (view `spending_effects`): **pengeluaran = pokok expense + semua biaya (biaya expense, biaya transfer, bunga repay) − refund**.
Pembelian kartu kredit/cicilan = pengeluaran penuh saat pembelian; pembayaran tagihan kartu = transfer (bukan pengeluaran); bunga cicilan = biaya.
Pokok borrow, pokok repay, transfer, dan adjustment bukan pengeluaran. Refund dihitung pada TANGGAL REFUND terhadap akun dan kategori versi terbaru pengeluaran asal
(mengikuti rantai koreksi `replaces_activity_id`). Pengeluaran asal boleh dikoreksi selama tidak di bawah total refund; void pengeluaran ditolak selama masih ada refund aktif.
Bulan dikelompokkan memakai Asia/Jakarta (1 Nov 00:30 WIB masuk November). **Pengeluaran bersih per kategori/bulan boleh negatif di backend; frontend yang membatasi tampilan di 0.**
Refund tidak pernah masuk `incomeMinor`. Saldo akun punya satu sumber (`listAssets`; `listAssetBalances` memanggilnya). `netWorthMinor` = Σ saldo akun + nilai pasar investasi (kewajiban bersaldo negatif).

- `AssetDetailInfo.activitySummary.expenseMinor` kini pengeluaran bersih yang dibayar dari akun itu (termasuk biaya transfer dan bunga repay, dikurangi refund); field baru `refundMinor` (sudah terkurang dari `expenseMinor`); `transferOutMinor` hanya pokok.
  Contoh nyata (fixture `tests/reconcile-db.test.mjs`, akun dompet):
  `{"activityCount":14,"incomeMinor":"5000000","expenseMinor":"1074500","refundMinor":"200000","transferInMinor":"0","transferOutMinor":"520000"}`
- Analitik: `expenseItems[].refundedMinor` (total refund sampai kini atas pengeluaran itu; `spendingMinor` tetap bruto) dan daftar baru `spendingItems[]` (`readSpendingItems`) yang jumlahnya persis `spendingMinor` periode (refund negatif).
  Contoh: `{"id":"…","kind":"refund","occurredAt":"2026-11-04T05:00:00.000Z","currency":"IDR","exponent":0,"amountMinor":"-50000","assetId":"…","categoryId":"50000000-0000-4000-8000-000000000002","categoryName":"Transport"}`
  `kind`: `expense | transfer | repay | refund`; transfer dan repay hanya memuat biayanya.
- Dimensi `account` di analitik untuk refund memakai akun pembayar pengeluaran asal.
- `monthlyExpenses(at?)` / `expenseMinor` snapshot memakai definisi yang sama (refund mengurangi di bulan refund).
- `listCatalog` kini baca-saja; penyedia/jaringan demo yang tidak terpakai dihapus oleh migrasi 020. Penandaan kategori "biaya admin" sebagai `bank_admin_fee` dihapus dari kode (ditangani skrip lokal terpisah).

<!-- contract-examples:start -->
## Contoh nyata dari fixture tes

Dibangkitkan oleh `scripts/contract-examples.mjs` (jangan edit tangan; jalankan ulang untuk memperbarui). Nominal selalu string minor unit; **boleh negatif** ditandai di arti field.

### Arti field

- **Aktivitas:** `kind` jenis aktivitas; `baseAmountMinor` pokok (string minor unit, selalu positif); `sourceAssetId`/`destinationAssetId` akun asal/tujuan; `status` posted|voided|superseded; `charges[]` biaya (`amountMinor` > 0); `refundOfActivityId` pengeluaran yang di-refund; `refundedMinor`/`netMinor` total refund rantai dan pengeluaran bersih pada aktivitas `expense` posted; `adjustmentReason` reconciliation|opening_debt.
- **Akun:** `assetClass` asset|liability|receivable; `balanceMinor` saldo = saldo awal + ledger (**boleh negatif** untuk liability); `openingMinor` saldo awal (>= 0); `creditInstallments[]` jadwal tagihan per bulan (`period` YYYY-MM, `principalMinor`, `interestMinor`, `status` scheduled|cancelled).
- **Katalog:** `parentId` induk tingkat 1 (null = induk); `nature` sifat sendiri; `natureOverride` sifat pilihan pengguna; `effectiveNature` = override, lalu sifat sendiri, lalu sifat induk (null = tanpa sifat).
- **Item:** `id` aktivitas; `kind` expense|transfer|repay|refund; `amountMinor` (**refund negatif**); `refundedMinor` total refund atas pengeluaran itu; `netMinor` bruto dikurangi refund.
- **Ringkasan akun:** `expenseMinor` pengeluaran bersih yang dibayar dari akun (sudah dikurangi refund; **boleh negatif**); `refundMinor` refund yang diterima atas pengeluaran akun itu; `transferOutMinor` pokok transfer keluar.
- **Analitik:** `expensePrincipalMinor` pokok pengeluaran dikurangi refund (**boleh negatif**); `spendingMinor` pengeluaran bersih termasuk semua biaya (**boleh negatif**); `netMinor` pemasukan - pengeluaran (**boleh negatif**); `debtBorrowedMinor`/`debtRepaidMinor` arus pokok utang (bukan pemasukan/pengeluaran); `adjustmentInMinor`/`adjustmentOutMinor` penyesuaian saldo; `refundCount` jumlah refund.
- **Snapshot:** `totalMinor` total aset; `liabilitiesMinor` seluruh kewajiban kredit; `creditDebtMinor` tagihan jatuh tempo s.d. horizon; `netWorthMinor` kekayaan bersih (**boleh negatif**); `eligibleMinor` saldo akun yang dapat dipakai; `availableMinor` dana siap pakai = eligible - reserved - uncovered (**boleh negatif**); `expenseMinor` pengeluaran bulan berjalan (**boleh negatif** bila refund melebihi).

### Contoh

#### Aktivitas `borrow` (hasil `listActivities`)

Pinjaman cair: dari akun liability ke akun tujuan. Bukan pemasukan.

```json
{
  "id": "<id-1>",
  "kind": "borrow",
  "baseAmountMinor": "2000000",
  "currency": "IDR",
  "sourceAssetId": "<id-2>",
  "destinationAssetId": "<id-3>",
  "status": "posted",
  "occurredAt": "2026-10-26T05:00:00.000Z"
}
```

#### Aktivitas `repay`

Pokok pelunasan bukan pengeluaran; bunga ada di `charges` (jenis loan_interest) dan adalah biaya.

```json
{
  "id": "<id-4>",
  "kind": "repay",
  "baseAmountMinor": "500000",
  "sourceAssetId": "<id-3>",
  "destinationAssetId": "<id-2>",
  "charges": [
    {
      "id": "<id-5>",
      "typeId": "60000000-0000-4000-8000-000000000007",
      "typeName": "Bunga pinjaman",
      "systemKey": "loan_interest",
      "amountMinor": "20000"
    }
  ],
  "status": "posted"
}
```

#### Aktivitas `refund`

Mengurangi pengeluaran asal (`refundOfActivityId`), tidak masuk pemasukan; kategori mengikuti pengeluaran asal.

```json
{
  "id": "<id-6>",
  "kind": "refund",
  "baseAmountMinor": "100000",
  "destinationAssetId": "<id-3>",
  "categoryId": "50000000-0000-4000-8000-000000000003",
  "categoryName": "Belanja",
  "refundOfActivityId": "<id-7>",
  "status": "posted"
}
```

#### Aktivitas `expense` dengan `refundedMinor` dan `netMinor` (hasil `listActivities`)

Pengeluaran posted langsung memuat total refund rantai (`refundedMinor`) dan pengeluaran bersih (`netMinor`) dari sumber `spending_effects`.

```json
{
  "id": "<id-7>",
  "kind": "expense",
  "baseAmountMinor": "420000",
  "refundedMinor": "100000",
  "netMinor": "320000",
  "sourceAssetId": "<id-3>",
  "categoryId": "50000000-0000-4000-8000-000000000003",
  "categoryName": "Belanja",
  "status": "posted"
}
```

#### Aktivitas `adjustment`

Selisih saldo; hanya satu sisi akun; dilaporkan terpisah dari pemasukan/pengeluaran.

```json
{
  "id": "<id-8>",
  "kind": "adjustment",
  "baseAmountMinor": "700",
  "destinationAssetId": "<id-3>",
  "adjustmentReason": "reconciliation",
  "status": "posted"
}
```

#### Hasil `POST /api/finance/split-bill`

Satu transaksi, satu kunci idempoten.

```json
{
  "personalActivityId": "<id-9>",
  "transferActivityId": "<id-10>",
  "receivableAssetId": "<id-11>",
  "receivableCreated": true
}
```

#### Akun kredit dengan `assetClass` dan `creditInstallments` (`listAssets`/`options`)

`assetClass` adalah satu-satunya sumber klasifikasi; `balanceMinor` akun liability bernilai negatif.

```json
{
  "id": "<id-12>",
  "displayName": "Kartu kredit",
  "assetClass": "liability",
  "balanceMinor": "-630000",
  "openingMinor": "0",
  "creditInstallments": [
    {
      "activityId": "<id-13>",
      "seq": 1,
      "period": "2026-12",
      "principalMinor": "200000",
      "interestMinor": "10000",
      "status": "scheduled"
    },
    {
      "activityId": "<id-13>",
      "seq": 2,
      "period": "2027-01",
      "principalMinor": "200000",
      "interestMinor": "10000",
      "status": "scheduled"
    },
    {
      "activityId": "<id-13>",
      "seq": 3,
      "period": "2027-02",
      "principalMinor": "200000",
      "interestMinor": "10000",
      "status": "scheduled"
    }
  ]
}
```

#### Katalog kategori (`listCatalog`/`catalogs.transactionCategories`) bawaan

Anak katalog dengan `parentId`, `nature` sendiri, dan `effectiveNature`.

```json
{
  "id": "50000000-0000-4000-8000-000000000120",
  "displayName": "Makan di luar",
  "systemKey": "food_dining",
  "isBuiltIn": true,
  "isActive": true,
  "appliesTo": "expense",
  "parentId": "50000000-0000-4000-8000-000000000001",
  "nature": "want",
  "natureOverride": null,
  "effectiveNature": "want"
}
```

#### Katalog kategori buatan pengguna dengan override (`category-nature`)

Request `POST /api/finance/category-nature` = `{ "id": "<id kategori>", "nature": "saving" }` -> `{ "ok": true }`; hasilnya terlihat di sini.

```json
{
  "id": "<id-14>",
  "displayName": "Kopi susu",
  "systemKey": null,
  "isBuiltIn": false,
  "isActive": true,
  "appliesTo": "expense",
  "parentId": "50000000-0000-4000-8000-000000000001",
  "nature": "need",
  "natureOverride": "saving",
  "effectiveNature": "saving"
}
```

#### `spendingItems[]` (refund dan biaya repay)

Satu baris per aktivitas yang membelanjakan uang dalam periode; jumlahnya persis `spendingMinor` periode.

```json
[
  {
    "id": "<id-6>",
    "kind": "refund",
    "occurredAt": "2026-11-02T05:00:00.000Z",
    "currency": "IDR",
    "exponent": 0,
    "amountMinor": "-100000",
    "assetId": "<id-3>",
    "categoryId": "50000000-0000-4000-8000-000000000003",
    "categoryName": "Belanja"
  },
  {
    "id": "<id-4>",
    "kind": "repay",
    "occurredAt": "2026-10-28T05:00:00.000Z",
    "currency": "IDR",
    "exponent": 0,
    "amountMinor": "20000",
    "assetId": "<id-3>",
    "categoryId": null,
    "categoryName": null
  },
  {
    "id": "<id-9>",
    "kind": "expense",
    "occurredAt": "2026-10-25T05:00:00.000Z",
    "currency": "IDR",
    "exponent": 0,
    "amountMinor": "180000",
    "assetId": "<id-3>",
    "categoryId": null,
    "categoryName": null
  }
]
```

#### `expenseItems[]` dengan `refundedMinor` dan `netMinor`

`spendingMinor` tetap bruto; `refundedMinor` total refund sampai kini; `netMinor` = bruto - refund.

```json
[
  {
    "id": "<id-7>",
    "baseAmountMinor": "420000",
    "chargesMinor": "0",
    "spendingMinor": "420000",
    "refundedMinor": "100000",
    "netMinor": "320000",
    "categoryName": "Belanja"
  }
]
```

#### `activitySummary` pada detail akun (`GET /api/finance/asset-detail`)

Ringkasan akun dompet.

```json
{
  "activityCount": 8,
  "incomeMinor": "5000000",
  "expenseMinor": "520000",
  "refundMinor": "100000",
  "transferInMinor": "0",
  "transferOutMinor": "120000"
}
```

#### `byCategoryParent` dan `byNature` (analitik)

Pengeluaran dikelompokkan ke induk katalog dan sifat efektif (`none` = tanpa sifat).

```json
{
  "byCategoryParent": [
    {
      "key": "50000000-0000-4000-8000-000000000003",
      "name": "Belanja",
      "expensePrincipalMinor": "320000",
      "spendingMinor": "320000",
      "netMinor": "-320000",
      "adjustmentInMinor": "0",
      "debtBorrowedMinor": "0",
      "debtRepaidMinor": "0",
      "refundCount": "1"
    },
    {
      "key": "uncategorized",
      "name": "Tanpa kategori",
      "expensePrincipalMinor": "780000",
      "spendingMinor": "810000",
      "netMinor": "-810000",
      "adjustmentInMinor": "0",
      "debtBorrowedMinor": "0",
      "debtRepaidMinor": "0",
      "refundCount": "0"
    }
  ],
  "byNature": [
    {
      "key": "none",
      "name": "Tanpa sifat",
      "expensePrincipalMinor": "780000",
      "spendingMinor": "810000",
      "netMinor": "-810000",
      "adjustmentInMinor": "0",
      "debtBorrowedMinor": "0",
      "debtRepaidMinor": "0",
      "refundCount": "0"
    },
    {
      "key": "want",
      "name": "Keinginan",
      "expensePrincipalMinor": "320000",
      "spendingMinor": "320000",
      "netMinor": "-320000",
      "adjustmentInMinor": "0",
      "debtBorrowedMinor": "0",
      "debtRepaidMinor": "0",
      "refundCount": "1"
    }
  ]
}
```

#### Ringkasan mata uang di `financeSnapshot().currencies[]`

`netWorthMinor` dan `availableMinor` (dana siap pakai).

```json
{
  "currency": "IDR",
  "totalMinor": "15980700",
  "liabilitiesMinor": "2130000",
  "creditDebtMinor": "1710000",
  "netWorthMinor": "13850700",
  "eligibleMinor": "15860700",
  "reservedMinor": "0",
  "uncoveredMinor": "1710000",
  "availableMinor": "14150700",
  "expenseMinor": "-100000"
}
```
<!-- contract-examples:end -->

## Perubahan kontrak: audit 2026-11-14 (migrasi 021-023)

- `POST /api/finance/asset-create`: field baru opsional `idempotencyKey` (UUID). Kunci yang sama + isi sama mengembalikan `{ id }` aset yang sama
  (tanpa saldo awal kedua); kunci sama + isi beda ditolak. Klien (form Aset, fasilitas kredit, piutang split bill) selalu mengirimnya.
  Tabel baru `asset_create_requests` (migrasi 023).
- `POST /api/planning` aksi `delete` kini soft-delete: respons tetap `{ id }`, data tidak dihapus. Budget/goal/reserve diarsipkan
  (`isActive=false`, `archivedAt`/`releasedAt` terisi), kewajiban terbuka menjadi `cancelled`, cadangan terkait dilepas. Guard DELETE migrasi 007
  dipulihkan oleh migrasi 021; kode runtime dan `scripts/vercel-db-setup.mjs` tidak lagi mengubah fungsi guard.
- `POST /api/auth/*`: batas percobaan kini hanya menghitung kegagalan per klien (bucket `kind:<hmac(IP, garam harian)>`, 15 menit; login 20, recovery 10,
  bootstrap 10, security 20) dan sesi aktif punya bucket `session:` sendiri (120/15 menit). IP mentah tidak disimpan (migrasi 022, tabel `auth_rate_salts`).
  Respons galat tetap generik. `MONETA_ORIGIN`/`MONETA_RP_ID` tidak lagi ditulis ulang dari header host.
- `GET /api/health`: `migrations: "ok"` hanya bila migrasi `REQUIRED_MIGRATION` (`src/lib/db/required-migration.ts`) terpasang; tes menjaga nilainya.
- Impor: kolom biaya pada baris pengeluaran kini dibukukan sebagai charge "Biaya Admin" (sebelumnya dibuang); tanggal tanpa zona waktu dan serial Excel
  berjam dibaca sebagai WIB; CSV dengan tanda kutip tak tertutup ditolak; commit ulang dengan kunci sama untuk berkas lain ditolak.
- Ekspor: sel nominal berupa angka satuan mayor (USD 12.50 -> 12.5; di atas 2^53 berupa string desimal); total belanja memakai definisi `spending_effects`
  (biaya transfer dan bunga ikut); nama file memakai tanggal WIB.
- Galat dari `exports`/`imports`/otomatisasi tidak lagi meneruskan pesan PostgreSQL/sistem; `finance` GET `asset-detail` yang tidak ditemukan -> 404.
- "Dana siap pakai": definisi tidak berubah. `creditDebtDue` selalu menghitung tagihan berjalan, tagihan berikutnya hanya bila jatuh tempo masuk horizon.
- Anggaran Planning (`spentMinor`) kini dihitung dari view `spending_effects`, sama dengan analitik.

## Harga pasar otomatis multi-aset + cron harian
Frontend tidak perlu berubah. Tidak ada perubahan bentuk `financeSnapshot`/`InvestmentSnapshot`.

- Prefix baru `priceSymbol` (dengan `MONETA_PRICE_PROVIDER=composite`): `reksadana:<ID>` (mis. `RD1669`), `yahoo:<simbol>` (mis. `BBCA.JK`, `AAPL`),
  `gold:gram` | `gold:IDR` | `gold:USD`. Kuotasi tersimpan sebagai `PricePoint` dengan `sourceType: "provider"` dan `sourceId` `reksadana` | `yahoo` | `gold`.
- `GET /api/cron/refresh-prices` (bukan sesi passkey; header `Authorization: Bearer <CRON_SECRET>`; `Cache-Control: no-store`):
  `503` bila `CRON_SECRET` atau penyedia harga belum dikonfigurasi, `401` bila token salah, `200` dengan ringkasan:

```json
{
  "updated": 2,
  "skipped": 1,
  "failed": [
    { "instrumentId": "00000000-0000-4000-8000-000000000000", "name": "Contoh instrumen", "reason": "Penyedia harga menolak permintaan (HTTP 429). Gunakan harga manual." }
  ]
}
```
`skipped` = kuotasi identik sudah tersimpan (mis. akhir pekan atau cron dikirim ulang).

## Perubahan kontrak: `InvestmentSnapshot.prices` dibatasi (audit performa Batch 4)
`investmentSnapshot(existing?, { priceHistory = false })`. Cron harga harian menambah satu `PricePoint` per instrumen per hari, jadi riwayat penuh tumbuh tanpa batas.
- **Default (`priceHistory: false`)**: `prices` hanya berisi harga terkini tiap instrumen (`asOf <= now`, urutan `asOf` desc, `sourceType='manual'` desc, `insertedAt` desc, `id` desc), maksimal satu baris per instrumen. Ini sama dengan `holdings[].price`. Titik harga bertanggal masa depan tidak ikut.
  Dipakai `/assets/investments` (props `InvestmentManager`), `/settings/data`, dan laporan ekspor `investments`.
- **`priceHistory: true`**: riwayat penuh seperti sebelumnya (append-only, termasuk koreksi manual dan titik masa depan). Hanya backup JSON (`moneytor.export.v1`, `investments.prices`) yang memakainya, jadi isi backup tidak berubah.
- `trades` tidak berubah (termasuk `voided`/`superseded`, dipakai toggle riwayat `InvestmentManager`); tumbuhnya hanya dari input manual.

Frontend tidak perlu berubah: tidak ada komponen yang membaca `snapshot.prices`; harga yang ditampilkan berasal dari `holdings[].price`.

```json
{
  "prices": [
    { "id": "00000000-0000-4000-8000-0000000000a1", "instrumentId": "00000000-0000-4000-8000-0000000000b1", "price": "125000",
      "currency": "IDR", "asOf": "2026-11-16T09:00:00.000Z", "sourceType": "provider", "sourceId": "yahoo", "insertedAt": "2026-11-17T00:00:04.000Z" }
  ]
}
```

## Tambahan: Pending Beli investasi & nominal pokok eksak (`grossMinor`, migrasi 026)

- **Transaksi langsung (`POST /api/investments/trade` & `replace`):** `TradeDraft` kini menerima field opsional `grossMinor` (string minor unit `> "0"`). Jika diisi, nilai eksak tersebut dipakai untuk memotong/menambah kas serta cost basis (divalidasi terhadap `settle(quantity, unitPrice, exponent)` dengan toleransi pembulatan `max(2n, computed / 100n)`), sehingga saldo kas tidak meleset Rp1–2 pada pembelian berbasis nominal.
- **`InvestmentTotal` & kekayaan bersih:** field baru `pendingBuyMinor` (string minor unit, default `"0"`) menjumlahkan `gross_minor` dari order `buy` berstatus `pending`. `summarizeBalances` (`net-worth.ts`) dan `netWorthComponents` (`home-briefing.ts`) menjumlahkan `marketMinor + pendingBuyMinor` ke total aset/investasi sehingga `netWorthMinor` tidak turun sementara dana beli masih diproses (hanya `feeMinor` yang langsung mengurangi nilai, kontinu saat *settled*).
- **`InvestmentSnapshot.pendingOrders`:** daftar `InvestmentPendingOrder[]` (diurutkan `orderedAt` desc, `createdAt` desc) dengan bentuk:
  `{ id, kind ("buy"|"sell"), status ("pending"|"settled"|"cancelled"), portfolioId, instrumentId, currency, cashAssetId, grossMinor|null, quantity|null, feeMinor, orderedAt, settledAt|null, cancelledAt|null, settledTransactionId|null, cashMovementId|null, note?, createdAt }`.
- **Operasi `POST /api/investments/[operation]` baru** (wajib `assertRequestOrigin` & sesi pemilik; `Cache-Control: no-store`; idempoten per `idempotencyKey` UUID):

| operation | Body | Respons | Efek Ledger & Data |
|---|---|---|---|
| `pending-order-create` | `{ draft: { kind: "buy", portfolioId, instrumentId, cashAssetId, grossMinor, feeMinor, orderedAt, note? }, idempotencyKey }` | `{ "id": "<orderId>" }` | Memotong kas sebesar `-(grossMinor + feeMinor)` di `ledger_movements` (`component='investment_pending'`, `investment_pending_order_id`) + membuat baris `pending` di `investment_pending_orders`. |
| `pending-order-settle` | `{ orderId, settledAt, quantity?, unitPrice?, updateMarketPrice?, idempotencyKey }` | `{ "id": "<settledTransactionId>" }` | Minimal satu dari `quantity` atau `unitPrice` wajib diisi (sisi kosong dihitung dari `grossMinor` via `unitsFromGross`/`unitPriceFromGross`; jika keduanya diisi, `grossMinor` eksak tetap dipertahankan dengan validasi toleransi). Membuat baris di `investment_transactions` (+ `investment_trade_fees` jika `feeMinor > 0`) **tanpa memotong kas kedua kalinya**, menandai order `settled`, dan bila `updateMarketPrice=true` serta `settledAt >= harga terakhir` (atau belum ada harga) menyimpan titik harga manual baru. |
| `pending-order-cancel` | `{ orderId, idempotencyKey }` | `{ "id": "<orderId>" }` | Menandai order `cancelled` dan menulis movement pembalik (`component='reversal'`) sebesar `+(grossMinor + feeMinor)` di `ledger_movements`. |

Contoh `pending-order-create`:
```json
{
  "draft": {
    "kind": "buy",
    "portfolioId": "<uuid>",
    "instrumentId": "<uuid>",
    "cashAssetId": "<uuid>",
    "grossMinor": "1000000",
    "feeMinor": "2500",
    "orderedAt": "2026-11-28T02:00:00.000Z",
    "note": "Beli RDPU sebelum cut-off"
  },
  "idempotencyKey": "<uuid>"
}
```
Respons: `{ "id": "<orderId>" }`.

Contoh `pending-order-settle`:
```json
{
  "orderId": "<orderId>",
  "settledAt": "2026-11-28T00:00:00.000Z",
  "unitPrice": "1507.5",
  "updateMarketPrice": true,
  "idempotencyKey": "<uuid>"
}
```
Respons: `{ "id": "<settledTransactionId>" }`.

Contoh `pending-order-cancel`:
```json
{
  "orderId": "<orderId>",
  "idempotencyKey": "<uuid>"
}
```
Respons: `{ "id": "<orderId>" }`.

### Ekstensi: Pending Jual / Redemption (tanpa migrasi DB baru)

Menggunakan tabel `investment_pending_orders` (`kind = "sell"`):
- **`Holding` (`InvestmentSnapshot.holdings[]`):** ditambah field `pendingSellQuantity` (string desimal, total unit yang sedang dikunci order jual `pending`) dan `availableQuantity` (`quantity - pendingSellQuantity`). Semua mutasi yang mengurangi unit (jual langsung, koreksi, void beli, koreksi posisi awal, dan order jual pending baru) ditolak bila akan menurunkan posisi di bawah `pendingSellQuantity`.
- **`POST /api/investments/pending-order-create` (`kind: "sell"`):** body `{ draft: { kind: "sell", portfolioId, instrumentId, cashAssetId, quantity, feeMinor, orderedAt, note? }, idempotencyKey }` → `{ "id": "<orderId>" }`. Mengunci `quantity` unit tanpa menyentuh `ledger_movements` (kas belum masuk sebelum pencairan selesai).
- **`POST /api/investments/pending-order-settle` (untuk order `sell`):** body `{ orderId, settledAt, grossMinor?, unitPrice?, feeMinor?, updateMarketPrice?, idempotencyKey }` → `{ "id": "<settledTransactionId>" }`. Minimal satu dari `grossMinor` (nominal cair final) atau `unitPrice` (NAB final) wajib diisi; `feeMinor` opsional menimpa estimasi biaya order. Membuat baris `sell` di `investment_transactions` (+ `investment_trade_fees` bila biaya > 0), menghitung *realized gain/loss*, dan **baru mem-posting kas masuk (`+grossMinor`, `-feeMinor`) ke `ledger_movements`** pada rekening tujuan.
- **`POST /api/investments/pending-order-cancel` (untuk order `sell`):** menandai status `cancelled` dan langsung melepas kunci unit tanpa reversal kas.

Contoh `pending-order-create` (`sell`):
```json
{
  "draft": {
    "kind": "sell",
    "portfolioId": "<uuid>",
    "instrumentId": "<uuid>",
    "cashAssetId": "<uuid>",
    "quantity": "60",
    "feeMinor": "0",
    "orderedAt": "2026-11-28T02:00:00.000Z",
    "note": "Redemption RDPU"
  },
  "idempotencyKey": "<uuid>"
}
```
Contoh `pending-order-settle` (`sell`):
```json
{
  "orderId": "<orderId>",
  "settledAt": "2026-11-28T05:00:00.000Z",
  "grossMinor": "72000",
  "feeMinor": "2000",
  "updateMarketPrice": true,
  "idempotencyKey": "<uuid>"
}
```
Respons: `{ "id": "<settledTransactionId>" }`.

## `/api/sync` & `/api/sync/ingest` (migrasi 027 & 030)

### `GET /api/sync/ingest` (Bearer `SYNC_INGEST_SECRET`)
Mengembalikan daftar domain pengirim aktif dan query pencarian Gmail dinamis untuk Google Apps Script: `{ "ok": true, "domains": string[], "gmailQuery": string }`.

### `POST /api/sync/ingest` (Bearer `SYNC_INGEST_SECRET`)
Tanpa sesi passkey; otorisasi Bearer `SYNC_INGEST_SECRET` (timing-safe). Body JSON satu objek atau `{ items: RawEmailPayload[] }` (maks 25 item, batas 128 KB). Hanya menulis ke `sync_drafts` tanpa menyimpan teks mentah email dan tanpa menyentuh ledger.
Respons: `{ "ok": true, "results": [{ "status": "created" | "merged" | "duplicate" | "ignored", "draftId"?: "<uuid>", "reason"?: "..." }] }`.

### `GET /api/sync` (Sesi pemilik)
Respons: `{ "ready": boolean, "pendingCount": number, "drafts": SyncDraftRecord[], "mappings": SyncSourceMapping[], "bankAdminFees"?: SyncBankAdminFeeItem[], "activeDomains"?: string[], "gmailQuery"?: string }`.

`SyncBankAdminFeeItem` memuat `recordedOn` (tanggal Jakarta pencatatan terakhir bulan berjalan, atau `null`) dan `schedule` (`{ "nextOn": "YYYY-MM-DD" | null }` bila ada jadwal biaya admin aktif, selain itu `null`). `nextOn` hanya diisi dari kejadian jadwal yang sudah dibuat, tidak pernah diperkirakan.

### `POST /api/sync` (Sesi pemilik + Origin)
Aksi: `confirm`, `dismiss`, `paste-email`, `mapping-save` (mendukung `provider: "custom"` & `senderDomain`), `mapping-delete`, `asset-sync-save` (pantauan Gmail langsung per rekening), `wallet-recap`, `record-bank-admin`.
Contoh `wallet-recap`:
```json
{
  "action": "wallet-recap",
  "assetId": "<uuid>",
  "physicalMinor": "125000",
  "mode": "expense",
  "categoryId": "<uuid>",
  "note": "Rekap sisa dompet",
  "idempotencyKey": "<uuid>"
}
```
Respons: `{ "balanced": boolean, "activityId"?: "<uuid>", "differenceMinor": "-85000" }`.

Contoh `record-bank-admin`:
```json
{ "action": "record-bank-admin", "assetId": "<uuid>", "amountMinor": "12500", "occurredOn": "2026-12-20", "idempotencyKey": "<uuid>", "confirmation": "<token, opsional>" }
```
Berhasil: `{ "activityId": "<uuid>" }`. Tidak ada yang dicatat dan jawabannya `409` bila akun itu sudah punya biaya admin aktif pada bulan `occurredOn` (waktu Jakarta, dari jalur mana pun), atau punya jadwal biaya admin aktif:
```json
{
  "error": "Biaya admin bulan itu sudah dicatat.",
  "confirmation": {
    "token": "<sha256>", "month": "2026-12",
    "recorded": { "count": 1, "on": "2026-12-05", "amountMinor": "12500" },
    "schedule": { "nextOn": "2027-01-05" }
  }
}
```
Untuk tetap mencatat, kirim ulang dengan `confirmation` berisi `token`. Token hanya sah untuk akun, bulan, nominal, dan keadaan yang ditampilkan, sehingga gugur setelah dipakai. Kategori biaya admin yang nonaktif -> `400`.

## `/api/audit/logs` (migrasi 028 &amp; backfill 029)

### `GET /api/audit/logs` (Sesi pemilik)
Query: `domain=transaction|asset|catalog|investment|planning|automation|sync|import|export|security` (opsional), `actor=owner|sync_webhook|cron|system` (opsional), `status=success|failure` (opsional), `q=<pencarian maks 120 karakter>` (opsional), `direction=desc|asc` (default `desc`), `after=<JSON {"at": timestamp, "id": uuid}>` (kursor, maks 200 karakter), `limit=1..100` (default `50`), `stats=true|false` (opsional).
Respons: `{ "ready": boolean, "items": AuditLogEntry[], "next": { "at": string, "id": string } | null, "stats"?: { "total": number, "last24Hours": number, "byDomain": Record<string, number> } }`.
Parameter salah -> `400 {"error":"Filter log aktivitas tidak valid"}`; tanpa sesi -> `401 {"error":"Sesi berakhir"}`.
Tabel `activity_audit_logs` bersifat append-only (dilindungi trigger DB); metadata disanitasi otomatis tanpa menyimpan secret, token, atau isi email mentah.

## Arti `periodEnd` anggaran: batas yang tidak termasuk (2026-12-25)
Bentuk data tidak berubah. `periodEnd` (kolom `period_end`) adalah hari pertama yang **tidak** dihitung; belanja dihitung untuk
`periodStart 00.00 WIB <= waktu < periodEnd 00.00 WIB`. Berlaku untuk `listPlanning().budgets[]`, `POST /api/planning` aksi `save-budget`, dan
snapshot JSON. Anggaran 1–31 Desember:

```json
{ "action": "save-budget", "periodStart": "2026-12-01", "periodEnd": "2027-01-01" }
```

- **Yang dilihat pengguna adalah hari terakhir yang dihitung** (31 Des 2026): form "Hari terakhir", daftar, panel detail, dan ekspor CSV/Excel/PDF.
  Konversinya hanya di `src/lib/planning/period.ts`.
- **Jangan menambahkan `+ 1` pada `period_end`.** Commit `2e305db` (2026-11-04) menambahkannya supaya tanggal akhir yang diketik ikut dihitung.
  Tujuan itu kini dipenuhi lewat isian "Hari terakhir"; menambahkannya lagi membuat belanja tanggal 1 terhitung di dua anggaran bulanan.
- Anggaran lama yang `periodEnd`-nya diketik sebagai tanggal 30/31 kini berakhir sehari lebih awal dan perlu diperbaiki lewat "Ubah". Tidak ada migrasi data.

## Ekspor dan snapshot memuat semua transaksi (2026-12-25)
Bentuk data tidak berubah; jumlah barisnya kini lengkap. Sebelumnya ekspor Transaksi dan `activities` pada snapshot berhenti di 500 baris terbaru, dan `importBatches` di 50.

- `listActivities(includeHistory, limit = null)`: tanpa `limit` berarti semua baris. Batas tetap 1..500 bila disebut.
- `countActivities()`: jumlah seluruh transaksi termasuk yang dikoreksi dan dibatalkan, sama dengan jumlah baris ekspor.
- `listImportBatches(limit = 50)`: `null` membaca semuanya. Kegagalan membaca riwayat impor kini menggagalkan snapshot, bukan menjadi daftar kosong.
- `GET /api/exports/download?type=snapshot` mengirim JSON tanpa indentasi.
- Berkas di atas 4,4 MB (batas respons Vercel 4,5 MB) tidak pernah dipotong, melainkan ditolak dengan `413`:

```json
{ "error": "Ekspor PDF berukuran 5,2 MB, melebihi batas unduhan 4,4 MB. Tidak ada berkas yang dibuat supaya datanya tidak terpotong." }
```

## Tambahan: tanda "Tidak rutin" (migrasi 031, 2026-12-27)
Kolom baru `financial_activities.non_routine boolean NOT NULL DEFAULT false`, hanya untuk `expense` dan `income`; data lama tidak diubah. Transaksi
bertanda tetap dihitung di saldo, total, kekayaan bersih, dan anggaran; hanya pola di Analitik yang bisa mengecualikannya. Refund tidak punya tanda sendiri:
nilainya mengikuti pengeluaran asalnya. Membatalkan rilis cukup dengan mengembalikan kode; kolomnya dibiarkan.

- `ActivityDraft.nonRoutine?: boolean` di `post`, `replace`, dan body `split-bill` (hanya bagian pribadi yang ditandai). Pada `replace`: tidak dikirim berarti
  tanda transaksi lama ikut ke versi barunya, `false` melepasnya. Pada `post`, tidak dikirim sama dengan `false`.
- `POST /api/finance/activity-routine`: mengganti tandanya saja. Tidak membuat koreksi, id transaksi dan saldo tetap. Selain pengeluaran atau pemasukan yang
  berlaku dijawab `400`. Tercatat di log aktivitas (`action: "activity_routine"`) hanya bila nilainya berubah.

```json
{ "id": "7d15a316-4b94-42a8-8ef3-dcff420b2285", "nonRoutine": true }
```

  Respons `200` berbentuk sama: `{ "id": "7d15a316-4b94-42a8-8ef3-dcff420b2285", "nonRoutine": true }`.
- Aktivitas (`listActivities`, `GET /api/finance/activities*`, `financeSnapshot().recent[]`, snapshot JSON): `nonRoutine: true` pada yang bertanda.
- Ekspor Transaksi: kolom terakhir `Tidak Rutin`, berisi `Ya` atau kosong.
- `GET /api/analytics`: pola memakai transaksi rutin saja. `nonRoutine=include` menyertakan semuanya; nilai lain dijawab `400`.

| Field laporan analitik | Isi |
|---|---|
| `summary`, `byAccount`, `byOrigin`, `creditAndBills` | selalu total sebenarnya |
| `routineOnly` | `true` bila pola di bawah ini tidak menghitung transaksi bertanda |
| `patternSummary`, `byCategory`, `byCategoryParent`, `byNature`, `byIncomeCategory`, `byWeekday`, `monthly`, `daily`, `charges`, `comparison` | pola |
| `nonRoutineItems[]` | transaksi bertanda pada periode itu, terbaru dulu; `amountMinor` termasuk biaya, refund negatif |
| `comparison.nonRoutineCurrencies[]` | mata uang yang punya transaksi bertanda di periode pembanding |
| `expenseItems[].nonRoutine` | `true` pada yang bertanda |

```json
{
  "routineOnly": true,
  "nonRoutineItems": [
    { "id": "7d15a316-4b94-42a8-8ef3-dcff420b2285", "kind": "expense", "occurredAt": "2026-12-27T13:15:00.000Z", "currency": "IDR", "exponent": 0,
      "amountMinor": "5200000", "note": null, "categoryName": "Elektronik", "categoryRootId": "0b6f1c9e-58f0-4a5b-9a53-1f2f0c7a4d11", "accountName": "BCA Tahapan" }
  ]
}
```

## Tambahan: kunci layar dengan PIN (migrasi 032, 2026-12-31)

Kunci berlaku per sesi browser dan dijaga server: selama terkunci `currentOwnerSession()` bernilai null, jadi semua API privat menjawab 401 dan halaman dialihkan ke `/lock`. Cron harga dan ingest email tidak terpengaruh.
Tabel: `owner_screen_pin` (satu baris, scrypt + garam) dan `owner_session_locks` (`locked_at`, `failed_attempts`; terhapus bersama sesinya).

Semua lewat `POST /api/auth/<operasi>` dengan aturan origin dan jatah sesi yang sama seperti operasi auth lain. PIN selalu string 6 angka; bentuk lain dijawab 400.

| Operasi | Body | Boleh saat terkunci |
| --- | --- | --- |
| `screen-lock` | `{}` | ya |
| `screen-unlock` | `{ "pin": "123456" }` | ya |
| `screen-pin-save` | `{ "pin": "123456", "current": "654321" }` | tidak |
| `screen-pin-delete` | `{ "current": "654321" }` | tidak |

`current` (PIN lama) boleh dikosongkan bila PIN belum ada atau sesi berumur kurang dari 10 menit. Jawabannya 200 dengan salah satu bentuk ini:

```json
{ "ok": true }
{ "ok": false, "reason": "pin", "remaining": 4 }
{ "ok": false, "reason": "passkey" }
{ "ok": false, "reason": "current" }
{ "ok": false, "reason": "no-pin" }
```

`pin`: PIN salah, `remaining` sisa percobaan. `passkey`: sudah 5 kali salah di sesi ini (atau PIN sudah dihapus), hanya `login-options`/`login-finish` yang membukanya, dan sesi lama diganti sesi baru. `current`: PIN lama wajib diisi. `no-pin`: PIN belum dibuat, layar tidak dikunci.
Selain itu, selama terkunci hanya `login-options`, `login-finish`, `cancel`, dan `logout` yang diterima.

## Tambahan: daftar perangkat (migrasi 033, 2026-12-31)

`owner_sessions` mendapat `public_id` (uuid acak) dan `device` (nama browser dan sistem; null bila belum dikenal). IP, lokasi, dan isi User-Agent tidak disimpan.

`POST /api/auth/overview` menambah `sessions`: hanya sesi yang masih berlaku, sesi ini lebih dulu, lalu yang terakhir aktif. `credentials` dan `recoveryRemaining` tidak berubah. `idleMinutes` bisa meleset sekitar 5 menit.

```json
{ "sessions": [
  { "id": "7f0c1a52-3b1e-4c55-9d0e-2a6f0c9b1d11", "device": "Chrome · Windows", "createdAt": "2026-12-31T03:00:00.000Z", "idleMinutes": 0, "locked": false, "current": true },
  { "id": "0b6d3f0a-91c4-4f0e-8a77-5c2e1f4a9e20", "device": null, "createdAt": "2026-12-29T03:00:00.000Z", "idleMinutes": 120, "locked": true, "current": false }
], "credentials": [], "recoveryRemaining": 8 }
```

`POST /api/auth/revoke-session` dengan body `{ "id": "<sessions[].id>" }` mengeluarkan satu perangkat dan menjawab `{}`. Perlu sesi berumur kurang dari 10 menit; sesi sendiri, id yang tidak dikenal, atau sesi yang sudah berakhir dijawab 400.
