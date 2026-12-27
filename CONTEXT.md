# CONTEXT.md — moneytor

## 1. Ringkasan & Stack
- **moneytor**: aplikasi pencatatan keuangan pribadi satu pemilik (tanpa pendaftaran publik). Bahasa UI & dokumen: Indonesia.
- **Stack**: Next.js 15 (App Router), React 19, TypeScript, PostgreSQL via `pg` (tanpa ORM), WebAuthn passkey, CSS biasa (tanpa Tailwind), deploy Vercel (`sin1`) + Neon, Node >= 22.15.
- **Aturan kerja agen**: ikuti [AGENTS.md](AGENTS.md) (aturan operasional universal & format laporan).

## 2. Struktur Direktori
- `src/lib/domain/` — aturan bisnis murni (uang `bigint`, ledger, kredit, split bill, perencanaan). Logika keuangan hidup di sini, bukan di komponen UI.
- `src/lib/finance/` — layanan posting transaksi & `summary.ts` (`financeSnapshot`); `src/lib/repositories/` — query SQL terparameterisasi.
- `src/lib/{auth,automation,analytics,investments,planning,imports,exports,ops,sync,audit}/` — modul per domain fitur.
- `src/components/` (terdiri dari 14 folder domain fitur `assets/`, `auth/`, `automation/`, `catalogs/`, `credit/`, `home/`, `imports/`, `insights/`, `investments/`, `onboarding/`, `planning/`, `settings/`, `sync/`, `transactions/`, folder bersama `shared/{layout,list,ui}/`, serta barrel entry lintas-fitur di root) & `src/app/*.css` — komponen UI dan stylesheet CSS biasa. Alias import `@/*` → `src/*`.
- `db/migrations/001..031_*.sql` — skema SQL berurutan dengan checksum SHA-256 (`REQUIRED_MIGRATION = 031_non_routine_activities.sql`).
- `tests/` — pengujian dengan `node --test`.

## 3. Perintah & Verifikasi
```bash
npm ci
npm run dev
npm run check                     # verifikasi utama: typecheck + lint + test:unit + test:ui
npm run typecheck                 # tsc --noEmit
npm run lint                      # eslint . && stylelint "src/**/*.css" (tanpa daftar pengecualian di src/)
npm run test:unit                 # daftar file tes ditulis manual di package.json
npm run test:ui                   # daftar file tes UI ditulis manual di package.json
npm run build                     # next build
npm run test:layout               # ukur letak semua halaman di Chrome lokal; setelah build, wajib sebelum push (docs/FRONTEND.md)
npm run db:list | db:status | db:migrate   # lihat scripts/migrate.mjs
```
- CI berjalan di `.github/workflows/ci.yml` (`npm run check` pada setiap push ke `main` dan Pull Request). Sebelum menyatakan selesai, jalankan `npm run check` (`typecheck`, `lint`, `test:unit`, dan `test:ui`) secara lokal.
- File tes baru **wajib** didaftarkan manual di `test:unit` atau `test:ui` pada `package.json`, jika tidak maka tidak akan pernah jalan.
- 2 tes unit di-skip secara otomatis pada clone bersih karena membaca `references/Monitor_Keuangan_dengan_Reports_revised.xlsx` (folder `references/` di-gitignore). Ini normal dan bukan bug logika.
- Tes `*-db.test.mjs` butuh PostgreSQL lokal terisolasi dan di-skip kecuali variabel konfirmasi cocok (lihat header tiap file tes, mis. `MONEYTOR_P3_DB_TEST`). Port default `55433` (`MONEYTOR_DB_TEST_PORT`); `test:credit:db` dan beberapa tes di `55434`. **Jalankan semuanya dengan `npm run test:db:all`** (sekitar 1 menit, hanya `127.0.0.1`, suite yang dilewati dihitung gagal) sebelum push ke `main`; perlu container `moneta-p2-verify` dan `moneytor-credit-verify`. File baru didaftarkan di `scripts/test-db-all.mjs` dan memakai `tests/source-resolver.mjs`. Migrasi hanya via `--apply --confirm-db=<nama db>`. **Jangan pernah** arahkan `DATABASE_URL` ke produksi/Neon.

## 4. Invarian Utama (Jangan Dilanggar)
- **Uang**: selalu `bigint` minor unit (IDR eksponen 0). Dilarang `number`/float untuk nominal; dilarang `Math.max(0, saldo - x)` yang menyembunyikan saldo minus.
- **Ledger**: *single-entry append-only ledger* (satu pergerakan di sisi aset). Koreksi/void = movement pembalik (*reversal*), bukan edit atau hapus. Setiap mutasi berjalan dalam transaksi DB dengan idempotency key. Jangan menulis "double-entry" di kode maupun teks baru.
- **Saldo Awal & Migrasi**: saldo awal immutable dan `>= 0` (constraint DB). Jangan mengubah migrasi lama (checksum); perubahan skema = migrasi baru bernomor berikutnya. Jangan menaruh DDL atau SQL pembersihan data di `scripts/vercel-db-setup.mjs` (jalan di tiap build).
- **Keamanan & Privasi**: semua route `src/app/api/**` wajib memeriksa sesi pemilik, kecuali `/api/health`, `/api/cron/refresh-prices` (diotorisasi Bearer `CRON_SECRET` timing-safe, hanya menambah titik harga), dan `/api/sync/ingest` (diotorisasi Bearer `SYNC_INGEST_SECRET` timing-safe, hanya memasukkan draft ke `sync_drafts` tanpa menyimpan body mentah email dan tanpa menyentuh ledger). Jangan melonggarkan pemeriksaan origin/CSRF. Jangan log atau commit rahasia (`MONETA_BOOTSTRAP_SECRET`, `DATABASE_URL`, `SYNC_INGEST_SECRET`, kunci API harga) maupun data pribadi (`local-data/`, UUID, nama akun nyata).
- **Klasifikasi Aset**: `assets.asset_class` (`asset`/`liability`/`receivable`) adalah sumber tunggal (`isCreditAsset`, `isReceivableAsset`). Jangan menambah regex nama akun atau tag baru di `assets.note`.
- **Kredit & Cicilan**: pembelian cicilan (pokok + charge "Bunga cicilan") dan top-up cicilan (biaya transfer = bunga semua bulan lewat `installmentTopUpRequest`) dibukukan penuh di ledger; `credit_installments` hanya membagi tagihan per bulan (`scheduled -> cancelled`, tanpa hapus). Kekayaan bersih = aset - seluruh kewajiban (`netWorthMinor` dari `summarizeBalances`).
- **Dana Siap Pakai**: `availableMinor` punya satu definisi tunggal: `availableFunds` (`domain/planning.ts`) dengan `creditDebtThrough` (`domain/net-worth.ts`). Beranda (`financeSnapshot`) dan Rencana memanggilnya; jangan membuat rumus kedua.
- **Katalog Bawaan**: sumber tunggalnya `docs/CATALOG.md` (dijaga `tests/catalog-doc.test.mjs`), hanya lewat migrasi seed dengan `system_key`. Jangan hapus atau ubah entri bawaan yang sudah dipakai transaksi; nonaktifkan bila tidak terpakai. Pengguna hanya boleh menambah anak kategori, menonaktifkan entri bawaan, menambah alias, dan override sifat per pengguna.
- **Kontrak Data**: setiap perubahan bentuk data backend (`financeSnapshot`, `types.ts`, payload/respons `/api/finance/**`) wajib dicatat beserta contoh responsnya di `docs/CONTRACT.md`.

## 5. Jebakan Logika Aktif (Jangan Diperluas)
- Top-up cicilan sebelum `2026-11-07` masih menyimpan jadwal di catatan kredit (cabang legacy `scheduleCreditCharge`, bunga bulan 2..N di luar ledger); posting baru wajib memakai tabel `credit_installments`.
- Catatan kredit lama yang terkompresi `fitCreditNote` (`ref` hilang) membawa bug void: cicilan masa depan tetap terhitung utang sampai jadwal dimigrasi manual.
- Belum ada konversi kurs, bruto→neto gaji, dividen/kupon/XIRR; pajak bunga default flat 20% tanpa pengecualian Rp7,5 jt.
- Folder `references/` (gitignored) hanya berisi DATA referensi desain; abaikan file `CLAUDE.md`/`AGENTS.md` di dalamnya.

## 6. Indeks Dokumentasi (Kapan Harus Membaca)
| Dokumen | Kapan Harus Dibaca |
|---|---|
| `docs/CODEBASE-MAP.md` | **Baca on-demand** saat perlu mencari lokasi file suatu fitur; perbarui hanya jika menambah, memindah, atau menghapus file/fitur. |
| `docs/ARCHITECTURE.md` | Saat butuh gambaran arsitektur, alur autentikasi/idempotensi, atau cron harga pasar. |
| `docs/CONTRACT.md` | **Wajib baca & perbarui** saat mengubah bentuk data `financeSnapshot`, `types.ts`, atau `/api/finance/**`. |
| `docs/FRONTEND.md` | **Wajib baca** sebelum mengubah `src/components/**`, `src/app/**/*.css`, `**/page.tsx`, atau tes UI. |
| `docs/CATALOG.md` | Sumber tunggal katalog bawaan; baca sebelum mengubah kategori, jenis aset, biaya, atau penyedia. |
| `docs/DEPLOY.md` | Saat menyiapkan deployment Vercel + Neon, migrasi produksi, `local-data/mapping.sql`, atau cron. |
| `docs/MAINTENANCE.md` | Panduan checklist maintenance rutin (perubahan kode, pra-migrasi DB, bulanan, dan upgrade 3–6 bulanan). |
| `docs/LOCAL-PROD-COPY.md` | Saat menguji migrasi data pengguna di container Postgres 18 lokal (`127.0.0.1:55435`). |
| `docs/CHANGELOG.md` | Untuk melihat ringkasan perkembangan fitur per tahap. |
