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
- **Satu nama per tempat:** Beranda, Transaksi, Draft, Aset, Kredit, Investasi, Rencana, Analitik, Setelan. Judul halaman sama dengan nama di rail, atau dengan nama tampilannya bila tampilan itu punya halaman sendiri. Jangan memakai lagi "Buku Mutasi", "Perencanaan", atau "Settings"; dijaga `tests/sync-ui.test.mjs`.
- **Data sinkronisasi** dipakai tiga halaman lewat `app/transactions/sync/sync-page.tsx`: Draft email (`/transactions/sync`), Cocokkan saldo (`/transactions/balance`), dan Sumber email (`/settings/sync`).
- **Rail** selebar `--rail-width` (76 px) mulai 768 px. Label 12 px tanpa elipsis; jika nama baru lebih panjang dari "Transaksi", lebarkan rail, jangan mengecilkan huruf.
- **Jumlah draft** dibaca di `layout.tsx` hanya bila ada sesi pemilik, lalu dialirkan lewat `DraftCount`. Di atas 99 tertulis "99+", sedangkan pembaca layar mendapat jumlah aslinya. Angkanya segar setelah `refresh()` atau halaman dimuat ulang.
- **Bar atas:** pencarian di tengah jendela mulai 1024 px. Di ponsel tombolnya terlihat 30 px dengan area sentuh 44 px.
- **Pencarian (T8):** kotak di bar atas dan daftar Transaksi memakai `POST /api/finance/search`. Kata pencarian hanya boleh ada di isi permintaan dan di `/transactions#cari=...`; jangan memindahkannya ke `?`, karena URL masuk log server. Baca dan ubah lewat `shared/list/use-search-location.ts`.
- **Rincian lewat alamat:** `/transactions?detail=<id>` membuka panel, dan menutup panel menghapus `?detail=`.
- **"di halaman ini":** filter akun, urutan nominal, dan ekspor di Transaksi hanya berlaku pada baris yang dimuat sampai T3 dan T4 selesai. Jangan hapus keterangannya sebelum itu.
- **Akun tidak dipilihkan:** formulir yang mencatat uang mulai dengan akun kosong bila akunnya belum pasti (draft T1, rekap dompet T13).
- **Tur** hanya terbuka lewat tombol "?".

## Panel folder dan tampilan (Tahap 2b-1)
Daftar tampilan ada di `folders` pada `shared/layout/navigation.ts`; komponennya `folder-panel.tsx`, `page-views.tsx`, dan `folder-panel.css`.
- **Tepat satu cara berpindah yang terlihat.** Mulai 1280 px: panel 200 px. Di bawah 1280 px, atau bila panel dilipat: baris geser di bawah judul. Beranda dan Analitik tidak punya keduanya.
- **Dilipat pemilik** (tombol « dan ») disimpan di browser dan diterapkan dari `<head>`. **Dilipat otomatis** saat panel detail terbuka di 1280–1439 px tidak menyentuh pilihan itu, dan panel kembali saat detail ditutup.
- **Tampilan baru:** tambahkan ke `folders` (alamat, label, judul tab yang unik). Halaman sendiri perlu `metadata.title` dan `PageHeader`, yang sudah memuat pilihan tampilannya. Tampilan `?view=` memakai `PageViews` dan `folderMetadata`; urutan `panels` harus sama dengan `folders`. Dijaga `tests/folder-navigation.test.mjs`.
- **`?view=`** hanya mengganti alamat dengan `history.pushState`: tanpa permintaan ke server, dan isian tetap ada. Nilai yang tidak dikenal membuka tampilan pertama. Pindah ke halaman lain (misalnya Draft email ke Impor) membuang isian yang belum disimpan.
- **Penanda di rail:** Draft hanya untuk `/transactions/sync`; Cocokkan saldo menandai Transaksi, Sumber email menandai Setelan.

## Kepala halaman dan baris perintah (Tahap 2b-2)
Semua halaman memakai `PageHeader` (`shared/layout/page-header.tsx`): baris perintah, judul dan ringkasan, lalu pilihan tampilan. Gayanya di `page-header.css`.
- **Baris perintah** (`command-bar.tsx`): Catat di kiri, aksi halaman di sebelahnya, "⋯" di kanan (`DropdownMenu`; ekspor memakai `<ExportMenuButton more>`). Mulai 768 px baris ini menempel di atas saat halaman digulir. Setelan tidak menampilkan Catat. Di ponsel Catat ada di dock dan aksi halaman berada di samping judul.
- **Satu tombol gelap per layar.** Itu Catat, jadi aksi di badan halaman memakai `finance-secondary`. Halaman yang punya tombol utama sendiri (penyusun otomatisasi, Impor setelah file dipilih, Beranda tanpa aset) memakai `quiet`, sehingga Catat menjadi sekunder. Dialog dan panel detail adalah lapisan sendiri dan boleh punya tombol utamanya. Dijaga `tests/command-bar.test.mjs`.
- **Pintasan `N`** (`quick-add-shortcut.ts`) berlaku di semua halaman, kecuali saat mengetik atau saat dialog, menu, atau panel detail terbuka. Lapisan baru harus memakai `<dialog>`, `role="dialog"`, `role="menu"`, atau `role="listbox"` supaya dikenali.
- **Total di Transaksi** ada di kepala daftar dan selalu berasal dari server (`activityTotals`). Saat mencari atau menyaring, hanya jumlah baris yang tampil; jangan menjumlahkan baris yang dimuat.
- **Lebar isi** ada di token: daftar 1280 px, Beranda dan Analitik 1440 px, Setelan dan form 880 px. Log aktivitas memakai lebar daftar karena berisi tabel. Isi selalu rata kiri di samping panel.
- **Isian yang bisa hilang:** `useLeaveGuard(aktif, pertanyaan)` bertanya sebelum tautan, Kembali, menutup tab, dan muat ulang. Navigasi lewat kode (`router.push`) harus memanggil `confirmLeave()` dulu. Dipakai Impor sejak file dipilih. Melompat beberapa halaman sekaligus lewat riwayat browser tidak bisa ditahan.

## Mode privasi (T11)
Kode: `shared/layout/privacy-mask.ts` (aturan), `privacy-toggle.tsx` (tombol), `page-ready.tsx` (tanda siap), `onboarding.css` (penutup).
- **Urutan saat halaman dibuka:** skrip di `<head>` menutup area isi, React mengambil alih halaman, nominal disamarkan, lalu penutup dibuka dalam langkah yang sama. Menu dan bar atas tidak ditutup, jadi jangan menaruh nominal di sana.
- **Setiap `page.tsx` baru wajib memuat `<PageReady />` sebagai elemen pertama** (dijaga `tests/privacy-mask.test.mjs`). Tanpa itu penutup baru terbuka setelah sekitar 3 detik, seperti pada halaman 404 bawaan.
- **Jangan menambah `<Suspense>` berisi nominal di dalam halaman** tanpa menyesuaikan tanda siap: bagian yang menyusul akan disamarkan sebelum React selesai mencocokkannya.
- **Penutup lebih dari 300 ms** menampilkan kerangka abu-abu. Isi tetap menempati ruangnya (`visibility: hidden`), jadi penutup sendiri tidak mengubah tinggi halaman.
- **Yang disamarkan:** teks, `title`, `aria-label`, `aria-valuetext`, `aria-description`, `placeholder`, `alt`, `<title>` di SVG, pilihan dropdown, notifikasi, panel rincian, dan hasil pencarian. Sumbu grafik memakai `.insight-axis--value`/`--mask`. Nominal dikenali dari mata uangnya ("Rp" atau kode seperti "USD"), jadi selalu tulis nominal bersama mata uangnya dalam satu teks.
- **Pengecualian, isian formulir:** nilai di dalam `input` dan `textarea` tidak disamarkan, termasuk biaya admin di Cocokkan saldo dan form koreksi. Isian yang disamarkan tidak bisa diperiksa sebelum disimpan. Jumlah unit investasi dan persentase juga tetap terlihat.
- **Jika skrip lain gagal dimuat,** halaman tetap tertutup. **Jika JavaScript dimatikan,** pilihan di localStorage tidak bisa dibaca, jadi penutup tidak berjalan. Saat ini isi halaman memang tidak tampil tanpa JavaScript karena dikirim bertahap (hanya kerangka muat yang terlihat), tetapi itu perilaku Next.js, bukan jaminan mode privasi.
- **Batas:** mode ini melindungi layar. Nominal asli tetap ada di data yang dikirim server ke browser.
