# PROMPT: Rombak total UI/UX moneytor

MODE: PLAN-FIRST (di setiap tahap)

## 1. Peran dan tujuan
Kamu adalah senior product designer sekaligus frontend engineer. Rombak seluruh UI/UX moneytor, termasuk navigasinya, dengan bahasa desain **Outlook baru (new Outlook)**: rapi, padat tapi lega, berpanel, dan cepat dipakai.

Masalah sekarang menurut pemilik: terlalu padat, terlalu banyak teks, membingungkan, kaku, dan terlihat generik. Semuanya harus terasa membaik.

Ukuran keberhasilan, berurutan:
1. Mencatat transaksi lebih cepat dan lebih sedikit langkah.
2. Sinkronisasi aset (konfirmasi draft email dan mencocokkan saldo) lebih mudah dipahami.
3. Nyaman di semua ukuran dan rasio layar. Laptop adalah perangkat utama.

## 2. Konteks proyek
- **Produk:** moneytor, aplikasi keuangan pribadi untuk satu pemilik. UI berbahasa Indonesia.
- **Stack:** Next.js 15 App Router, React 19, TypeScript, CSS biasa + `src/app/tokens.css`, ikon Phosphor. Tanpa Tailwind.
- **Baca sebelum mulai:** `AGENTS.md`, `CONTEXT.md`, `docs/FRONTEND.md`, `.stylelintrc.json`, `tests/style-tokens.test.mjs`, lalu file di tahap yang sedang dikerjakan.
- **File kunci:**
  - Kerangka: `src/components/shared/layout/` (`app-shell.tsx`, `navigation.ts`, `quick-add.tsx`, `global-search.tsx`, `folder-panel.tsx`), `src/app/shell-nav.css`, `src/app/responsive.css`
  - Primitif: `src/components/shared/ui/` (`ui.tsx`, `modal-dialog.tsx`, `inspector.tsx`), `src/components/shared/list/`, `src/app/ui.css`
  - Input transaksi: `src/components/transactions/editor/`
  - Sinkronisasi: `src/components/sync/` dan panel rekonsiliasi di `src/components/assets/assets-manager.tsx`

**Izin cakupan:** pemilik menyetujui perombakan visual, tata letak, dan navigasi. Ini menggantikan larangan refactor kosmetik di `AGENTS.md` khusus untuk lapisan UI. Aturan lain di `AGENTS.md` tetap berlaku.

## 3. Yang tidak boleh berubah
- Logika keuangan, skema database, migrasi, kontrak API, dan autentikasi. Jangan mengubah `src/lib/domain/`, `db/`, atau `src/app/api/`. Jika UI baru tampak membutuhkannya, berhenti dan tanyakan.
- Nominal memakai `bigint`. Angka berasal dari `financeSnapshot` atau domain, bukan dihitung ulang di komponen. Saldo minus tidak boleh disembunyikan.
- Transaksi tidak pernah dihapus, hanya dikoreksi atau dibatalkan (void) dengan catatan pembalik. Copy harus mencerminkan itu: "Batalkan transaksi", bukan "Hapus".
- Tidak ada fitur yang hilang. Boleh dipindah atau disembunyikan di tingkat kedua, dan harus dicatat di peta fitur (Tahap 0).
- URL yang ada tetap berfungsi. Jika rute berubah, buat redirect.
- State form editor transaksi tetap di komponen induk, supaya input tidak hilang saat berpindah bagian.
- Privacy mask, tema gelap, tur onboarding (`data-tour`), dan nominal yang bisa disalin tetap berfungsi.
- Library baru hanya dengan persetujuan. CSS dan yang sudah terpasang seharusnya cukup.
- Jangan menyentuh database produksi atau `local-data/`. Jangan commit atau push tanpa diminta.

## 4. Bahasa desain: Outlook baru
Ambil **pola tata letak dan interaksinya**. Jangan menyalin logo, ikon, ilustrasi, atau nama Microsoft. Identitas tetap moneytor.

| Pola Outlook | Penerapan di moneytor |
|---|---|
| Bar atas dengan pencarian di tengah | `GlobalSearch` di tengah; privasi, tema, dan bantuan di kanan |
| Rail aplikasi tipis di kiri | Modul utama: ikon + label pendek, penanda aktif berwarna aksen modul |
| Panel folder yang bisa dilipat | Navigasi kedua per modul: tampilan, akun, filter tersimpan. Contoh Transaksi: Semua, Draft email (jumlah), Otomatisasi, Impor |
| Command bar satu baris | Aksi halaman. Tombol utama "Catat" di kiri, aksi lain sebagai ikon + teks, sisanya masuk "⋯" saat sempit |
| Daftar pesan | Daftar transaksi, draft, atau aset; dikelompokkan per tanggal (Hari ini, Kemarin, Minggu ini) |
| Reading pane | Detail item di panel kanan, memakai `inspector.tsx`. Daftar tetap terlihat dan pilihan tetap tersorot |
| Aksi cepat saat hover | 2–3 ikon di baris saat hover atau fokus; di layar sentuh lewat detail atau "⋯" |
| Pilih banyak | Checkbox muncul saat hover; command bar berubah menjadi aksi massal, hanya jika aksinya sudah didukung |

- Permukaan: latar abu-abu sangat muda, panel putih dengan radius `--radius-lg`, jarak tipis antar panel. Hindari card di dalam card.
- Kepadatan: tinggi baris daftar sekitar 44–56 px, hierarki lewat bobot dan warna teks, bukan garis di mana-mana.
- Modul tanpa daftar (Beranda, Analitik) tidak perlu dipaksa menjadi tiga panel.

### Navigasi yang diusulkan
Pakai ini sebagai titik awal di Tahap 0, dan ajukan perbaikan jika ada alasannya. **Yang berlaku sekarang ada di `UI-REDESIGN-AUDIT.md` bagian 5:** Sinkron menjadi modul sendiri dan menggantikan Aset di dock.
- **Rail:** Beranda, Transaksi, Aset, Kredit, Investasi, Rencana, Analitik; Setelan di bawah.
- **Sinkronisasi** masuk ke panel folder Transaksi, dengan jumlah draft terlihat di rail Transaksi. Karena sering dipakai, tetap satu klik dari rail dan dari Beranda.
- **Ponsel:** dock bawah dengan Beranda, Transaksi, Catat (tengah), Aset, Lainnya.
- Satu nama per tempat. Sekarang ada "Transaksi", "Mutasi", dan "Buku Mutasi" untuk hal yang sama; pilih satu dan pakai di seluruh UI dan dokumen.

## 5. Warna
**Dasar netral, aksen berwarna-warni yang senada.** `tokens.css` sekarang memakai biru `#0f6cbd` sebagai warna utama, sedangkan `docs/FRONTEND.md` menyebut netral. **Keputusan pemilik: netral.** Perbarui keduanya supaya sama.

- Terang: `--bg: #fafafa`, `--shell-bg: #f3f4f5`, `--surface: #ffffff`, tombol utama `#23282b` dengan teks putih.
- Gelap: permukaan tetap `#141414` / `#1f1f1f` / `#242424`, tombol utama `#e6e8ea` dengan teks `#17191b`.
- Ganti juga biru yang tertanam di `themeColor` pada `layout.tsx`, dan periksa `manifest.ts`.

Semua aksen punya tingkat terang dan kejenuhan yang sama, hanya rona yang berbeda, sehingga tetap menyatu. Kontrasnya sudah dihitung di atas 5:1 pada latar di atas dan pada warna lembutnya sendiri.

| Modul | Terang | Lembut (terang) | Gelap | Lembut (gelap) |
|---|---|---|---|---|
| Beranda | `#1e63a1` | `#e5f2ff` | `#7fb6ee` | `#1e2d3c` |
| Transaksi | `#4e58a3` | `#eceffe` | `#9eacf1` | `#262a3d` |
| Sinkronisasi | `#026c7f` | `#e0f4f9` | `#5bc1d9` | `#153036` |
| Aset | `#704c96` | `#f3edfc` | `#c0a1e4` | `#2f2739` |
| Kredit | `#8e4170` | `#fcebf3` | `#df97c0` | `#38242f` |
| Investasi | `#017067` | `#e1f5f2` | `#5cc6b9` | `#15312e` |
| Rencana | `#516b07` | `#edf3e3` | `#a2bc75` | `#272e1b` |
| Analitik | `#865400` | `#faeee1` | `#daa668` | `#372818` |

- Aksen dipakai untuk: ikon dan penanda navigasi aktif, tab aktif, dan latar baris terpilih. **Bukan untuk grafik:** terangnya sama, sehingga sulit dibedakan pada buta warna. `--chart-series` dipertahankan; palet grafik dirancang di Tahap 10 dengan label langsung dan uji buta warna. Bukan untuk latar besar, dan bukan untuk semua tombol.
- Satu halaman memakai satu aksen modul. Beranda boleh menampilkan aksen modul lain sebagai penanda.
- **Warna makna terpisah dari aksen.** Hijau untuk positif, merah untuk negatif atau gagal, oranye untuk peringatan. Selalu disertai tanda +/−, ikon, atau teks.
- Font: pertahankan `"Segoe UI Variable", "Segoe UI", system-ui`, karena selaras dengan Outlook dan dikunci oleh tes. Inter dimuat di `layout.tsx` tetapi `--font-inter` tidak dipakai di mana pun; hapus pemuatannya dan perbaiki dokumennya.
- Hex hanya boleh di `tokens.css`.

## 6. Dua alur prioritas

### 6A. Input transaksi
Sekarang tiga langkah: Jenis → Akun & nominal → Opsi lanjutan. Targetnya, **pengeluaran biasa selesai dalam satu layar**.
- Buka lewat "Catat" dari mana saja. Usulkan juga pintasan `N`, yang tidak aktif saat pengguna sedang mengetik.
- Desktop: panel samping atau dialog lebar. Ponsel: layar penuh dengan tombol simpan menempel di bawah dan tidak tertutup keyboard.
- Nominal menjadi elemen terbesar dan langsung fokus. `inputmode` numerik di ponsel, pemisah ribuan otomatis.
- Pengeluaran, Pemasukan, dan Transfer langsung terlihat. Empat jenis lainnya (pinjam, pelunasan, refund, koreksi) ada di "Lainnya".
- Default yang masuk akal: tanggal hari ini, serta akun dan kategori terakhir dipakai jika datanya sudah tersedia di klien.
- Biaya tambahan, cicilan, split bill, dan catatan dibuka saat dibutuhkan. Tampilkan ringkasannya jika terisi.
- Ringkasan hasil tepat di atas tombol simpan: nominal total, akun asal/tujuan, dan saldo sesudahnya jika sudah tersedia dari logika yang ada.
- Tersedia "Simpan" dan "Simpan & catat lagi".
- Error muncul di bawah kolomnya. Input tidak pernah hilang saat gagal menyimpan. Minta konfirmasi sebelum menutup form yang sudah terisi.

### 6B. Sinkronisasi aset
Ada dua pekerjaan berbeda. Buat perbedaannya jelas: **mengonfirmasi draft** (dari email) dan **mencocokkan saldo** (rekap dompet, biaya admin, rekonsiliasi).
- **Draft** memakai pola kotak masuk Outlook: daftar di kiri, detail di kanan. Setelah satu dikonfirmasi atau dilewati, langsung pindah ke draft berikutnya. Bisa dengan keyboard: panah untuk berpindah, Enter untuk membuka.
- Di detail, tonjolkan yang perlu dicek: nominal, akun, kategori, tanggal. Tandai hanya yang meragukan atau kurang, bukan semuanya.
- **Cocokkan saldo** menampilkan tiga angka berdampingan: saldo tercatat, saldo sebenarnya (input), dan selisih. Jelaskan akibatnya dalam satu kalimat sebelum disimpan, misalnya "Akan dicatat pengeluaran Rp25.000".
- Pengaturan sumber dan skrip Gmail jarang dipakai; pindahkan ke tingkat kedua.
- Empty state memberi kepastian: "Semua draft sudah diproses" dan waktu sinkron terakhir jika datanya ada.

## 7. Aturan dasar UI (berlaku di semua halaman)
1. **Tanpa garis warna di sisi kiri** card atau baris. Penanda aktif di rail navigasi boleh.
2. **Hapus teks berlebih.** Buang deskripsi yang mengulang judul, eyebrow huruf kapital, dan penjelasan panjang. Sisakan bantuan jika pengguna bisa salah tanpa itu.
3. **Maksimal satu modal.** Langkah tambahan selesai di dalamnya. Contoh: membuat kategori baru langsung dari kolom pilihannya.
4. **Copy lugas.** Nama benda dan aksi yang sebenarnya: "Transaksi", "Simpan", "Bayar tagihan".
5. **Kritik, lalu hapus lagi.** Dua putaran penghapusan setelah tiap halaman jadi.
6. **Badge hanya untuk pengecualian,** misalnya "Terlambat" atau "Perlu dicek". Status normal cukup teks biasa. Audit semua badge dan chip yang ada.
7. **Tanpa layout shift.** Ruang untuk grafik, angka, dan panel dipesan sejak awal.
8. **Seluruh baris bisa diklik** untuk membuka detail. Jangan menaruh tombol di dalam link.
9. **Satu skeleton** yang bentuknya sama dengan hasil akhir, lalu langsung konten. "Belum ada data" hanya tampil setelah dipastikan kosong.
10. **Total berada di dekat tombol aksinya.**

## 8. Gerakan
Terasa hidup, tetap ringan. Tambahkan token gerak di `tokens.css`: cepat 120 ms, normal 200 ms, lambat 320 ms, plus easing masuk dan keluar.

**Pakai:**
- Penanda navigasi dan tab meluncur ke posisi baru.
- Panel detail bergeser masuk dari kanan; di ponsel naik dari bawah. Isinya berganti dengan fade singkat saat memilih baris lain.
- Menu tumbuh dari tombol pemicunya (`transform-origin`).
- Dialog: latar meredup dan sedikit mengecil.
- Angka KPI bergulir naik atau turun saat nilainya berubah, bukan setiap halaman dibuka. Nonaktif saat privacy mask menyala.
- Baris yang selesai (draft dikonfirmasi) memudar, lalu celahnya menutup halus.
- Centang digambar setelah server mengonfirmasi penyimpanan.
- Jumlah draft berdenyut sekali saat bertambah atau berkurang.
- Tema gelap menyebar dari tombolnya.
- Ikon salin berubah menjadi centang dengan blur ringan.
- Konten Beranda masuk bertahap, total di bawah 400 ms, sekali per sesi.
- Kolom yang salah bergetar singkat, disertai pesan jelas.
- Toast bertumpuk dan mengembang saat hover atau fokus.
- Tooltip pertama menunggu 500 ms, berikutnya instan.
- Carousel KPI di ponsel: kartu aktif sedikit lebih menonjol.

**Tahan untuk membatalkan:** untuk membatalkan transaksi dan aksi berisiko lain, tombol terisi selama 2 detik dan surut 0,2 detik jika dilepas. Tetap ikuti alur `lifecycle-confirmation.tsx`, termasuk alasan jika diwajibkan. Sediakan konfirmasi biasa untuk keyboard dan pembaca layar.

**Jangan pakai:**
- Tampilan "langsung berhasil" sebelum server menjawab untuk apa pun yang menyentuh uang. Boleh untuk filter, tema, dan privasi.
- Geser penuh yang langsung membukukan atau membatalkan transaksi. Geser hanya boleh memunculkan tombol.
- Teks acak yang terungkap, confetti, atau animasi berulang selain indikator memuat.

Animasikan `transform` dan `opacity`. Animasi bisa disela dan tidak menunda klik. Pada `prefers-reduced-motion: reduce`, ganti dengan fade singkat atau perubahan langsung.

**Detail visual:**
- Semua nominal memakai `tabular-nums` dan rata kanan di kolom.
- Radius bersarang: radius luar = radius dalam + jarak. Token hanya 4/6/8 px, jadi ini dipakai saat jaraknya paling banyak 4 px (4 + 4 = 8).

## 9. Responsif
Rancang laptop lebih dulu, tetapi setiap tahap harus lolos di semua ukuran.

| Lebar | Tata letak |
|---|---|
| ≥ 1280 px | Rail + panel folder + daftar + panel detail |
| 1024–1279 px | Rail + daftar + detail; panel folder dilipat |
| 768–1023 px | Rail ikon + daftar; detail menimpa dari kanan |
| ≤ 767 px | Satu kolom, dock bawah, detail satu layar penuh dengan tombol kembali |

- Breakpoint media query yang diizinkan stylelint hanya 390, 767, 1023, 1279 (max) dan 768, 1024, 1280 (min). Untuk penyesuaian lain gunakan container query `page` yang sudah ada.
- Uji di: 360×800, 390×844, 768×1024, 1024×768, 1366×768, 1440×900, 1920×1080, 2560×1080 (ultrawide), dan ponsel lanskap 844×390. Uji juga zoom 200%.
- Tidak ada scroll horizontal pada halaman. Tabel lebar menjadi daftar di ponsel, bukan mengecil.
- Di layar pendek (1366×768 dan lanskap), aksi utama tetap terlihat tanpa scroll.
- Di ultrawide, isi tidak melebar tanpa batas.
- Target sentuh minimal 44 px. Hormati `safe-area-inset`. Nominal panjang tidak terpotong tanpa cara melihat lengkapnya.

## 10. Urutan tahap
Setiap tahap: **rencana → tunggu persetujuan → kerjakan → verifikasi → laporan → berhenti.** Jangan melanjutkan ke tahap berikutnya tanpa persetujuan.

| Tahap | Isi |
|---|---|
| 0 | Audit saja, tanpa mengubah kode: masalah per halaman, peta fitur (lokasi lama → baru), struktur navigasi baru, sketsa tata letak desktop dan ponsel |
| 1 | Fondasi: token warna, gerak, primitif bersama, sinkronkan `docs/FRONTEND.md` |
| 2 | Kerangka: bar atas, rail, panel folder, command bar, panel detail, dock ponsel |
| 3 | Input transaksi (6A) dan daftar Transaksi |
| 4 | Sinkronisasi (6B) dan rekonsiliasi saldo |
| 5 | Aset |
| 6 | Beranda |
| 7 | Kredit & Talangan |
| 8 | Investasi |
| 9 | Rencana dan Otomatisasi |
| 10 | Analitik |
| 11 | Impor, Setelan, onboarding, dan halaman masuk (tampilan saja) |
| 12 | Penyelarasan akhir: konsistensi antar halaman, CSS yang tidak terpakai, dokumentasi |

Jika satu tahap terlalu besar, usulkan pembagiannya di rencana. Aplikasi harus tetap bisa dipakai di akhir setiap tahap.

### Format rencana tiap tahap
1. Tujuan dan masalah yang diselesaikan
2. Sketsa tata letak desktop dan ponsel (ASCII cukup)
3. 3–5 poin perubahan dan file yang disentuh
4. Yang dihapus atau dipindah, beserta alasannya
5. Risiko dan tes yang terpengaruh
6. Keputusan yang dibutuhkan dari pemilik, dengan saranmu

## 11. Verifikasi tiap tahap
- `npm run check` dan `npm run build` lolos.
- Sebagian tes UI mengunci struktur dan CSS lama. Boleh diperbarui hanya jika perubahan tampilannya sudah disetujui; sebutkan tes mana dan alasannya. Jangan menghapus tes, dan jangan melonggarkan tes kontras, token, atau logika keuangan.
- File tes baru didaftarkan di `package.json`.
- Jalankan aplikasinya dengan database lokal berisi data contoh, lalu ambil screenshot di ukuran pada bagian 9, tema terang dan gelap. Jika tidak bisa dijalankan, katakan terus terang dan jangan menyatakan tampilannya sudah diperiksa.
- Uji dengan keyboard saja, reduced motion, dan privacy mask menyala.
- Uji keadaan: memuat, kosong, gagal, satu item, ratusan item, nama akun panjang, nominal sangat besar, dan saldo minus.

### Checklist
- [ ] Mencatat pengeluaran biasa selesai dalam satu layar
- [ ] Tidak ada fitur yang hilang dari peta fitur
- [ ] Tidak ada modal bertumpuk, badge di setiap baris, atau teks yang mengulang judul
- [ ] Aksen modul dan warna makna tidak tertukar
- [ ] Tidak ada yang bergeser saat dimuat
- [ ] Semua ukuran layar diuji
- [ ] Setiap animasi punya alasan dan versi reduced motion

Tutup setiap tahap dengan `Completion Report` dari `AGENTS.md`, ditambah screenshot, daftar yang dihapus atau dipindah, dan yang belum bisa diuji.

**Mulai sekarang dari Tahap 0. Jangan mengubah kode. Sajikan hasil auditnya dan tunggu persetujuan.**
