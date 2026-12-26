# Audit UI/UX moneytor (Tahap 0)

Status: **disetujui pemilik dengan perubahan** (25 Desember 2026); keputusan dan aturannya ada di bagian 14. Tidak ada kode yang diubah di Tahap 0. Acuan: [UI-REDESIGN.md](UI-REDESIGN.md). Tanggal audit: 25 Desember 2026.

## 1. Ringkasan

Masalah terbesarnya bukan warna, melainkan tiga hal ini:

1. **Mencatat pengeluaran biasa melewati dua layar.** Layar pertama hanya menanyakan jenis dari 8 pilihan, dan kolom nominal tidak otomatis fokus di layar kedua.
2. **"Mencocokkan saldo" tersebar di empat tempat dengan akibat berbeda,** tanpa penjelasan mana yang harus dipakai.
3. **Hal penting tenggelam oleh yang berulang.** Setiap baris transaksi diberi badge, setiap halaman punya bilah status, dan banyak judul diikuti kalimat yang mengulangnya.

Yang sudah baik dan dipertahankan: rail kiri, pencarian di tengah, panel detail di kanan, tema gelap, format nominal, baris ponsel di Transaksi, serta status normal/kosong yang jujur.

Ada juga **6 temuan yang bukan soal tampilan** (bagian 9). Dua di antaranya dapat membuat catatan keuangan keliru.

## 2. Cara audit

- Aplikasi dijalankan ke database lokal terpisah berisi data contoh: 9 akun, 44 aktivitas, 4 draft email, nama akun panjang, saldo Rp1,25 miliar, dan satu saldo minus.
- 15 halaman diukur di 9 ukuran layar. Tangkapan layar diambil di 1366×768 dan 390×844; ultrawide untuk 3 halaman; tema gelap untuk 3 halaman.
- Alur "Catat", konfirmasi draft, dan panel detail dijalankan langsung.
- Semua teks di `src/components` diekstrak dan ditinjau.

**Belum diuji:** ponsel fisik dan keyboard layarnya, pembaca layar, zoom 200%, navigasi keyboard penuh, ratusan transaksi, serta halaman dengan cicilan aktif.

**Batas pengukuran:** tidak ada scroll horizontal di semua ukuran, tetapi kerangka memakai `overflow-x: clip`. Isi yang terlalu lebar bisa terpotong tanpa terdeteksi.

### Ukuran per halaman

| Halaman | Kata di layar (1366) | Tinggi di laptop | Tinggi di ponsel | Kontrol < 44 px di ponsel |
|---|---|---|---|---|
| Beranda | 334 | 2,4 layar | 3,2 layar | 30 dari 30 |
| Transaksi | 713 | 2,7 | 3,2 | 8 dari 9 |
| Sinkronisasi | 385 | 0,9 | 1,4 | 32 dari 32 |
| Otomatisasi | 116 | 1,1 | 1,2 | 17 dari 20 |
| Impor | 70 | 0,9 | 0,9 | 3 dari 4 |
| Aset | 147 | 1,0 | 1,1 | 13 dari 13 |
| Kredit | 140 | 0,9 | 1,2 | 8 dari 8 |
| Investasi | 146 | 0,9 | 0,9 | 9 dari 9 |
| Rencana | 170 | 1,0 | 1,1 | 12 dari 13 |
| Analitik (tab pertama) | 409 | 2,0 | 2,6 | 12 dari 14 |
| Setelan | 77 | 1,0 | 1,3 | 0 dari 12 |
| Kategori | 1.104 | 10,6 | 19,2 | 3 dari 280 |
| Log aktivitas | 895 | 5,1 | 13,1 | 9 dari 10 |
| Ekspor data | 216 | 1,4 | 2,6 | 13 dari 14 |
| Keamanan (passkey) | 51 | 0,9 | 0,9 | 2 dari 6 |

Kolom terakhir menghitung tinggi elemen. Sebagian mungkin punya area sentuh lebih luas dari yang terlihat, jadi perlu dipastikan di Tahap 2.

## 3. Masalah di semua halaman

| # | Masalah | Bukti | Arah perbaikan | Tahap |
|---|---|---|---|---|
| G1 | Satu tempat punya banyak nama | Rail "Transaksi", judul "Buku Mutasi", tab "Semua Mutasi", Beranda "Mutasi terakhir". "Rencana" berjudul "Perencanaan". "Setelan" berjudul "Settings" | Satu nama per tempat (bagian 7) | 2 |
| G2 | Bilah status bawah menyesatkan | Label "Masuk/Keluar" dipakai untuk hal lain: di Aset berarti estimasi bunga/biaya admin, di Kredit piutang/tagihan, di Investasi nilai pasar/modal, di Rencana cadangan/kewajiban | Hapus. Angka yang berguna sudah ada di kepala halaman | 2 |
| G3 | Badge di setiap baris | Jenis transaksi, "5 akun", "Bebas biaya admin", "Draft", "Aktif", "Lunas" | Teks biasa; badge hanya untuk pengecualian | 3–9 |
| G4 | Tur menutupi halaman | Terbuka otomatis pada kunjungan pertama di semua 15 halaman. "Catat" terbuka bertumpuk di atasnya | Tur hanya lewat tombol "?", dengan satu tawaran kecil di Beranda | 2, 11 |
| G5 | Tombol utama bersaing | "Catat" biru di atas, lalu "Tambah Rekening", "Catat Beli / Jual", atau "Tambah" biru di halaman yang sama | Satu tombol utama per layar | 2 |
| G6 | Pilihan tidak terlihat bisa diklik | Dropdown filter Transaksi, draft Sinkronisasi, dan Horizon tampil tanpa panah | Satu gaya dropdown dengan panah | 1 |
| G7 | Aksen modul tidak konsisten | Beranda, Transaksi, Investasi, dan Setelan sama-sama biru; Sinkron dan Rencana sama-sama hijau | Palet 8 aksen dari panduan | 1 |
| G8 | Tab bukan alamat | Tab di Sinkronisasi, Aset, Kredit, Investasi, dan Rencana hilang saat dimuat ulang dan tidak bisa ditautkan | Setiap tampilan di panel folder punya URL | 2 |
| G9 | Dua versi halaman yang sama | Otomatisasi dan Impor ada sebagai tab di `/transactions` dan sebagai halaman sendiri. `/transactions` memuat data ketiganya sekaligus | Pakai halaman sendiri saja | 2, 3 |
| G10 | Eyebrow kapital dan istilah asing | "CATAT PERGERAKAN", "JEMBATAN REKONSILIASI", "Unrealized Profit / Loss", "Traceability", "ledger" | Hapus eyebrow; ganti istilah | Tiap tahap |
| G11 | Isi melebar tanpa batas | Lebar isi 2.448 px di layar 2560; nominal terpisah jauh dari keterangannya | Batas lebar per jenis tampilan | 2 |
| G12 | Tiga bahasa warna biru | `layout.tsx` `#0f6cbd`, `manifest.ts` ungu `#5044dc`, dokumen menyebut netral | Netral di semua tempat | 1 |
| G13 | **Selesai di 2a.** Label rail terpotong ("Transa…", "Invest…", "Renca…") | Dilaporkan pemilik di web live pada lebar sekitar 1150 px. Di 768–1279 px rail selebar 64 px hanya menyisakan 45 px untuk teks; "Transaksi" butuh 49 px, "Investasi" 47 px, "Rencana" 46 px | Semua label terbaca utuh di setiap lebar yang menampilkan rail | 2a |

## 4. Masalah per halaman

### Input transaksi ("Catat")
- **Langkah sekarang:** Catat → pilih jenis → klik kolom nominal → ketik → Simpan. Target: Catat → ketik → Simpan.
- Nominal berukuran 14 px, sama dengan kolom lain, dan tidak diberi pemisah ribuan: `1250000` tampil apa adanya.
- **Menekan Escape membuang form yang sudah terisi tanpa bertanya.**
- Tanggal tersembunyi di langkah 3, padahal sering diubah.
- Akun terisi otomatis dengan akun pertama menurut daftar, bukan yang terakhir dipakai.
- Di ponsel lanskap (844×390) tombol Simpan berada di bawah layar (449 px dari 390 px).
- "Ubah sifat kategori" muncul saat mencatat. Itu pengaturan kategori, bukan bagian transaksi.
- "Lunas" sebagai jenis terdengar seperti status. "Koreksi" sama dengan nama aksi memperbaiki transaksi.
- Teks "Buat aset di halaman Assets" memakai nama lama.

### Transaksi
- Tabel 7 kolom. "Biaya Admin" hampir selalu "—", dan "Jenis" sudah tersirat dari tanda dan warna.
- Tidak ada pengelompokan tanggal.
- Filter akun dan urutan "Nominal" hanya bekerja pada halaman yang sedang dimuat (T3).
- Di ponsel, filter memakan sekitar 190 px sebelum transaksi pertama.
- Panel detail mengulang jenis tiga kali dan nominal empat kali. "Bedah Komponen Akuntansi" dan "Porsi Konsumsi Murni Pribadi" sulit dipahami.
- Tombol "Koreksi Nominal" sebenarnya mengubah semua isian. "Void / Batalkan" memakai dua kata untuk satu aksi.

### Sinkronisasi
- Setiap draft membawa 2–3 dropdown dan 3 tombol. Empat draft menghasilkan 32 kontrol, semuanya dengan bobot visual sama.
- Tidak ada tanda mana yang meragukan. Draft tanpa akun terpetakan terlihat sama yakinnya dengan yang cocok (T1).
- Filter penyedia menampilkan pilihan berisi 0.
- "Catat" dan "Ubah" sama-sama mencatat; "Ubah" membuka editor 3 langkah di atas halaman.
- "Abaikan" langsung berjalan tanpa jalan kembali yang terlihat.
- Biaya admin menampilkan `17000` tanpa pemisah, dan "Belum dicatat" berwarna peringatan walau tanggal potongnya belum tiba.
- Pengaturan skrip Gmail sejajar dengan pekerjaan harian.

### Mencocokkan saldo (lintas halaman)

| Tempat sekarang | Yang sebenarnya terjadi |
|---|---|
| Sinkronisasi → Rekap Dompet | Mencatat pengeluaran, pemasukan, atau penyesuaian sebesar selisih |
| Aset → Koreksi Saldo | Mengubah **saldo awal**, sehingga saldo di semua tanggal ikut bergeser |
| Catat → Koreksi | Mencatat penyesuaian saldo secara manual |
| Sinkronisasi → Biaya Admin | Mencatat pengeluaran biaya admin |

Tombol "Koreksi Saldo" di Aset paling mudah disalahgunakan: namanya terdengar seperti mencocokkan saldo hari ini.

### Aset
- "Saldo Tercatat" diulang di setiap baris. "Bebas biaya admin" menonjolkan hal yang normal.
- Kelompok kosong "Kartu Prabayar E-Money" tetap tampil dengan Rp0.
- Tab kedua memakai tabel 6 kolom; nominal besar terpotong ("Rp1.250....") tanpa cara melihat lengkapnya.
- Form rekening baru memilih "Akun investasi" sebagai jenis karena urutan abjad.

### Beranda
- Empat KPI berikon warna-warni, satu peringatan, grafik, dan dua daftar tindakan bersaing. **Yang perlu ditindaklanjuti ada di kolom kanan bawah.**
- Jumlah draft disebut dua kali di judul yang sama, lalu setiap baris diberi label "Draft" lagi. Card di dalam card.
- Di ponsel, 3 dari 4 KPI tersembunyi di carousel.

### Kredit
- Total utang tampil di KPI, card, kaki card, dan bilah status.
- "Bayar tagihan" dan "Lunasi utang" berdampingan tanpa penjelasan bedanya.
- "Rekening bank" ditulis sebagai jenis kartu kredit.

### Investasi
- Nilai pasar dan modal tampil di kepala halaman, KPI, dan bilah status.
- Bilah instruksi "Klik baris instrumen…" diperlukan karena barisnya tidak terlihat bisa diklik.
- Persentase memakai titik (`-4.21%`), sedangkan nominal memakai format Indonesia.

### Rencana dan Otomatisasi
- **Untuk Tahap 9:** mengubah rencana yang sama dua kali berturut-turut bisa ditolak dengan "Rencana ini sudah berubah. Muat ulang lalu coba lagi." Form kedua dibuka sebelum daftar selesai disegarkan, sehingga membawa versi lama. Data tetap aman. Arah perbaikan: tunggu penyegaran selesai, atau buka form dengan versi terbaru.
- "Aman harian Rp0/hari" tetap berwarna biru saat anggaran sudah terlampaui.
- "Plafon", "Horizon", "tercakup", dan "dilepaskan" bukan bahasa sehari-hari.
- Otomatisasi: kolom nominal, badge "Perlu konfirmasi", dan tombol "Konfirmasi & catat" menyampaikan hal yang sama. Pilihan tampilan, urutan, dan status memakai bentuk tombol yang sama.

### Analitik
- 10 tombol periode dalam satu baris, ditambah pengaturan grafik.
- "Dua Sisi Aliran Uang (Ekonomi Murni vs Arus Kas Rekening)" adalah penjelasan akuntansi yang tampil sebelum grafik.
- Di ponsel, sebagian isi diganti saran membuka di desktop.

### Impor, Setelan, dan masuk
- Kategori: 280 kontrol, 10,6 layar. Setiap baris menampilkan kunci teknis (`food_groceries`) dan "Bawaan (Terkunci)".
- Log aktivitas menampilkan kode aksi dan UUID sebagai isi utama.
- Ekspor: card di dalam card, dengan tombol merah dan hijau yang di aplikasi ini berarti negatif dan positif.
- Impor: tombol pilih file mengikuti bahasa browser, sehingga bisa berbahasa Inggris.

## 5. Struktur navigasi baru

Diperbarui 26 Des 2026 sesuai `UI-2B-3.md` bagian A dan B, yang berlaku bila ada dokumen lain yang berbeda.

```
Rail (72 px)        Panel folder (200 px)
──────────────────  ─────────────────────────────────────────────
Beranda             Ringkasan · Rincian kalkulasi
Transaksi           Semua · Otomatisasi · Impor
Sinkron 4           Draft email (4) · Cocokkan saldo · Sumber email
Aset                Semua · Kas & bank · Tabungan & deposito · Bunga & biaya · Diarsipkan
Kredit              Kartu & PayLater · Cicilan · Piutang
Investasi           Posisi · Riwayat · Portofolio & instrumen
Rencana             Anggaran · Target & cadangan · Tagihan
Analitik            Ringkasan · Arus kas · Rincian
──────────────────
Setelan             Katalog: Kategori · Biaya tambahan · Jenis aset · Grup aset · Penyedia · Jaringan kartu · Jenis instrumen
                    Data: Ekspor data · Log aktivitas
                    Keamanan: Passkey · Kode pemulihan · Sesi
```

Setiap tampilan hanya ada di satu modul (dijaga `npm run test:layout` dan `tests/folder-navigation.test.mjs`).

**Ponsel:** Beranda, Transaksi, Catat, Sinkron, Lainnya; Aset ada di Lainnya. Submenu menjadi baris pilihan di bawah judul. Mulai 768 px submenu ada di samping dan dibuka lewat ☰ di kiri judul; tidak ada baris tab pengganti. Setelan tidak memakai baris itu: `/settings` menjadi daftar berkelompok, dan setiap halamannya punya tautan "‹ Setelan".

### Usulan perbaikan atas panduan
1. **Sinkron adalah modul sendiri** (diganti 26 Des 2026). Sebelumnya baris "Draft" di rail membuka panel Transaksi, sehingga dua modul berbagi submenu yang sama. Sekarang Sinkron punya panelnya sendiri, dan jumlah draft hanya tampil di sana. Barisnya **selalu tampil**; hanya angkanya yang muncul saat ada draft.
2. **Panel folder terlipat saat detail terbuka di 1280–1439 px.** Di 1366 px, rail + folder + detail menyisakan sekitar 690 px untuk daftar. Cukup untuk baris dua lapis, terlalu sempit untuk tabel.
3. **"Cocokkan saldo" punya tempat sendiri,** karena pekerjaannya berbeda dari konfirmasi draft.

### URL

| Sekarang | Baru |
|---|---|
| `/transactions`, `/transactions/automation`, `/transactions/imports` | Tetap |
| `/transactions/sync` | Tetap, langsung ke Draft email |
| Tab Rekap Dompet & Admin | `/transactions/balance`, milik Sinkron |
| Tab Sumber & Skrip Gmail | `/settings/sync`, milik Sinkron |
| Tab lain di Aset, Kredit, Investasi, Rencana | `?view=...` pada URL yang sama |

Tidak ada URL yang dihapus, jadi redirect belum diperlukan.

## 6. Sketsa tata letak

### Laptop, daftar dan detail (Transaksi, 1366×768)
```
┌──────────────────────────────────────────────────────────────────────┐
│ moneytor              [ Cari transaksi, akun…  ]            ◉  ☾  ?  │
├──────┬──────────────┬──────────────────────────────┬─────────────────┤
│ ⌂    │ Transaksi    │ [+ Catat]  Saring  Urutkan  ⋯│ Makan malam   × │
│ ≡ ▌  │              │                              │ −Rp312.000      │
│  4   │ Semua      ▌ │ Hari ini                     │                 │
│ ▭    │ Draft email 4│  Parkir              −5.000  │ Akun  BCA       │
│ ▤    │ Cocokkan     │  Dompet Tunai                │ Kat.  Makanan   │
│ ↗    │ Otomatisasi  │ Kemarin                      │ Tgl   24 Des    │
│ ☑    │ Impor        │ ▒Makan malam       −312.000▒ │                 │
│ ▥    │              │ ▒BCA Tahapan · Makanan     ▒ │ [Koreksi]       │
│ ⚙    │              │  Indomaret          −64.500  │ Refund    ⋯     │
└──────┴──────────────┴──────────────────────────────┴─────────────────┘
```

### Catat pengeluaran
```
Laptop (panel samping)                 Ponsel (layar penuh)
┌───────────────────────────────────┐  ┌─────────────────────────┐
│ Catat transaksi                 × │  │ ×  Catat transaksi      │
│ [Pengeluaran][Pemasukan]          │  │ Keluar  Masuk  Transfer⋯│
│ [Transfer]   [Lainnya ▾]          │  │                         │
│                                   │  │      Rp 125.000         │
│ Rp 125.000                        │  │                         │
│                                   │  │ Akun        BCA       ▾ │
│ Akun        BCA Tahapan         ▾ │  │ Kategori    Makanan   ▾ │
│ Kategori    Makanan             ▾ │  │ Tanggal     Hari ini  ▾ │
│ Tanggal     Hari ini            ▾ │  │ + Catatan  + Biaya      │
│ + Catatan  + Biaya  + Bagi tagihan│  │ + Bagi tagihan          │
│                                   │  ├─────────────────────────┤
│ Keluar Rp125.000 dari BCA         │  │ Rp125.000 dari BCA      │
│ [Simpan & catat lagi]  [Simpan]   │  │ [      Simpan       ] ⋯ │
└───────────────────────────────────┘  └─────────────────────────┘
```
Cicilan muncul otomatis saat akun kredit dipilih, seperti sekarang.

### Draft email
```
Laptop                                                   Ponsel
┌─────────────────────────────┬────────────────────────┐ ┌──────────────────┐
│ Draft email (4)             │ TOKO SERBA ADA         │ │ Draft email (4)  │
│ ▒TOKO SERBA ADA   −412.500▒ │ −Rp412.500             │ │ TOKO SERBA ADA   │
│ ▒BNI · 23 Des · Pilih akun▒ │ Akun     ⚠ Pilih akun ▾│ │ −412.500         │
│  KOPI KENANGAN     −38.000  │ Kategori ⚠ Kosong     ▾│ │ ⚠ Pilih akun     │
│  Mandiri · 24 Des           │ Tanggal    23 Des 2026 │ ├──────────────────┤
│  PT PERTAMINA     −200.000  │                        │ │ Ketuk → detail   │
│  Mandiri · 24 Des           │ Lewati   Ubah  [Catat] │ │ satu layar penuh │
└─────────────────────────────┴────────────────────────┘ └──────────────────┘
```

### Cocokkan saldo
```
┌──────────────────────────────────────────────────────────────┐
│ Cocokkan saldo      Akun: Dompet Tunai ▾                     │
│ Saldo tercatat      Saldo sebenarnya       Selisih           │
│ Rp358.500           [ Rp 333.500 ]         −Rp25.000         │
│ Akan dicatat pengeluaran Rp25.000.   Catat sebagai: … ▾      │
│                                                   [Simpan]   │
├──────────────────────────────────────────────────────────────┤
│ Biaya admin bulan ini                                        │
│ Mandiri Payroll · jadwal tgl 5       Rp12.500       [Catat]  │
└──────────────────────────────────────────────────────────────┘
```
Tiga angka ditumpuk vertikal di ponsel.

### Beranda
```
Laptop                                                  Ponsel
┌─────────────────────────────────────────────────────┐ ┌──────────────────┐
│ Dana siap pakai   Kekayaan bersih   Tagihan   Piutang│ │ Dana siap pakai  │
│ Rp68.344.000      Rp1.329.550.505   Rp1,9jt   Rp400rb│ │ Rp68.344.000     │
├──────────────────────────────┬──────────────────────┤ │ Kekayaan bersih… │
│ Perlu tindakan               │ Arus kas 6 bulan     │ ├──────────────────┤
│  4 draft email             › │  ▂ ▂ ▂ ▂ ▂ ▅         │ │ Perlu tindakan   │
│  2 transaksi otomatis      › │                      │ │ Transaksi        │
│  Tagihan BCA, 5 Jan        › │                      │ │ Arus kas         │
├──────────────────────────────┴──────────────────────┤ └──────────────────┘
│ Transaksi terakhir                                   │
└──────────────────────────────────────────────────────┘
```
Angka disingkat hanya di sketsa; aplikasi tetap menampilkan nominal lengkap.

### Pola modul lain
- **Aset, Kredit, Investasi, Rencana:** pola daftar + detail yang sama dengan Transaksi.
- **Analitik:** satu kolom, kepala periode, lalu grafik; rincian dibuka saat dibutuhkan.
- **Setelan:** panel folder + satu daftar.

## 7. Copy

**Istilah tetap:** *transaksi* (bukan mutasi), *akun* untuk semua tempat uang di form, *Aset* hanya nama modul, *batalkan* (bukan void/hapus), *draft* untuk hasil email.

| Sekarang | Usulan |
|---|---|
| Buku Mutasi / Semua Mutasi / Mutasi terakhir | Transaksi / Semua / Transaksi terakhir |
| Otomatisasi & Jadwal · Impor Mutasi (CSV) | Otomatisasi · Impor |
| Perencanaan · Settings · Kembali ke Settings | Rencana · Setelan · Kembali ke Setelan |
| Aset sumber / Aset penerima / Aset tujuan | Dari akun / Ke akun |
| Lunas (jenis) | Bayar utang |
| Koreksi (jenis) | Penyesuaian saldo |
| Koreksi Nominal | Koreksi |
| Void / Batalkan | Batalkan transaksi |
| Termasuk koreksi/void | Tampilkan yang dibatalkan |
| Koreksi Saldo (di Aset) | Ubah saldo awal |
| Simpan Rekap Dompet | Simpan |
| Antrean draft bersih | Semua draft sudah diproses |
| Bedah Komponen Akuntansi | Rincian |
| Unrealized / Realized Profit / Loss | Laba/rugi belum dijual / Laba/rugi terjual |
| Plafon Anggaran · Sisa Plafon | Batas · Sisa |
| Aman harian Rp357.142/hari | Bisa dipakai Rp357.142 per hari |
| Jembatan Rekonsiliasi | Dihapus; isinya menjadi "Dari mana selisihnya" |
| Kalkulasi Real-Time | Dihapus |
| Draft berhasil dikonfirmasi dan dicatat ke Buku Mutasi. | Transaksi dicatat. |

**Konfirmasi batal:** "Batalkan transaksi ini? Saldo akan dikembalikan dan catatan aslinya tetap tersimpan." Tombol: *Batalkan transaksi* / *Kembali*.

**Menutup form terisi:** "Buang isian ini?" Tombol: *Buang* / *Lanjut mengisi*.

## 8. Peta fitur

Tidak ada fitur yang dihapus. "Tingkat 2" berarti di menu "⋯", bagian yang dibuka saat perlu, atau Setelan.

| Fitur | Lokasi lama | Lokasi baru |
|---|---|---|
| **Kerangka** | | |
| Pencarian, privasi, tema | Bar atas | Bar atas |
| Tur fitur | Otomatis per halaman, tombol "?" | Tombol "?"; satu tawaran di Beranda |
| Catat transaksi | Bar atas, dock | Command bar, dock, pintasan `N` |
| Bilah status (jumlah, masuk, keluar, selisih, biaya) | Bawah halaman | Kepala daftar Transaksi; dihapus di modul lain karena angkanya sudah tampil |
| **Catat** | | |
| Pengeluaran, pemasukan, transfer | Langkah 1 | Pilihan di atas form |
| Pinjam, pelunasan, refund, koreksi | Langkah 1 | "Lainnya" |
| Split bill 1–N teman | Langkah 1 | "+ Bagi tagihan" |
| Cicilan, siklus tagihan, bunga | Langkah 2 | Muncul saat akun kredit dipilih |
| Biaya tambahan, biaya transfer, bunga pinjaman | Langkah 3 | "+ Biaya" |
| Tanggal dan jam | Langkah 3 | Form utama |
| Buat kategori / jenis biaya baru | Di dalam pilihan | Tetap |
| Ubah sifat kategori | Langkah 2 | Setelan → Kategori |
| **Transaksi** | | |
| Filter akun, jenis, dibatalkan; urutan; halaman | Pita filter | "Saring" dan "Urutkan" |
| Ekspor CSV daftar | Pita filter | "⋯" |
| Detail, koreksi, refund, terima ganti, batalkan | Panel kanan | Panel kanan; batalkan di "⋯" dengan tahan 2 detik |
| Kode referensi, waktu dicatat, rincian biaya | Panel kanan | Panel kanan, "Rincian" |
| **Sinkronisasi** | | |
| Konfirmasi, ubah, abaikan draft | Baris daftar | Panel detail |
| Filter penyedia | Chip | "Saring" |
| Tempel email | Toolbar | "⋯" |
| Riwayat draft | Bawah daftar | Filter "Selesai" |
| Rekap dompet, biaya admin bulanan | Tab 2 | Cocokkan saldo |
| Pemetaan rekening, skrip Gmail | Tab 3 | Sinkron → Sumber email |
| **Otomatisasi** | | |
| Konfirmasi, lewati, batalkan, tinjau alokasi, riwayat | Tabel Aktivitas | Daftar + panel detail |
| Buat, ubah, jeda, arsipkan, pulihkan aturan | Card Aturan | Tampilan "Aturan" |
| Kategori otomatisasi | Bawah halaman | Tingkat 2 |
| **Impor** | | |
| Pilih file, petakan, pratinjau, duplikat, riwayat | Tab dan halaman | Halaman Impor, urutan sama |
| Migrasi akun dari sheet Accounts | Panel pemetaan | Tetap, tingkat 2 |
| **Aset** | | |
| Daftar per kelompok, tambah, ubah, arsipkan, pulihkan | Tab 1, dialog | Daftar + panel detail |
| Top-up e-money | Baris dan panel | Panel detail |
| Bunga, pajak, biaya admin, jadwal otomatis, pantauan Gmail | Form, tab 2 | Panel detail; tampilan "Bunga & biaya" |
| Koreksi saldo awal dan riwayatnya | Tab 2, panel | Panel detail → "Ubah saldo awal" |
| Ubah kelas akun | Detail akun | Panel detail, tingkat 2 |
| Ekspor aset | Kepala halaman | "⋯" |
| **Kredit** | | |
| Kartu, limit, tagihan, bayar, lunasi, tambah | Tab 1 | Daftar + detail |
| Cicilan; piutang dan pelunasannya | Tab 2, 3 | Panel folder |
| **Investasi** | | |
| Posisi, beli/jual, posisi awal, harga manual/otomatis | Tab 1 | Daftar + detail |
| Order tertunda: selesaikan, batalkan | Tab 1 | Bagian atas Posisi, hanya jika ada |
| Riwayat, koreksi, batalkan | Tab 2 | Riwayat + detail |
| Portofolio, instrumen, arsip, hapus permanen | Tab 3 | Portofolio & instrumen |
| **Rencana** | | |
| Anggaran, target, cadangan, kewajiban | 3 tab | Panel folder |
| Selesai, buka kembali, batalkan, arsip, pulihkan | Panel | Panel detail |
| Horizon 7/30/90 hari | Kepala halaman | Kepala halaman, "Sampai 30 hari" |
| Kelola jenis rencana, arsip, ekspor | Halaman | "⋯" |
| **Beranda** | | |
| KPI, peringatan, grafik, komposisi belanja | Tab Ringkasan | Tetap, diurutkan ulang |
| Draft dan otomatisasi menunggu | Dua card | "Perlu tindakan" |
| Jatuh tempo, akun, investasi, transaksi terakhir | Card | Tetap, lebih ringkas |
| Rincian kalkulasi | Tab 2 | Dibuka dari KPI "Cara hitung" |
| **Analitik** | | |
| Periode, mata uang, interval, kustom | Kepala | Satu pilihan periode + "Kustom" |
| Semua grafik, tabel, dan rasio | 3 tab | 3 tab; tabel dibuka saat perlu |
| Jembatan rekonsiliasi | Tab 1, atas | Tab Rincian |
| **Setelan** | | |
| 7 katalog: tambah, alias, sifat, nonaktifkan, pulihkan | Halaman terpisah | Kategori & pilihan; aksi di "⋯" |
| Ekspor PDF/Excel/CSV, snapshot JSON | Ekspor data | Data |
| Passkey, kode pemulihan, sesi, keluar | Keamanan | Keamanan |
| Log aktivitas, filter, ekspor | Halaman | Halaman; kode teknis di detail |
| Masuk, daftar pertama, pemulihan | Halaman sendiri | Tetap, tampilan saja |

## 9. Temuan di luar tampilan

Temuan ini **tidak akan diubah diam-diam** saat redesign.

| # | Temuan | Dampak | Lokasi | Saran |
|---|---|---|---|---|
| T1 | Draft tanpa akun terpetakan diisi akun pertama di daftar | **Bisa tercatat di akun yang salah.** Draft BNI di data uji terisi "BCA Tahapan" | `sync-draft-list.tsx` (`initialDraftState`) | **Dikerjakan pertama.** Kosongkan dan wajibkan memilih. Jalur "Ubah" ikut diperbaiki karena editor juga memilih akun pertama, termasuk akun tujuan transfer |
| T2 | Anggaran untuk kategori induk tidak menghitung anaknya | "Makanan" menunjukkan terpakai Rp0 walau ada belanja di "Bahan makanan" | `planning/repository.ts` (`listPlanning`) | **Aturan:** anggaran kategori induk mencakup semua subkategorinya |
| T3 | Filter akun dan urutan nominal hanya berlaku pada baris yang dimuat | "Terbesar" bukan yang terbesar dari semua transaksi | `transactions-view.tsx` | Butuh dukungan server; sementara beri keterangan "di halaman ini" |
| T4 | Ekspor CSV di Transaksi hanya berisi baris yang tampil | File tidak lengkap tanpa pemberitahuan. Rumus di catatan juga tidak dinetralkan seperti pada ekspor server | `transactions-view.tsx` (`downloadCsv`) | **Aturan:** pakai ekspor server. Perbaiki juga `downloadCsv` yang memakai tanggal UTC dengan jam lokal |
| T5 | Label "Akhir (tidak termasuk)" bertentangan dengan perhitungan | Belanja pada tanggal akhir ikut terhitung di anggaran | `planning-form-dialog.tsx`, `planning/repository.ts` | **Aturan:** tanggal akhir tidak termasuk, sesuai label dan `safeDailyAllowanceMinor`. Jelaskan dampak pada anggaran lama yang berakhir di tanggal 30/31 sebelum mengubah. UI menampilkan hari terakhir yang benar-benar dihitung |
| T6 | Kata "Dana" pada nama akun menghasilkan logo DANA | Deposito "Dana Darurat" tampil sebagai DANA | `domain/provider-marks.ts` | Berada di `src/lib/domain/`, perlu izin khusus |
| T7 | Pencocokan digit akhir rekening tidak memeriksa banknya | Draft BNI bisa dicocokkan ke rekening bank lain yang digit akhirnya sama. Akun yang terisi tetap terlihat dan bisa diubah sebelum dicatat | `sync/service.ts` (`resolveSuggestedAssetId`) | **Aturan:** pencocokan harus memeriksa bank/penyedianya juga. Tetap dipakai apa adanya di T1 |
| T8 | **Selesai 25 Des 2026.** Pencarian di bar atas hanya memeriksa 50 transaksi terbaru | Dengan lebih dari 500 transaksi, transaksi lama dilaporkan "tidak ditemukan" padahal ada | `global-search.tsx`, `api/finance/activities` | **Aturan:** pencarian di server untuk semua transaksi aktif (catatan, kategori, akun, nominal), hasil membuka detailnya, dan kata pencarian tidak masuk log. Diukur 25 Des 2026 di database lokal berisi 5.000 transaksi: setelah JIT dimatikan untuk kueri pencarian, satu pencarian lengkap butuh 20–43 ms tanpa indeks baru, jadi migrasi tidak diperlukan. Tes: `search-db`, `activity-search`, `search-ui` |
| T9 | **Selesai 25 Des 2026.** Ekspor Transaksi (PDF, XLSX, CSV) dan cadangan JSON berhenti di 500 transaksi terbaru, termasuk yang dibatalkan | **Data tidak lengkap tanpa pemberitahuan**; total di ekspor ikut kurang, dan jumlah di Setelan → Data berhenti di 500 | `listActivities(true)` memakai batas bawaan 500: `exports/service.ts` (dua tempat), `settings/data/page.tsx` | Baca semua baris dengan batas `null` yang sudah didukung, ditambah tes dengan lebih dari 500 transaksi. Selesaikan sebelum T4, karena T4 bergantung pada ekspor server |
| T10 | Snapshot JSON belum memuat semua tabel | Tidak bisa dipakai sebagai satu-satunya cadangan: aturan otomatisasi, sumber email, dan jadwal cicilan hilang bila database dipulihkan darinya | `exports/service.ts` (`exportFullSnapshotJson`) | Belum dikerjakan; daftar tabelnya di bawah. Sampai selesai, UI dan dokumen tidak menyebutnya "cadangan penuh" |
| T11 | **Selesai 25 Des 2026.** Nominal asli sempat terlihat sebelum disamarkan, dan React melaporkan ketidakcocokan (*hydration*) | Terekam sebelum perbaikan (server pengembangan): Beranda 351 ms, Rencana 252 ms, Transaksi 62 ms. Sesudahnya 0 bingkai di semua halaman, laptop dan ponsel, dan peringatan React hilang | `privacy-mask.ts`, `page-ready.tsx`, `privacy-toggle.tsx`, `onboarding.css` | Area isi ditutup dari `<head>` sampai nominal disamarkan. Tambahan waktu di build produksi lokal: 16–136 ms di CPU normal, sampai 674 ms di CPU 4x lebih lambat. Aturan dan pengecualian ada di FRONTEND.md, bagian Mode privasi |
| T12 | **Selesai 25 Des 2026.** "Catat Admin" tetap aktif saat bulan itu "Sudah dicatat", dan server tidak menolak pencatatan kedua | **Biaya admin bisa tercatat dua kali** dan mengurangi saldo dua kali. Kunci idempotensi hanya mencegah pengiriman ulang permintaan yang sama | `wallet-recap-panel.tsx` (`handleRecordBankAdmin`), `sync/service.ts` (`recordBankAdminFee`) | **Aturan:** tombol nonaktif jika sudah tercatat; server juga memeriksa per akun dan bulan; pencatatan ulang butuh konfirmasi yang jelas. Bulan yang diperiksa harus bulan dari tanggal yang dipilih, sedangkan status di layar sekarang hanya melihat bulan berjalan. Saat dikerjakan ditemukan bahwa "Catat Admin" selalu gagal dengan "Tanggal tidak valid", karena format tanggalnya ditolak pencatatan; ikut diperbaiki. Tes: `sync-db` |
| T13 | **Selesai 25 Des 2026.** Rekap dompet tunai otomatis memilih ShopeePay | **Selisih bisa tercatat di akun yang salah** | `wallet-recap-panel.tsx`: pola `/tunai\|cash\|dompet/` juga cocok dengan jenis "Dompet digital", lalu akun pertama dipilih otomatis. `selectedAsset` juga kembali ke akun pertama bila pilihan kosong | **Aturan:** akun awal kosong dan wajib dipilih, seperti T1 |
| T14 | Daftar Transaksi biasa butuh sekitar 0,9 detik di database lokal berisi 5.000 transaksi | Hampir seluruh waktunya dipakai PostgreSQL untuk mengompilasi kueri (JIT), karena kolom refund per baris ditaksir sangat mahal. Belum diketahui apakah JIT aktif di Neon | `finance/service.ts` (`listActivities`) | Belum dikerjakan. **Ukur dulu waktu muat daftar Transaksi di web live** sebelum memutuskan. Pilihan: matikan JIT untuk kueri baca seperti pada pencarian, atau hitung refund setelah barisnya dipilih |
| T15 | Biaya admin satu bulan masih bisa tercatat dua kali lewat jalur lain | Jadwal otomatis tetap mencatat pada tanggalnya walau bulan itu sudah dicatat manual. Draft email atau "Catat" biasa dengan kategori biaya admin juga tetap membuat catatan kedua | `automation/service.ts` (`processOccurrence`), `sync/service.ts` (`confirmSyncDraft`), editor transaksi | Perlu rencana sendiri. Pakai aturan yang sama dengan T12 (`readRecordedFees` di `sync/admin-fee.ts`). "Catat lagi" juga perlu penanda "wajib konfirmasi": sekarang tombol itu mengirim pencatatan tanpa penanda dan mengandalkan 409 untuk memunculkan konfirmasi. Dengan penanda, server tidak pernah langsung mencatat dari tombol itu, walaupun keadaannya baru saja berubah |
| T16 | Form Pemetaan Rekening di `/settings/sync` terisi Livin' Mandiri dengan akun pertama di daftar (BNI) | **Email bisa dipetakan ke akun yang salah**, dan setiap draft berikutnya ikut memakai akun itu | `sync-settings-panel.tsx` (`assetId`) | Belum dikerjakan; dikerjakan di `main` setelah 2b-2. **Aturan:** akun kosong dan wajib dipilih, seperti T1 dan T13. Bila bank akun tidak cocok dengan penyedianya, tampilkan peringatan sebelum menyimpan, tetapi tetap boleh. Form lain ada di daftar di bawah |

### T16: form lain yang memilih akun pertama
Diperiksa 25 Des 2026 pada semua form. Baru dicatat, belum diubah.

| Form | Yang terisi otomatis | Akibat bila tidak diperiksa | File |
|---|---|---|---|
| Bayar tagihan (Kredit, dan detail akun kredit) | Rekening sumber: akun aktif pertama dengan mata uang yang sama | Pelunasan mengurangi saldo rekening yang salah | `pay-credit-bill-dialog.tsx` (`sourceId`) |
| Terima pelunasan (piutang) | Rekening tujuan: akun aktif pertama dengan mata uang yang sama | Uang masuk ke rekening yang salah | `settle-receivable-dialog.tsx` (`destinationId`) |
| Investasi: Posisi awal, Beli, Jual | Portofolio dan instrumen aktif pertama, kecuali dibuka dari baris instrumen | Transaksi masuk ke portofolio atau instrumen yang salah. Rekening kasnya sudah kosong | `investment-form-dialog.tsx` (`portfolioId`, `instrumentId`) |
| Investasi: Perbarui harga | Instrumen aktif pertama, kecuali dibuka dari baris instrumen | Harga tersimpan pada instrumen yang salah | `investment-form-dialog.tsx` (`instrumentId`) |

"Tambah Rekening" dan "Tambah Kredit / PayLater" juga memilih **jenis aset** pertama, tetapi itu bukan akun. Catat, draft email, Cocokkan saldo, Otomatisasi, Rencana, dan Impor tidak memilihkan akun pertama.

### T10: tabel yang belum ikut di snapshot JSON
Dibandingkan dengan semua tabel pada migrasi 001–030.

| Bagian | Belum ikut |
|---|---|
| Otomatisasi | `automation_categories`, `automation_rules`, `automation_rule_versions`, `automation_active_periods`, `automation_conditions`, `automation_actions`, `automation_action_charges`, `automation_instances`, `automation_instance_revisions`, `automation_action_results`, `automation_activity_reviews`, `automation_source_receipts`, `automation_allocation_assessments`, `automation_allocation_adjustments`, `automation_allocation_audit`, `automation_rule_mutations` |
| Transaksi berulang (lama) | `recurring_transaction_rules`, `recurring_rule_charges`, `recurring_transaction_occurrences`, `recurring_occurrence_charges`, `recurring_mutation_requests` |
| Aturan pemasukan (lama) | `income_automation_sources`, `income_event_rules`, `income_event_rule_versions`, `income_event_active_periods`, `income_event_instances`, `income_event_instance_revisions`, `income_event_rule_mutations` |
| Sinkronisasi email | `sync_source_mappings`, `sync_drafts` |
| Akun dan buku besar | `ledger_movements`, `asset_opening_corrections` (riwayatnya), `asset_class_changes` |
| Investasi | `investment_pending_orders`, `investment_opening_corrections` (riwayatnya) |
| Lainnya | `planning_labels`, `import_batch_rows`, `home_layout_preferences`, `activity_audit_logs`, `security_events` |
| Kunci permintaan (idempotensi) | `finance_operations`, `split_bill_operations`, `receivable_settlement_operations`, `asset_create_requests`, `investment_operations`, `planning_mutation_requests` |

**Ikut sebagian:** `credit_installments` (hanya cicilan terjadwal mulai bulan lalu, ditambah ringkasan per transaksi), `asset_opening_states` (nominal akhir, tanpa tanggal berlaku), `investment_opening_positions` (hanya hasilnya di posisi), `planning_labels` (hanya nama pada tiap rencana).

**Sengaja tidak ikut karena rahasia atau sementara:** `webauthn_credentials`, `owner_sessions`, `recovery_codes`, `recovery_grants`, `auth_challenges`, `auth_rate_limits`, `auth_rate_salts`, `app_owner_state`.

Selain itu, panel transaksi menulis "Kategori: Pengeluaran" saat kategori kosong. Itu tampilan saja dan akan diperbaiki di Tahap 3.

## 10. Keterbatasan data

| Permintaan panduan | Keadaan | Usulan |
|---|---|---|
| Akun dan kategori terakhir dipakai | Tidak disimpan | Simpan ID di browser setelah berhasil menyimpan |
| Saldo sesudah transaksi | Saldo sekarang tersedia, hasil akhirnya belum | Lihat keputusan 5 |
| Waktu sinkron terakhir | Tidak dikirim ke halaman | Tampilkan "Draft terakhir masuk …"; jangan menyebutnya waktu sinkron |
| Jumlah draft di rail | Hanya dimuat di Beranda dan Sinkronisasi | Baca dari server di layout dengan fungsi `readPendingSyncSummary` yang sudah ada |
| Pilih banyak | Belum ada aksi massal di server | Jangan ditampilkan |
| Urungkan "Lewati" draft | Belum ada aksinya | Sekali klik, lalu toast "Urungkan" 5 detik. Permintaan dikirim setelah waktunya habis. Jika halaman ditutup sebelum itu, draft tetap menunggu |

## 11. Warna

Palet usulan dihitung ulang: kontras terendah **5,28:1** (terang) dan **6,38:1** (gelap), jadi klaim di atas 5:1 benar. Warna makna yang ada juga tetap lolos AA pada latar netral baru (terendah 4,79:1).

Yang perlu dijaga: aksen Rencana dekat dengan hijau positif, Kredit dekat dengan merah negatif, dan Analitik dekat dengan oranye peringatan. Aksen tidak boleh dipakai pada nominal di ketiga modul itu.

## 12. Dampak ke tes

| Tes | Yang terkunci | Tahap |
|---|---|---|
| `transaction-editor-steps` | Tiga langkah dan letak setiap kolom. Tes payload dan idempotensi **tidak boleh** berubah | 3 |
| `sync-ui` | "Sinkron" di rail, submenu dock, tab, dropdown subkategori | 2, 4 |
| `home-overview` | Susunan Beranda. Tes nilai snapshot tidak boleh dilonggarkan | 6 |
| `credit-page` | KPI, card, alur bayar | 7 |
| `insights-*`, `presentation-order` | Struktur tabel dan grafik | 3, 10 |
| `onboarding-ui` | Target tur per rute | 2, 11 |
| `mobile-presentation`, `list-loading`, `audit-ui`, `automation-activity-details` | Susunan baris dan toolbar | 3, 9, 11 |
| `style-tokens` | Token dan kontras. Hanya ditambah, tidak dilonggarkan | 1 |

## 13. Penyesuaian tahap

- **Tahap 2 dipecah:** 2a rail, bar atas, dock, dan nama; 2b dibagi dua: **2b-1 (selesai 25 Des 2026)** panel folder dan alamat tampilan; **2b-2 (selesai 25 Des 2026)** command bar, kepala daftar pengganti bilah bawah, dan lebar isi; **2b-3** konsistensi antar halaman, rencananya di `UI-2B-3.md`: **2b-3a (selesai 26 Des 2026)** navigasi, Setelan, satu kepala halaman, label Transaksi, dan `test:layout`; 2b-3b komponen serta ponsel dan tablet, menunggu pemilik membalas "2b-3a aman".
- **Tahap 3 dipecah:** 3a form Catat; 3b daftar dan detail Transaksi. 3a memberi manfaat terbesar.
- **T1–T7 di luar tahap redesign.** T1 dan T5 selesai sebelum rencana Tahap 1 dibuat.
- **Tahap 1 mencakup gaya tombol nonaktif:** jelas berbeda dari tombol aktif di tema terang dan gelap, dengan tulisan yang tetap terbaca.
- **Uji wajib:** zoom 200% dan navigasi keyboard penuh mulai Tahap 2; ratusan transaksi di Tahap 3b.
- **Tambahan 2a (dari web live):** label rail terbaca utuh, diuji juga di 1150 px (G13).
- **Tambahan 3b (dari web live):** badge "Transfer / Top-Up" di tabel Transaksi terpotong di sekitar 1150 px, karena kolom Jenis hanya 112 px di bawah 1280 px. Data live berisi lebih dari 500 transaksi, jadi Transaksi diuji dengan sedikitnya 600 transaksi sintetis di database lokal: waktu muat, halaman, urutan, filter, dan pencarian.
- **Tambahan 2b (dari T8):** bila hasil lebih dari satu halaman, bilah bawah hanya menjumlahkan 50 baris yang dimuat tetapi terlihat seperti total semua hasil. Di kepala daftar yang baru, tampilkan total seluruh hasil dari server, atau jangan tampilkan totalnya.
- **Tambahan 3b (dari T8):** setelah panel detail yang dibuka dari pencarian ditutup, daftar hasil pencarian muncul lagi dan menutupi halaman. Fokus boleh kembali ke kotak pencarian, tetapi daftarnya tetap tertutup sampai pengguna mengetik atau menekannya.
- **Tambahan 5 dan 3b (dari 2a):** rail 76 px mengurangi lebar isi 12 px di bawah 1280 px. Akibatnya nama akun panjang di Aset (1024 px) dan catatan "Gaji bulanan" di Transaksi (768 px) terpotong sedikit lebih awal. Dibereskan saat kedua tabel dirancang ulang.
- Gerakan yang rumit (KPI bergulir, tema menyebar) dikerjakan di Tahap 12, setelah tata letak stabil.

## 14. Keputusan pemilik

| # | Hal | Keputusan |
|---|---|---|
| 1 | Struktur navigasi di bagian 5 | Setuju. Diganti 26 Des 2026: "Draft" menjadi modul Sinkron dengan submenu sendiri |
| 2 | Istilah di bagian 7 | Setuju |
| 3 | Hapus bilah status bawah | Setuju; angka Transaksi pindah ke kepala daftar |
| 4 | T1 dikerjakan lebih dulu | Setuju, sebagai perubahan terpisah |
| 5 | Fungsi saldo sesudah transaksi di `src/lib/finance/` | Setuju, sebagai fungsi baca saja: memakai `bigint`, memperhitungkan biaya, punya tes, dan tidak mengubah logika posting |
| 6 | T2–T6 terpisah dari redesign | Setuju, dengan urutan **T5, T7, T4, T2, T3, T6**; T7 harus selesai sebelum Tahap 4. Setiap tugas punya rencana dan persetujuan sendiri |
| 7 | Tur tidak terbuka otomatis | Setuju |

### Aturan tambahan
- Aturan T2, T4, dan T5 ada di bagian 9; aturan "Lewati" draft di bagian 10; uji wajib di bagian 13.
- Jangan memasang skill tambahan dulu.

### Aturan branch dan push
- Temuan non-tampilan (T16, T7, T4, T2, T3, T6) dikerjakan di `main`, lalu `main` digabung ke `redesign-ui`.
- Perubahan tampilan dikerjakan di `redesign-ui` dan digabung ke `main` setelah satu bagian selesai. Pemilik mengecek hasilnya di web live.
- Sebelum push: `npm run check`, `npm run build`, `npm run test:db:all`, dan `npm run test:layout` harus lolos. Jika ada yang gagal, jangan push. Jangan push pekerjaan setengah jadi, dan jangan force push.
- **Berhenti dan minta izin** bila perubahan memuat migrasi database, login/keamanan, API, atau perhitungan uang. Build Vercel menjalankan migrasi ke database produksi secara otomatis.
- Uji yang membuat data hanya di database lokal.
- Laporan memuat hash commit, hash rollback, hasil tes, dan paling banyak 5 hal untuk dicek di web live.

### Urutan kerja

Urutan terbaru (26 Des 2026): **2b-3a (selesai) → submenu ☰ dan lebar penuh (selesai) → Tahap 3a (form Catat satu layar, gambarnya disetujui dulu).** 2b-3b dan T16 ditunda pemilik; tugas sesudahnya butuh rencana yang disetujui dulu. T8, T11, T12, dan T13 sudah selesai.

1. T1 dan T5: selesai di `main`.
2. Tahap 1 (token warna, gerak, dan primitif bersama) di `redesign-ui`.
3. T7, T4, T2, T3, T6 sebagai tugas terpisah di `main`. T7 paling lambat sebelum Tahap 4.
