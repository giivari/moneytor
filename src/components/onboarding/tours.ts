export interface OnboardingStep {
  title: string;
  badge: string;
  description: string;
  points?: string[];
  tip?: string;
  targetSelector?: string;
}

export interface FeatureTourDefinition {
  key: string;
  featureName: string;
  steps: OnboardingStep[];
}

export const FEATURE_TOURS: Record<string, FeatureTourDefinition> = {
  home: {
    key: "home",
    featureName: "Beranda",
    steps: [
      {
        badge: "Posisi Keuangan",
        title: "Pantau Kekayaan Bersih & Dana Siap Pakai",
        description:
          "Strip KPI utama ini merangkum posisi uang nyata Anda secara real-time di seluruh rekening aktif dan investasi.",
        points: [
          "Kekayaan bersih = total aset kas & investasi dikurangi seluruh kewajiban kredit (termasuk cicilan bulan depan).",
          "Dana siap pakai = saldo akun belanja yang tersisa setelah menyisihkan cadangan aktif dan kewajiban 30 hari ke depan.",
          "Buka Rincian kalkulasi di submenu Beranda untuk melihat rumus pembentuk setiap angka.",
        ],
        tip: "Jika semua angka masih 0, buka menu Aset untuk mendaftarkan rekening bank atau dompet tunai pertama Anda.",
        targetSelector: "[data-tour='home-kpis'], .home-currencies, .home-empty",
      },
      {
        badge: "Navigasi Modul",
        title: "Akses Seluruh Modul Lewat Menu Utama",
        description:
          "Gunakan bilah navigasi ini untuk berpindah ke seluruh fitur moneytor. Menu yang sama tersedia di bagian bawah layar ponsel.",
        points: [
          "Sinkron berisi Draft email, Cocokkan saldo, dan Sumber email. Angkanya menunjukkan draft yang menunggu. Di ponsel, Aset dan modul lain ada di Lainnya.",
          "Menu Aset & Kredit memisahkan akun kas harian dari fasilitas kartu kredit, cicilan, dan piutang talangan.",
          "Menu Setelan menyimpan Katalog, Ekspor Data, Keamanan Passkey, dan Log Aktivitas.",
        ],
        targetSelector: "[data-tour='nav-rail'], [data-tour='nav-dock'], .app-rail, .app-dock",
      },
      {
        badge: "Grafik & Transaksi",
        title: "Arus Kas 6 Bulan & 6 Transaksi Terakhir",
        description:
          "Bagian ini menampilkan tren arus kas 6 bulan terakhir beserta 6 transaksi terbaru. Draft email yang menunggu juga muncul otomatis di panel samping.",
        points: [
          "Klik judul baris transaksi mana pun untuk membuka panel Rincian di sisi kanan tanpa meninggalkan Beranda.",
          "Jika muncul kartu Draft email (N), klik Tinjau untuk langsung mengonfirmasi draft dari Gmail.",
        ],
        targetSelector: "[data-tour='home-activity'], .home-main, .home-grid",
      },
      {
        badge: "Aksi Cepat",
        title: "Tombol '+ Catat' Selalu Tersedia",
        description:
          "Klik tombol Catat kapan saja untuk mencatat Pemasukan, Pengeluaran, Transfer, Pinjam, Bayar Kredit, Refund, atau Penyesuaian.",
        points: [
          "Mendukung Split Bill / talangan teman otomatis ke akun Piutang.",
          "Waktu transaksi bisa dipilih lewat kalender atau diketik manual secara langsung.",
        ],
        targetSelector: "[data-tour='quick-add'], .dock-add",
      },
    ],
  },

  transactions: {
    key: "transactions",
    featureName: "Transaksi",
    steps: [
      {
        badge: "Filter Transaksi",
        title: "Saring Transaksi Berdasarkan Akun, Jenis & Status",
        description:
          "Semua filter ada di satu baris di atas daftar; di ponsel, di balik tombol Filter.",
        points: [
          "Pilih Akun tertentu atau Jenis transaksi (Pengeluaran, Pemasukan, Transfer, Bayar kredit, Refund, Pinjam, Penyesuaian).",
          "Centang 'Tampilkan yang diubah dan dibatalkan' bila ingin menelusuri transaksi lama yang pernah dikoreksi atau dibatalkan.",
        ],
        targetSelector: "[data-tour='transactions-ribbon'], .mutasi-ribbon",
      },
      {
        badge: "Dua Mode Waktu & Ekspor",
        title: "Urutkan Berdasarkan Tanggal Transaksi, Waktu Input, atau Nominal",
        description:
          "Setiap transaksi menyimpan dua cap waktu sekaligus: waktu kejadian transaksi (manual) dan waktu asli dicatat oleh sistem (otomatis).",
        points: [
          "Pilih 'Urut: Tanggal transaksi' untuk urutan kalender transaksi, atau 'Urut: Waktu input' untuk melihat inputan terbaru ke sistem.",
          "Pilih 'Urut: Nominal di halaman ini' lalu tekan tombol Terbesar/Terkecil. Yang diurutkan hanya baris di halaman yang tampil.",
          "Klik Ekspor halaman ini untuk mengunduh baris yang tampil. Untuk semua transaksi, buka Setelan → Ekspor data.",
        ],
        targetSelector: "[data-tour='transactions-sort'], .mutasi-filter-button",
      },
      {
        badge: "Inspektor & Ruang Kerja",
        title: "Klik Baris untuk Rincian, Koreksi, Refund & Tampilan Lain",
        description:
          "Klik baris transaksi mana pun untuk membuka rinciannya, mengubahnya, mencatat refund, atau membatalkannya. Cap waktu 'Dicatat pada' ada di Rincian akuntansi.",
        points: [
          "Pindah ke Otomatisasi atau Impor lewat pilihan tampilan Transaksi. Draft email dan Cocokkan saldo ada di Sinkron.",
          "Ledger bersifat append-only: koreksi atau void selalu membuat catatan pembalik yang diaudit.",
        ],
        targetSelector: "[data-tour='transactions-table'], .mutasi-workspace",
      },
    ],
  },

  sync: {
    key: "sync",
    featureName: "Draft Email",
    steps: [
      {
        badge: "Draft Email Bank & Shopee",
        title: "Saring Provider & Tinjau Draft sebelum Dicatat",
        description:
          "Email notifikasi Livin' Mandiri, wondr by BNI, dan Shopee diubah menjadi Draft terlebih dahulu agar Anda bisa mengecek akun, kategori, dan nominalnya.",
        points: [
          "Email Shopee yang cocok waktu & nominalnya dengan pembayaran bank/QRIS akan otomatis digabung (auto-merge) agar tidak dobel.",
          "Gunakan tombol 'Tempel email' di samping judul bila ada email yang belum ditarik skrip Gmail.",
          "Klik Catat pada draft yang sudah lengkap, Lengkapi bila akun atau kategorinya kurang, atau Lewati bila tidak relevan.",
        ],
        targetSelector: ".sync-toolbar, .sync-workspace",
      },
      {
        badge: "Tampilan Sinkron",
        title: "Pindah ke Cocokkan Saldo atau Sumber Email",
        description:
          "Pilihan ini memuat semua tampilan di dalam Sinkron, dan setiap tampilan punya alamat sendiri.",
        points: [
          "Email yang dibaca dan skrip Gmail diatur di Sinkron → Sumber email.",
        ],
        targetSelector: "[data-tour='folder-nav']",
      },
    ],
  },

  "sync-balance": {
    key: "sync-balance",
    featureName: "Cocokkan Saldo",
    steps: [
      {
        badge: "Cocokkan Saldo",
        title: "Samakan Uang Tunai & Catat Biaya Admin",
        description:
          "Hitung uang yang sebenarnya ada, lalu catat selisihnya sekaligus sebagai pengeluaran harian atau penyesuaian.",
        points: [
          "Isi saldo yang sebenarnya di baris akunnya. Selisihnya dihitung otomatis dan akibatnya dijelaskan sebelum dicatat.",
          "Biaya admin yang sudah tercatat pada bulan itu tidak bisa dicatat lagi tanpa konfirmasi.",
        ],
        targetSelector: ".balance-list, .sync-page",
      },
    ],
  },

  "sync-sources": {
    key: "sync-sources",
    featureName: "Sumber Email",
    steps: [
      {
        badge: "Sumber Email",
        title: "Pasang Skrip Gmail & Petakan Rekening",
        description:
          "Salin skrip Google Apps Script agar email transaksi baru tertarik tiap 10 menit, lalu petakan akhiran rekening Anda.",
        points: [
          "Draft dari email ini muncul di Sinkron → Draft email.",
        ],
        tip: "Jangan lupa mengatur environment variable SYNC_INGEST_SECRET di Vercel dan Script Properties Apps Script agar sinkronisasi otomatis aktif.",
        targetSelector: ".sync-page",
      },
    ],
  },

  credit: {
    key: "credit",
    featureName: "Kredit",
    steps: [
      {
        badge: "Ringkasan Kewajiban & Piutang",
        title: "Pantau Sisa Limit, Tagihan Jatuh Tempo & Piutang",
        description:
          "Halaman ini memisahkan seluruh fasilitas kredit/PayLater, jadwal cicilan bulanan, dan akun piutang talangan dari saldo kas Anda.",
        points: [
          "Sisa seluruh utang mencakup total pemakaian kredit termasuk pokok cicilan bulan-bulan mendatang.",
          "Tagihan terdekat hanya menghitung porsi tagihan yang jatuh tempo dalam siklus berjalan (dipakai dalam rumus Dana siap pakai).",
          "Piutang terbuka melacak dana talangan (mis. dari Split Bill) yang belum dilunasi teman.",
        ],
        targetSelector: "[data-tour='credit-summary'], .credit-currencies, .credit-page .command-bar",
      },
      {
        badge: "Tambah & Bayar Tagihan",
        title: "Daftarkan Kartu Kredit / PayLater & Catat Pelunasan",
        description:
          "Klik 'Tambah Kredit / PayLater' untuk mencatat kartu baru beserta batas limit, tanggal cetak tagihan (cutoff), dan tanggal jatuh tempo.",
        points: [
          "Setiap kartu memiliki aksi 'Bayar tagihan' yang otomatis memakai akun kas sumber yang sesuai mata uangnya.",
          "Tampilan Cicilan dan Piutang memuat rincian cicilan per bulan dan tombol Terima Pelunasan piutang.",
        ],
        targetSelector: ".credit-page .page-heading-actions, [data-tour='folder-nav']",
      },
    ],
  },

  assets: {
    key: "assets",
    featureName: "Aset",
    steps: [
      {
        badge: "Langkah Awal",
        title: "Tambahkan Rekening Bank, E-Wallet, atau Kas Tunai",
        description:
          "Klik tombol 'Tambah akun' untuk mendaftarkan setiap kantong uang milik Anda beserta saldo awalnya.",
        points: [
          "Centang 'Dana likuid' & 'Dapat digunakan' untuk akun yang benar-benar siap dipakai belanja harian.",
          "Isi 4 digit akhiran rekening (aman/terpotong) agar Draft email bisa mencocokkan akun sumber secara otomatis.",
        ],
        tip: "Saldo rekening tidak pernah diedit sembarangan — semua perubahan berasal dari transaksi agar pembukuan tetap akurat.",
        targetSelector: "[data-tour='assets-add'], .finance-assets-page .page-heading-actions",
      },
      {
        badge: "Evaluasi & Koreksi",
        title: "Kelola Bunga/Biaya Admin, Koreksi Saldo Awal & Ekspor",
        description:
          "Klik baris rekening mana pun untuk membuka detail alur kasnya, mengubah informasi akun, mengoreksi saldo awal, atau mengunduh laporan Aset.",
        points: [
          "Tampilan Bunga & biaya membantu mencatat estimasi bunga tabungan serta biaya administrasi bulanan.",
          "Gunakan menu Ekspor Aset untuk mengunduh posisi rekening ke PDF, Excel (.xlsx), atau CSV.",
        ],
        targetSelector: "[data-tour='folder-nav'], .finance-assets-page .export-menu-trigger",
      },
    ],
  },

  investments: {
    key: "investments",
    featureName: "Investasi",
    steps: [
      {
        badge: "Alur 4 Tahap",
        title: "Susun Portofolio, Instrumen, Kepemilikan & Harga Pasar",
        description:
          "Pencatatan investasi dipisah dari rekening kas harian namun tetap terhitung ke total kekayaan bersih.",
        points: [
          "Buat Portofolio (sekuritas/aplikasi) → Tambah Instrumen (saham/reksa dana/emas/kripto) → Catat posisi awal atau Beli baru.",
          "Pembelian dari order yang belum settlement dapat dicatat lewat Order Pending lalu di-settle saat unit/harga final terbit.",
          "Perbarui Harga Pasar secara manual atau lewat sinkronisasi cron harga agar nilai pasar & unrealized P/L akurat.",
        ],
        targetSelector: ".investment-kpis, .investment-onboarding, .investment-holdings, .investment-page .command-bar",
      },
      {
        badge: "Transaksi & Laporan",
        title: "Catat Beli/Jual, Pending Order & Ekspor Portofolio",
        description:
          "Gunakan tombol tindakan di kanan atas untuk mencatat order baru dan mengunduh laporan kepemilikan ke PDF, Excel (.xlsx), atau CSV.",
        points: [
          "Order Jual Pending otomatis mengunci unit tersedia agar tidak terjadi oversell sebelum pencairan selesai.",
        ],
        targetSelector: ".investment-page .page-heading-actions",
      },
    ],
  },

  imports: {
    key: "imports",
    featureName: "Impor CSV / Excel",
    steps: [
      {
        badge: "Impor Transaksi",
        title: "Unggah e-Statement CSV atau Buku Kerja Excel (.xlsx)",
        description:
          "Unggah file transaksi lama, petakan kolom tanggal/nominal/keterangan, lalu sistem akan mendeteksi kandidat duplikat sebelum disimpan ke Transaksi.",
        points: [
          "Tanggal impor dibaca pada zona waktu WIB (Asia/Jakarta).",
          "Setiap impor yang selesai tercatat sebagai batch teraudit sehingga mudah ditelusuri.",
        ],
        targetSelector: ".import-section:first-of-type, .import-page .command-bar",
      },
      {
        badge: "Migrasi Rekening Massal",
        title: "Buat Rekening & Saldo Awal dari Sheet Excel",
        description:
          "Bagian kedua memungkinkan Anda mengimpor daftar rekening sekaligus beserta saldo pembukaannya dari sheet akun pada buku kerja Excel.",
        targetSelector: ".import-section:nth-of-type(2), .import-page",
      },
    ],
  },

  automation: {
    key: "automation",
    featureName: "Otomatisasi & Alokasi",
    steps: [
      {
        badge: "Jadwal Berulang",
        title: "Tagihan & Pemasukan Rutin Otomatis",
        description:
          "Buat aturan berulang (harian, mingguan, bulanan) untuk gaji, langganan, atau tagihan rutin.",
        points: [
          "Pilih mode otomatis penuh saat jatuh tempo atau mode konfirmasi manual jika nominal tagihan sering berubah.",
        ],
        targetSelector: ".main-content section:first-of-type, .command-bar",
      },
      {
        badge: "Aturan Alokasi",
        title: "Alokasi Otomatis Saat Pemasukan Masuk",
        description:
          "Siapkan aturan alokasi persentase atau nominal tetap yang otomatis terpicu saat transaksi pemasukan baru dicatat.",
        points: [
          "Seluruh eksekusi otomatisasi menuliskan sumber aturan pada catatan transaksi dan menyimpan review trail bila perlu penyesuaian.",
        ],
        targetSelector: ".automation-rules-section, .main-content",
      },
    ],
  },

  planning: {
    key: "planning",
    featureName: "Rencana",
    steps: [
      {
        badge: "Cakrawala & Dana Siap Pakai",
        title: "Simulasi Kewajiban 7 / 30 / 90 Hari",
        description:
          "Pilih rentang 7, 30, atau 90 hari untuk mengukur seberapa aman sisa kas yang bisa dibelanjakan setelah memperhitungkan cadangan dan tagihan jatuh tempo.",
        points: [
          "Definisi Dana siap pakai di Rencana identik dengan yang tampil di Beranda.",
        ],
        targetSelector: ".planning-horizon, .planning-position-grid, .planning-first-run, .planning-page .command-bar",
      },
      {
        badge: "4 Pilar Rencana",
        title: "Anggaran, Cadangan, Target Tabungan & Kewajiban",
        description:
          "Kelola batas anggaran belanja bulanan, dana cadangan darurat virtual, target menabung, serta daftar tagihan mendatang pada empat pilar rencana.",
        points: [
          "Gunakan menu Ekspor Rencana untuk mengunduh status anggaran, target, cadangan, dan kewajiban ke PDF, Excel, atau CSV.",
        ],
        targetSelector: "[data-tour='folder-nav'], .planning-sections, .planning-page .export-menu-trigger",
      },
    ],
  },

  insights: {
    key: "insights",
    featureName: "Analitik",
    steps: [
      {
        badge: "Filter Periode & Granularitas",
        title: "Pilih Rentang Waktu, Mata Uang & Resolusi Grafik",
        description:
          "Toolbar analitik memperbarui laporan secara otomatis tanpa perlu menekan tombol terapkan.",
        points: [
          "Pilih preset cepat (1 Minggu s.d. 5 Tahun), rentang tanggal kustom, atau tren bulanan.",
          "Ubah kelompok waktu (Per Hari / Minggu / Bulan / Tahun) serta mata uang analisis bila memiliki lebih dari satu mata uang.",
        ],
        targetSelector: ".insight-toolbar, .insight-workspace",
      },
      {
        badge: "Submenu Analitik",
        title: "Ringkasan, Arus kas, dan Rincian",
        description:
          "Gunakan tiga pilihan di submenu Analitik untuk memantau metrik kesehatan finansial, grafik arus kas penuh, dan komposisi donat belanja per kategori maupun rekening.",
        points: [
          "Refund otomatis mengurangi belanja bersih kategori asal, sementara transfer antar-rekening tetap terpisah dari pengeluaran.",
          "Seluruh nominal mendukung mode privasi (ikon mata di header).",
        ],
        targetSelector: "[data-tour='folder-nav'], .insight-workspace",
      },
    ],
  },

  settings: {
    key: "settings",
    featureName: "Setelan",
    steps: [
      {
        badge: "Katalog & Data",
        title: "Kelola Katalog, Kategori & Ekspor/Cadangan",
        description:
          "Kelompok Katalog memuat kategori, biaya tambahan, penyedia bank/e-wallet, dan pilihan lain. Kelompok Data memuat Ekspor data dan Log aktivitas.",
        points: [
          "Kategori bawaan terkunci agar laporan konsisten, tetapi Anda bebas menambah sub-kategori baru, alias pencarian, atau menonaktifkan yang tidak terpakai.",
        ],
        targetSelector: ".settings-list section:first-of-type, .folder-panel .folder-group:nth-of-type(2)",
      },
      {
        badge: "Keamanan",
        title: "Passkey, Kode Pemulihan & Sesi",
        description:
          "Kelompok Keamanan memuat Passkey untuk masuk, kode pemulihan darurat, dan sesi browser yang aktif.",
        points: [
          "Log aktivitas di kelompok Data merekam seluruh jejak aksi di aplikasi (transaksi, sinkronisasi email, impor/ekspor, dan keamanan) secara kronologis.",
        ],
        targetSelector: ".settings-list section:last-of-type, .folder-panel .folder-group:last-of-type",
      },
    ],
  },

  "settings-data": {
    key: "settings-data",
    featureName: "Ekspor Data",
    steps: [
      {
        badge: "Ekspor Per Modul",
        title: "Unduh PDF e-Statement, Excel (.xlsx), atau CSV",
        description:
          "Setiap kartu menyediakan unduhan langsung per modul (Transaksi, Aset, Investasi, dan Rencana) dalam 3 format.",
        points: [
          "Seluruh angka uang terformat aman dan sel CSV terlindung dari formula injection.",
        ],
        targetSelector: ".export-datasets-grid",
      },
      {
        badge: "Snapshot JSON",
        title: "Unduh Snapshot JSON",
        description:
          "Kartu di bagian bawah mengunduh transaksi, akun, investasi, dan rencana Anda. Aturan otomatisasi, sumber email, dan jadwal cicilan belum ikut.",
        targetSelector: ".import-section:nth-of-type(2), .data-tools-page",
      },
    ],
  },

  "settings-catalogs": {
    key: "settings-catalogs",
    featureName: "Katalog Keuangan",
    steps: [
      {
        badge: "Kustomisasi Katalog",
        title: "Tambah Anak Kategori, Alias & Arsipkan Item",
        description:
          "Tambahkan item katalog baru atau kelola entri bawaan tanpa pernah memutus riwayat transaksi lama.",
        points: [
          "Untuk kategori transaksi, Anda juga bisa mengatur sifat pengeluaran/pemasukan (wajib, fleksibel, dll.) untuk memperkaya analitik.",
        ],
        targetSelector: ".settings-page .surface, .settings-detail-surface, .settings-page",
      },
    ],
  },

  "settings-security": {
    key: "settings-security",
    featureName: "Keamanan & Akses",
    steps: [
      {
        badge: "Proteksi Pemilik",
        title: "Kelola Passkey, 8 Kode Pemulihan & Sesi Aktif",
        description:
          "moneytor hanya memiliki satu pemilik sah yang dilindungi WebAuthn Passkey dan sesi HTTP-only terenkripsi.",
        points: [
          "Daftarkan minimal 2 Passkey (mis. laptop dan ponsel) serta simpan kode pemulihan di pengelola sandi yang aman.",
          "Gunakan halaman Sesi untuk mencabut akses browser lain bila login di perangkat baru.",
        ],
        targetSelector: ".settings-page .surface, .settings-security-detail, .settings-page",
      },
    ],
  },

  "settings-activity-log": {
    key: "settings-activity-log",
    featureName: "Log Aktivitas",
    steps: [
      {
        badge: "Ringkasan Audit",
        title: "Pantau Total Aktivitas & Modul Aktif 24 Jam Terakhir",
        description:
          "Ringkasan atas menunjukkan jumlah seluruh kejadian yang tercatat, aktivitas 24 jam terakhir, dan banyaknya modul yang aktif.",
        points: [
          "Tabel audit bersifat append-only di database: riwayat yang sudah terekam tidak bisa diubah ataupun dihapus.",
        ],
        targetSelector: "[data-tour='audit-summary'], .audit-summary-card, .audit-workspace",
      },
      {
        badge: "Cari, Filter & Ekspor",
        title: "Saring per Modul, Aktor (Pemilik / Webhook / Cron) & Urutan",
        description:
          "Gunakan toolbar ini untuk mencari ID entitas, kata kunci ringkasan, menyaring modul atau aktor pemicu, dan mengunduh CSV.",
        points: [
          "Filter Aktor membedakan aksi manual Anda (Pemilik), tarikan otomatis Gmail (Webhook Gmail), dan pembaruan harga pasar terjadwal (Cron Terjadwal).",
        ],
        targetSelector: "[data-tour='audit-toolbar'], .audit-toolbar",
      },
      {
        badge: "Jejak & Metadata Aman",
        title: "Klik 'Rincian metadata' pada Tiap Baris Log",
        description:
          "Setiap entri menampilkan cap waktu WIB hingga detik, lencana modul, nama aksi, ID referensi, serta metadata teknis yang sudah disanitasi.",
        points: [
          "Rahasia seperti token, sesi, kode pemulihan, dan isi teks email mentah selalu disaring otomatis agar tidak pernah masuk ke log.",
        ],
        targetSelector: "[data-tour='audit-timeline'], .audit-panel",
      },
    ],
  },
};

export function resolveFeatureTour(pathname: string): FeatureTourDefinition | null {
  if (pathname === "/") return FEATURE_TOURS.home;
  if (pathname.startsWith("/transactions/sync")) return FEATURE_TOURS.sync;
  if (pathname.startsWith("/transactions/balance")) return FEATURE_TOURS["sync-balance"];
  if (pathname.startsWith("/settings/sync")) return FEATURE_TOURS["sync-sources"];
  if (pathname.startsWith("/transactions/imports")) return FEATURE_TOURS.imports;
  if (pathname.startsWith("/transactions/automation")) return FEATURE_TOURS.automation;
  if (pathname === "/transactions") return FEATURE_TOURS.transactions;
  if (pathname.startsWith("/credit")) return FEATURE_TOURS.credit;
  if (pathname === "/assets") return FEATURE_TOURS.assets;
  if (pathname.startsWith("/assets/investments")) return FEATURE_TOURS.investments;
  if (pathname.startsWith("/planning")) return FEATURE_TOURS.planning;
  if (pathname.startsWith("/insights")) return FEATURE_TOURS.insights;
  if (pathname.startsWith("/settings/activity-log")) return FEATURE_TOURS["settings-activity-log"];
  if (pathname.startsWith("/settings/data")) return FEATURE_TOURS["settings-data"];
  if (pathname.startsWith("/settings/catalogs")) return FEATURE_TOURS["settings-catalogs"];
  if (pathname.startsWith("/settings/security")) return FEATURE_TOURS["settings-security"];
  if (pathname === "/settings") return FEATURE_TOURS.settings;
  return null;
}
