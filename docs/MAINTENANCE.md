# Panduan Maintenance Rutin — moneytor

Panduan operasional ringkas untuk menjaga keamanan, stabilitas, dan kemudahan upgrade aplikasi. Lihat [DEPLOY.md](DEPLOY.md) untuk rincian Neon/Vercel dan [CONTEXT.md](../CONTEXT.md) untuk invarian proyek.

## 1. Setiap Perubahan Kode
- Kerjakan di branch terpisah (jangan eksperimen langsung di `main`).
- Jalankan verifikasi penuh sebelum push/merge dan pastikan GitHub Actions CI hijau:
  ```bash
  npm run check   # typecheck + eslint + stylelint + test:unit + test:ui
  ```
- Sinkronkan dokumentasi terkait:
  - `docs/CONTRACT.md` jika bentuk data backend (`financeSnapshot`, `types.ts`, payload/respons API) berubah.
  - `docs/CODEBASE-MAP.md` jika menambah, memindah, atau menghapus file/folder fitur.

## 2. Sebelum Migrasi DB Baru
- Jangan pernah mengubah file migrasi lama (`001..N`); perubahan skema wajib berupa file migrasi baru bernomor berikutnya dan memperbarui `REQUIRED_MIGRATION` (`src/lib/db/required-migration.ts`).
- Buat branch staging Neon dari produksi dan arahkan `DATABASE_URL` Preview Vercel ke staging (bukan produksi) untuk menguji migrasi terlebih dahulu (`npm run db:status`).
- Tepat sebelum merge ke `main`, buat **branch cadangan Neon** dari produksi (lihat [DEPLOY.md](DEPLOY.md)).
- Setelah merge & build produksi selesai, verifikasi `GET /api/health` melaporkan `migrations: "ok"`, lalu hapus branch staging uji bila sudah tidak dipakai.

## 3. Rutin Bulanan
- **Keamanan dependensi:** jalankan `npm audit` dan tindak lanjuti kerentanan berstatus `high` atau `critical`.
- **Pantau cron harga pasar:** cek log fungsi `/api/cron/refresh-prices` di Vercel (`updated`, `skipped`, `failed`) untuk memastikan kuotasi `reksadana`, `yahoo`, `gold`, atau penyedia lain tidak terblokir.
- **Cadangan utama adalah branch Neon, bukan JSON.** Buat branch cadangan dari produksi secara berkala dan sebelum setiap migrasi (lihat [DEPLOY.md](DEPLOY.md)). Hanya cadangan ini yang memuat seluruh database.
- **Snapshot JSON (`moneytor.export.v1`) hanya salinan tambahan.** Unduhan dari `/settings/data` berisi semua transaksi, akun, investasi, dan rencana, tetapi belum memuat aturan otomatisasi, sumber email, dan jadwal cicilan lengkap (daftar tabel: T10 di [UI-REDESIGN-AUDIT.md](UI-REDESIGN-AUDIT.md)). Aplikasi juga belum punya cara memulihkan data dari berkas ini. Berkas yang diunduh sebelum 25 Desember 2026 berhenti di 500 transaksi terbaru; unduh ulang.
- **Cek kesiapan & drill backup:** jalankan pemeriksaan ops lokal bila perlu:
  ```bash
  npm run ops:check   # verifikasi env & kesiapan produksi
  npm run ops:drill   # uji integritas prosedur backup/restore
  ```

## 4. Per 3–6 Bulan & Upgrade Major
- Periksa paket tertinggal dengan `npm outdated`.
- Lakukan upgrade `minor` / `patch` secara berkala di branch terpisah, lalu validasi dengan `npm run check` dan `npm run build` sebelum merge.
- Untuk upgrade *major* (mis. Next.js, React, `pg`, TypeScript, Node), pisahkan ke branch khusus, baca catatan *breaking changes*, dan uji alur inti (unlock passkey, mutasi, investasi, analitik, ekspor) di Preview Vercel.
- Jadwalkan audit kualitas ringan (*read-only*) setiap selesai menambah beberapa fitur besar untuk menjaga batas layer, ukuran file, dan konsistensi token CSS.
