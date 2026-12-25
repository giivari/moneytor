# UI dan gaya

Berlaku untuk pekerjaan frontend (`src/components/**`, `src/app/**/*.css`, `**/page.tsx`, tes UI). Konteks & invarian proyek lainnya ada di `CONTEXT.md`.

## 1. Prinsip Desain & Token
- Keadaan sekarang: satu `tokens.css` (satu `:root`) dan SEMUA CSS di `src/` lolos stylelint (`.stylelintrc.json`, `ignoreFiles` hanya folder non-sumber; dijaga `tests/style-tokens.test.mjs`, termasuk larangan literal hex di `src/components/**/*.tsx`).
- Skala tetap untuk font/radius/tinggi kontrol/ikon, 7 modul navigasi satu bahasa Indonesia (Beranda, Mutasi, Aset, Kredit & Talangan, Investasi, Rencana, Analitik), inspector samping/bottom sheet, dan mobile responsif.
- Primitif bersama: `src/app/ui.css` + `src/components/ui.tsx` (`Card`, `Kpi`, `Chip`, `Amount`, `PageHeading`), `components/modal-dialog.tsx` (`ModalDialog`), `components/inspector.tsx`, `page-tabs.tsx`. Halaman baru memakainya dulu; CSS halaman hanya untuk tata letak khusus.
- Jangan menambah hex, radius, ukuran font, ukuran ikon, `!important`, atau `:root` baru di luar token. Teks konten minimal 12px; kontras teks >= AA. Transparansi (scrim, bayangan, sorotan) memakai token (`--scrim`, `--shadow-1..3`) atau `transparent`, jangan hex beralpha yang dipetakan otomatis ke warna pekat.
- **Warna:** dasar netral (ink `#1d2225`, bg `#fafafa`, line `#e1e4e6`, tombol primer `#23282b`; gelap `#e6e8ea`). `.app-shell` membawa `data-area`, yang mengisi `--accent`/`--accent-soft` dengan aksen modul: hanya untuk navigasi aktif, tab aktif, dan pilihan. Nominal memakai warna makna (`--positive`, `--negative`, `--warning`, `--info`); grafik memakai `--chart-series-*` dan `--data-*`. Tautan memakai `--link` dengan garis bawah tipis.
- **Tombol** (`src/app/controls.css`, dimuat terakhir): utama `button-primary`, sekunder `finance-secondary`, berbahaya `finance-danger` (merah penuh hanya di dalam `finance-confirm`/`security-confirm`/konfirmasi `detail-dialog`). Nonaktif = abu datar dengan kursor biasa, jangan `opacity`. Tombol yang menyimpan memakai `<BusyLabel busy busyText>`, supaya lebarnya tetap dan tampil berbeda dari nonaktif.
- **Dropdown:** satu gaya `select` di `responsive.css` dengan `--select-arrow`. CSS halaman memakai `background-color`, jangan `background`, karena menghapus panahnya.
- **Fokus:** selalu `outline: 2px solid var(--focus-ring)`; tombol diberi jarak 2px dari tepinya.
- **Gerak:** `--duration-fast|normal|slow` (120/200/320 ms) dengan `--ease-enter`/`--ease-exit`. Pada reduced motion ketiganya menjadi 0; fade memakai `--duration-fade`.
- Font `"Segoe UI Variable", "Segoe UI", system-ui` (tanpa webfont), ikon Phosphor, `FinancialAmount`, privacy mask, dan dukungan `prefers-reduced-motion`. Nominal harus bisa diseleksi/disalin; jangan `user-select: none` (stylelint melarangnya; `user-select: all` untuk kode pemulihan boleh).
- Angka di layar berasal dari `financeSnapshot` atau domain, bukan literal. Teks UI Indonesia, satu bahasa per layar.

## 2. Kontrak Layar & Interaksi Utama
- **Editor transaksi** (`src/components/transactions/editor/transaction-editor.tsx`, facade `src/components/transaction-editor.tsx`): tiga langkah — *Jenis*, *Akun & nominal*, *Opsi lanjutan*; **semua state form tetap di induk** agar berpindah langkah tidak pernah kehilangan input. Prop `preset` (`TransactionPreset`) dipakai `QuickAdd` dan tombol "Bayar tagihan" (`PayBillButton`); koreksi atau preset jenis mulai di langkah 2. Mendukung 7 jenis aktivitas (`income`, `expense`, `transfer`, `borrow`, `repay`, `refund`, `adjustment`) serta Split Bill atomik 1–N teman (`POST /api/finance/split-bill`).
- **Daftar transaksi** (`/transactions`): `refund` dan `adjustment` tidak ditampilkan sebagai pemasukan/pengeluaran; kategori refund mengikuti pengeluaran asal; pengeluaran yang di-refund menampilkan `refundedMinor`/`netMinor`.
- **Akun & kredit** (`/assets`, `/credit`): `assetClass` (`asset`/`liability`/`receivable`) eksplisit di formulir dan diubah lewat `POST /api/finance/asset-class-change`; jadwal `creditInstallments` per bulan dan tombol "Bayar tagihan" tersedia untuk akun kredit aktif; detail akun (`GET /api/finance/asset-detail`) menampilkan `activitySummary` apa adanya (`expenseMinor`, `refundMinor`, `transferOutMinor`).
- **Laporan & Analitik** (`/insights`, Beranda): mendukung pengelompokan `byCategoryParent` dan `byNature` (`key` `none` = tanpa sifat), serta memisahkan `debtBorrowedMinor`, `debtRepaidMinor`, `adjustmentInMinor/OutMinor`, dan `refundCount` dari pemasukan/pengeluaran. Nilai pengeluaran bersih negatif (refund > belanja) **dibatasi tampil di `0` khusus pada tampilan/grafik**, sementara kalkulasi arus kas & rasio memakai nilai bersih tidak ter-clamp (`src/lib/analytics/cashflow-metrics.ts`). `netWorthMinor` dan `availableMinor` berasal dari `financeSnapshot` (jangan hitung ulang di UI).
- **Katalog** (`/settings/catalogs/[catalog]`): kategori dua tingkat (`parentId`) dengan `effectiveNature` dan `natureOverride` (ubah sifat lewat `POST /api/finance/category-nature`); entri bawaan terkunci (*Bawaan (Terkunci)*) hanya dapat dinonaktifkan/diaktifkan kembali.

## Navigasi dan nama (Tahap 2a)
- **Satu nama per tempat:** Beranda, Transaksi, Draft, Aset, Kredit, Investasi, Rencana, Analitik, Setelan. Judul halaman sama dengan nama di rail. Tab Transaksi: Semua, Otomatisasi, Impor. Jangan memakai lagi "Buku Mutasi", "Perencanaan", atau "Settings"; dijaga `tests/sync-ui.test.mjs`.
- **Halaman Draft** (`/transactions/sync`): judulnya mengikuti tab, yaitu Draft email, Cocokkan saldo, atau Sumber email. `PageTabs` menerima `heading` berupa fungsi untuk ini.
- **Rail** selebar `--rail-width` (76 px) mulai 768 px. Label 12 px tanpa elipsis; jika nama baru lebih panjang dari "Transaksi", lebarkan rail, jangan mengecilkan huruf.
- **Jumlah draft** dibaca di `layout.tsx` hanya bila ada sesi pemilik, lalu dialirkan lewat `DraftCount`. Di atas 99 tertulis "99+", sedangkan pembaca layar mendapat jumlah aslinya. Angkanya segar setelah `refresh()` atau halaman dimuat ulang.
- **Bar atas:** pencarian di tengah jendela mulai 1024 px. Di ponsel tombolnya terlihat 30 px dengan area sentuh 44 px.
- **Pencarian (T8):** kotak di bar atas dan daftar Transaksi memakai `POST /api/finance/search`. Kata pencarian hanya boleh ada di isi permintaan dan di `/transactions#cari=...`; jangan memindahkannya ke `?`, karena URL masuk log server. Baca dan ubah lewat `shared/list/use-search-location.ts`.
- **Rincian lewat alamat:** `/transactions?detail=<id>` membuka panel, dan menutup panel menghapus `?detail=`.
- **"di halaman ini":** filter akun, urutan nominal, dan ekspor di Transaksi hanya berlaku pada baris yang dimuat sampai T3 dan T4 selesai. Jangan hapus keterangannya sebelum itu.
- **Akun tidak dipilihkan:** formulir yang mencatat uang mulai dengan akun kosong bila akunnya belum pasti (draft T1, rekap dompet T13).
- **Tur** hanya terbuka lewat tombol "?".
