# Tahap 2b-3: Konsistensi

Status: **rencana sudah disetujui pemilik (26 Desember 2026).** Mulai dari 2b-3a.

Dokumen ini berdiri sendiri. Jika isinya bertentangan dengan `UI-REDESIGN.md` atau `UI-REDESIGN-AUDIT.md`, **dokumen ini yang berlaku**, terutama soal navigasi "Draft" dan bentuk halaman Setelan.

## 1. Keadaan sekarang

- **Live di `main`:** `afa8e86` (Tahap 2b-2). Rollback: `3d29a83`.
- **Sudah selesai:** Tahap 0, 1, 2a, 2b-1, 2b-2, serta T1, T5, T8, T9, T11, T12, T13.
- **Setelah 2b-3:** T16, lalu Tahap 3a (form Catat satu layar). Temuan lain ada di audit bagian 9.
- **Web live:** https://moneytor-sigma.vercel.app. Berisi data keuangan asli.

Keluhan pemilik yang harus diselesaikan tahap ini:
1. Draft dan Transaksi berbagi submenu yang sama.
2. Menu Setelan berantakan.
3. Tampilan antarhalaman tidak senada dan tidak konsisten.

Hasil ukur setelah 2b-2:

| Yang diukur | Sekarang | Target |
|---|---|---|
| Posisi y judul, 768 px ke atas | 64, 108, 116, 120, 124, 128, 160 | satu angka |
| Posisi y judul, 390 px | 56, 61, 140 | satu angka |
| Gaya judul | tebal 600, tetapi 700 di Buat otomatisasi | 20 px/600, ponsel 16 px/600 |
| Posisi y baris pilihan, 1150 px | 98 sampai 231 | satu angka |
| Tepi kiri isi | sudah sama: 296 px dengan panel, 96 px tanpa panel | dijaga tes |

## 2. Aturan kerja

1. Pemilik mengecek hasil di **web live**, bukan di lokal. Anda boleh commit dan push ke `main` setelah satu bagian selesai dan lolos.
2. Sebelum push: `npm run check`, `npm run build`, `npm run test:db:all`, dan `npm run test:layout` (setelah dibuat) harus lolos. Jika ada yang gagal, jangan push.
3. Kerjakan tampilan di `redesign-ui`, gabungkan ke `main` setelah selesai. Jangan push pekerjaan setengah jadi. Jangan force push.
4. **Berhenti dan minta izin** jika perubahan memuat migrasi database, login/keamanan, API, atau perhitungan uang. Build Vercel menjalankan migrasi ke database produksi secara otomatis.
5. Semua uji yang membuat data dilakukan di database lokal. Jangan membuat data uji di produksi. Pastikan `DATABASE_URL` tidak mengarah ke Neon.
6. Tes nominal, kontras, token, dan privasi tidak boleh dilonggarkan. Jika tes tampilan lama diubah, sebutkan tes mana dan alasannya.
7. Halaman baru yang menampilkan nominal wajib memakai tanda siap mode privasi (`PageReady`).
8. Setiap laporan memuat: hash commit, hash rollback, hasil tes, dan paling banyak 5 hal untuk dicek di web live.
9. Tahap dan tugas berikutnya tetap butuh rencana yang disetujui sebelum kodenya diubah.

## 3. Pembagian

- **2b-3a:** bagian A, B, C, F, G. Push, lalu berhenti dan laporkan.
- **2b-3b:** bagian D dan E. Mulai hanya setelah pemilik membalas "2b-3a aman".

## 4. Sketsa

**Laptop, 1280 px ke atas**
```
┌──────┬───────────────┬──────────────────────────────────────────────┐
│Berand│ Sinkron     « │ Draft email         [Tempel email] [■ Catat] │ ← judul, y tetap
│Transa│ ▌Draft email 2├──────────────────────────────────────────────┤
│Sinkr²│  Cocokkan sald│ (Semua 2) (Livin' 1) (wondr 1)               │
│Aset  │  Sumber email │ ▒PERTAMINA   Mandiri ▾  Rp200.000  [Catat]▒  │ ← terpilih: latar aksen
│ ...  │               │  TOKO SERBA  Pilih ▾    Rp412.500  [Catat]   │
│Setela│               │                                              │
└──────┴───────────────┴──────────────────────────────────────────────┘
■ = satu-satunya tombol gelap
```

**Setelan, 1280 px ke atas** (`/settings` langsung menampilkan Kategori)
```
│ Setelan           « │ Kategori                            [■ Catat] │
│ KATALOG             ├───────────────────────────────────────────────┤
│ ▌Kategori           │ (Semua) (Pengeluaran) (Pemasukan)             │
│  Biaya tambahan     │  Asuransi & proteksi ...                      │
│  Jenis aset         │                                               │
│  Grup aset          │                                               │
│  Penyedia           │                                               │
│  Jaringan kartu     │                                               │
│  Jenis instrumen    │                                               │
│ DATA                │                                               │
│  Ekspor data        │                                               │
│  Log aktivitas      │                                               │
│ KEAMANAN            │                                               │
│  Passkey            │                                               │
│  Kode pemulihan     │                                               │
│  Sesi               │                                               │
```
Judul kelompok di panel ini satu-satunya tempat huruf kapital boleh dipakai.

**Tablet, 768 px**
```
│    │ Transaksi                  [⋯] [■ Catat]  │ ← y tetap
│rail│ Semua   Otomatisasi   Impor               │ ← y tetap
│    │ ringkasan angka                           │
│    │ [Saring] [Urutkan: Terbaru]               │
│    │ Makan malam                    −Rp312.000 │
│    │ 24 Des 10.12 · BCA · Makanan  Pengeluaran │
```

**Ponsel, 390 px**
```
┌───────────────────────┐ ┌───────────────────────┐ ┌───────────────────────┐
│ Transaksi         ⋯   │ │ Setelan               │ │ Kategori              │
│ Semua Otomatis. Impor │ │ KATALOG               │ │ ‹ Setelan             │
│ [Saring 1] [Urutkan]  │ │  Kategori           › │ │ (Semua)(Keluar)(Masuk)│
│ Makan malam  −312.000 │ │  Biaya tambahan     › │ │  Asuransi & proteksi  │
├───────────────────────┤ │ DATA                  │ │                       │
│Beranda Transaksi [■]  │ │  Ekspor data        › │ │                       │
│      Sinkron² Lainnya │ │ KEAMANAN ...          │ │                       │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘
```

## 5. Bagian A: navigasi (2b-3a)

1. Setiap modul punya submenu sendiri. **Tidak ada tampilan yang muncul di dua modul.**
   - **Transaksi:** Semua, Otomatisasi, Impor
   - **Sinkron:** Draft email (dengan jumlah), Cocokkan saldo, Sumber email
2. Rail: "Draft" menjadi "Sinkron". Jumlah draft hanya tampil di Sinkron (rail, panel, dock), tidak lagi di Transaksi.
3. Dock ponsel: Beranda, Transaksi, Catat, Sinkron, Lainnya. Aset pindah ke Lainnya.
4. Semua alamat tetap. `/transactions/balance` dan `/settings/sync` ditandai sebagai milik Sinkron. Tur dan tesnya disesuaikan.

## 6. Bagian B: Setelan (2b-3a)

5. Panel memuat semua pilihan berkelompok seperti di sketsa. "Semua setelan" dihapus.
6. Di 1280 px ke atas dengan panel terbuka, `/settings` menampilkan Kategori.
7. Di bawah 1280 px atau saat panel dilipat, `/settings` menjadi daftar berkelompok. Jangan memakai baris geser. Setiap halaman Setelan punya satu tautan kembali "‹ Setelan" di posisi baris pilihan.
8. Setiap katalog menandai pilihannya sendiri di panel. Judul halaman sama dengan nama di panel, misalnya "Penyedia", bukan "Penyedia keuangan".
9. `/settings` memuat Kategori dan daftar sekaligus. Pastikan hanya satu `h1` yang aktif, tidak ada `id` ganda, dan bagian tersembunyi tidak bisa difokus atau dibaca pembaca layar. Ukur waktu muatnya di ponsel. Jika lebih lambat, jangan memuat sekitar 280 kontrol Kategori di sana.

## 7. Bagian C: satu kepala halaman (2b-3a)

10. **Satu komponen** untuk semua halaman, termasuk Buat dan Ubah otomatisasi. Posisi, ukuran, tebal huruf, latar, dan garis bawahnya sama.
11. Judul berada di baris perintah sebelah kiri. "Catat" di kanan. Baris pilihan tepat di bawahnya, lalu ringkasan angka. Isi ringkasan tidak boleh menggeser posisi apa pun.
12. **"Catat" selalu gelap dan selalu di posisi yang sama**, di laptop maupun di dock ponsel. Tombol lain di halaman menjadi sekunder. Pengecualian hanya layar yang sedang mengisi form penuh: penyusun otomatisasi dan Impor yang sudah berisi file.
13. Judul panjang seperti "Buat otomatisasi" tidak boleh turun baris atau menggeser tombol di 390 px.
14. Hapus eyebrow kapital di semua halaman, card, dan dialog. Jika memuat informasi, jadikan keterangan biasa.
15. Hapus deskripsi yang mengulang judul: Draft email, Cocokkan saldo, Sumber email, Analitik, dan sejenisnya. Tanggal di Beranda tetap.

## 8. Bagian G: perbaikan label dari 2b-2 (2b-3a)

16. Di Transaksi, Masuk, Keluar, dan Selisih diberi keterangan **"Sepanjang waktu"**, terpisah jelas dari "Belanja bulan ini".
17. "Biaya admin" menjadi **"termasuk biaya tambahan Rp…"** yang menempel pada Keluar, dan disembunyikan jika nol. `feeMinor` menjumlahkan semua charge dan sudah masuk `outMinor`.
18. Jika ada lebih dari satu mata uang, sebutkan mata uang yang dihitung. Jangan dijumlahkan.
19. Keterangan pada Selisih: hanya pemasukan dikurangi pengeluaran, bukan perubahan saldo.
20. Aset: "6 akun", bukan "6 rekening". Tombolnya "Tambah akun".
21. Gabungkan ringkasan di samping judul dan baris total menjadi satu bagian.
22. Aturan saat menyaring tetap seperti 2b-2: total uang tidak ditampilkan. Jika filter akun atau koreksi/void aktif, tampilkan jumlah baris "di halaman ini".

## 9. Bagian F: tes layout (2b-3a)

23. Perintah baru `npm run test:layout`, memakai Chrome yang sudah terpasang, tanpa pustaka baru. Dijalankan di lokal sebelum setiap push, bukan di CI.
24. Mengukur semua tampilan di 390, 768, 1150, 1366, 1536, 1920, dan 2560 px, dengan panel terbuka dan terlipat, tema terang dan gelap.
25. Gagal jika:
    - posisi judul, tepi kiri isi, baris pilihan, tombol "Catat", atau tombol "⋯" berbeda antarhalaman di lebar yang sama (jarak dari navigasi, bukan posisi mutlak, untuk halaman tanpa panel);
    - ada lebih dari satu tombol gelap, kecuali pengecualian nomor 12;
    - ada ruang kosong untuk panel yang tidak ada;
    - ada scroll horizontal;
    - satu tampilan terdaftar di dua modul.
26. Laporan menyertakan lembar tangkapan **semua halaman berdampingan**, sebelum dan sesudah, di 1536 dan 390 px.

## 10. Bagian D: komponen (2b-3b)

27. Tombol "Catat" di baris draft selalu sekunder. Draft terpilih ditandai latar aksen lembut, bukan tombol gelap. Draft pertama terpilih saat halaman dibuka; klik atau fokus memindahkannya.
28. Tombol PDF, Excel, dan CSV memakai gaya sekunder biasa.
29. Merah dan hijau hanya untuk makna uang, dengan dua pengecualian: tindakan yang menghapus atau mencabut tetap merah, dan **"Lewat jatuh tempo" tetap merah**. "Aktif" dan "Lunas" netral. "Segera jatuh tempo" kuning.
30. Kapital hanya di huruf pertama: "Log aktivitas", "Tambah akun", "Simpan pemetaan".
31. Satu gaya untuk setiap jenis komponen:

| Jenis | Yang ada sekarang | Dipertahankan |
|---|---|---|
| Pilihan tersaring | 7: chip (Draft, Otomatisasi), segmen (form), pil periode (Analitik), tombol lingkup (Kategori), dropdown Transaksi, dropdown Log aktivitas, dropdown daftar | **Chip** untuk pilihan sedikit, **dropdown daftar** untuk pilihan banyak. Segmen hanya untuk isian form |
| Badge | 17: `ui-chip`, `u-pill`, `count-pill`, `mutasi-badge`, `mutasi-inline-cat-pill`, `automation-status`, `audit-domain-badge`, `audit-actor-pill`, `inv-pct-pill`, `inv-ticker-badge`, `inv-unpriced-tag`, `assets-term-pill`, `insight-live-pill`, `export-dataset-tag`, dan 3 pil katalog | **`ui-chip`** |
| Card | 16: `ui-card`, `surface`, `insight-panel`, 2 card Analitik, `inspector-card`, 2 card Aset, `inv-master-card`, `audit-summary-card`, `export-dataset-card`, `settings-detail-surface`, `security-panel`, `credit-card`, `import-mapping-card`, `sync-draft-card` | **`ui-card`**. Draft menjadi baris daftar di dalam satu card |
| Tabel | 6: Transaksi, Investasi, Log, Bunga & biaya, Otomatisasi, Analitik | **Gaya tabel Transaksi**, dengan judul kolom huruf biasa |
| Keadaan kosong | 9: `ui-empty`, `finance-empty`, `finance-empty-inline`, `audit-empty`, `planning-empty`, `assets-group-empty`, `asset-detail-empty`, `mutasi-empty-state`, `settings-catalog-empty` | **`ui-empty`**: judul, satu kalimat, satu aksi |
| Pengurutan | 3: tombol + dropdown (Transaksi), dropdown (daftar lain), tombol (Log) | **Dropdown "Urutkan"** |

## 11. Bagian E: ponsel dan tablet (2b-3b)

32. Transaksi: satu tombol "Saring" (akun, jenis, koreksi/void, dengan jumlah saringan aktif) dan satu "Urutkan".
33. Tab Analitik menjadi Ringkasan, Arus kas, dan Rincian di semua lebar.
34. Transaksi memakai baris dua lapis di bawah 1024 px. Jam, jenis, dan catatan tidak boleh terpotong.
35. Di 390 px: tombol "Ubah NAB" di Investasi masih bergaya bawaan browser, dan nama piutang di Kredit terpotong per huruf. Perbaiki keduanya.

## 12. Batas

Tidak menyentuh database, `src/lib/domain/`, API, login, atau perhitungan uang. Tidak ada fitur atau alamat yang hilang.
