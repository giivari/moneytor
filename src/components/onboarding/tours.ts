export interface OnboardingStep {
  title: string;
  badge: string;
  description: string;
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
        badge: "Selamat Datang",
        title: "Kenali Posisi Keuangan Anda dalam Sekejap",
        description:
          "Beranda merangkum posisi uang Anda saat ini: Kekayaan bersih, Dana siap pakai setelah cadangan dan kewajiban 30 hari, tagihan kredit terdekat, serta piutang yang belum kembali. Tab Rincian kalkulasi menunjukkan asal setiap angka.",
        tip: "Jika baru pertama kali memakai moneytor (data masih 0), mulailah dengan membuat rekening atau dompet pertama di menu Aset.",
        targetSelector: ".home-kpi-carousel, .ui-kpis, .home-empty",
      },
      {
        badge: "Navigasi Utama",
        title: "Berpindah Antar-Modul dengan Cepat",
        description:
          "Gunakan bilah navigasi ini untuk membuka Mutasi, Aset, Kredit & Talangan, Investasi, Rencana (anggaran, cadangan & tagihan), Analitik, serta Pengaturan (ekspor & keamanan).",
        targetSelector: ".app-rail, .app-dock",
      },
      {
        badge: "Tombol Aksi Cepat",
        title: "Tombol 'Catat' dari Mana Saja",
        description:
          "Tombol ini selalu tersedia di setiap halaman. Klik kapan saja untuk langsung mencatat Pengeluaran, Pemasukan, atau Transfer antar-rekening lengkap dengan rincian biaya admin/pajak.",
        targetSelector: ".header-actions .button-primary, .dock-add",
      },
    ],
  },
  assets: {
    key: "assets",
    featureName: "Aset & Rekening (Assets)",
    steps: [
      {
        badge: "Langkah Pertama",
        title: "Tombol '+ Tambah aset' untuk Rekening & Kas",
        description:
          "Klik tombol 'Tambah aset' untuk mendaftarkan rekening bank, dompet digital (e-wallet), atau uang tunai beserta Saldo Awal-nya. Centang 'Dana likuid' dan 'Dapat digunakan' bila saldo akun tersebut bisa dipakai belanja harian.",
        tip: "Saldo rekening tidak diubah manual, melainkan otomatis bertambah/berkurang mengikuti transaksi yang Anda catat.",
        targetSelector: ".finance-assets-page .page-heading-actions .button-primary, .finance-empty .button-primary",
      },
      {
        badge: "Portofolio Investasi",
        title: "Kartu Ringkasan & Akses ke Halaman Investasi",
        description:
          "Di bagian ini Anda dapat memantau total nilai aset per mata uang dan menekan tautan menuju modul Investasi untuk mengelola saham, reksa dana, emas, maupun aset kripto secara terpisah dari kas harian.",
        targetSelector: "a[href='/assets/investments'], .asset-overview-grid",
      },
      {
        badge: "Rekonsiliasi & Laporan",
        title: "Koreksi Saldo Awal & Tombol 'Ekspor Aset'",
        description:
          "Setiap rekening yang terdaftar memiliki tombol 'Koreksi saldo awal' (untuk memperbaiki saldo pembukaan tanpa merusak riwayat transaksi) serta tombol 'Ekspor Aset' untuk mengunduh laporan PDF, Excel (.xlsx), atau CSV.",
        targetSelector: ".finance-assets-page .export-menu-trigger, .finance-assets-page .page-heading-actions",
      },
    ],
  },
  investments: {
    key: "investments",
    featureName: "Portofolio Investasi",
    steps: [
      {
        badge: "Alur 4 Tahap",
        title: "Susun Portofolio, Instrumen & Kepemilikan",
        description:
          "Pencatatan investasi dibagi menjadi 4 langkah terstruktur: (1) Buat Portofolio/Sekuritas, (2) Tambah Instrumen (saham/reksa dana/kripto), (3) Catat Kepemilikan ('Sudah saya miliki' untuk aset lama atau 'Beli baru' yang memotong kas), lalu (4) Masukkan Harga Pasar.",
        targetSelector: ".investment-onboarding, .investment-holdings, .investment-page .page-heading",
      },
      {
        badge: "Transaksi & Laporan",
        title: "Catat Beli/Jual, Harga Pasar & Ekspor Portofolio",
        description:
          "Gunakan tombol di bagian atas untuk mencatat transaksi beli/jual berikutnya atau klik 'Ekspor Portofolio' untuk mengunduh rincian unit kepemilikan, rata-rata harga beli, dan laba/rugi (P/L) ke PDF, Excel, atau CSV.",
        targetSelector: ".investment-page .page-heading-actions",
      },
    ],
  },
  transactions: {
    key: "transactions",
    featureName: "Transaksi & Mutasi",
    steps: [
      {
        badge: "Buku Besar",
        title: "Filter Riwayat, Rincian Biaya & Jejak Koreksi",
        description:
          "Daftar ini menampilkan seluruh mutasi Pemasukan, Pengeluaran, dan Transfer. Klik baris transaksi mana pun untuk melihat rincian biaya admin/pajak, melakukan 'Koreksi' nominal, atau 'Batalkan transaksi' (Void) dengan jejak audit yang tetap tersimpan.",
        targetSelector: ".list-toolbar, .summary-strip",
      },
      {
        badge: "Migrasi Cepat",
        title: "Tombol 'Impor CSV/Excel' untuk Mutasi Massal",
        description:
          "Punya riwayat transaksi dari e-statement bank atau catatan Excel lama? Klik tombol 'Impor CSV/Excel' ini untuk mengunggah file, memetakan kolom secara interaktif, dan mendeteksi transaksi ganda secara otomatis.",
        targetSelector: ".transactions-import-trigger",
      },
      {
        badge: "Otomatisasi & e-Statement",
        title: "Tautan 'Otomatisasi' & Tombol 'Ekspor Mutasi'",
        description:
          "Klik 'Otomatisasi' untuk membuat jadwal tagihan/pemasukan berulang serta aturan alokasi otomatis, atau gunakan tombol 'Ekspor Mutasi' untuk mengunduh e-Statement PDF, Excel (.xlsx), maupun CSV.",
        targetSelector: ".automation-entry, .export-menu-trigger",
      },
    ],
  },
  imports: {
    key: "imports",
    featureName: "Impor CSV / Excel & Migrasi Akun",
    steps: [
      {
        badge: "Impor Transaksi",
        title: "Unggah File CSV atau Excel (.xlsx)",
        description:
          "Pilih file mutasi CSV atau buku kerja Excel Anda. Sistem akan menampilkan pratinjau baris, membantu mencocokkan nama rekening & kategori, serta menandai kandidat duplikat sebelum disimpan ke buku besar.",
        targetSelector: ".import-section:first-of-type, .import-page .page-heading",
      },
      {
        badge: "Migrasi Rekening",
        title: "Impor Daftar Rekening & Saldo Awal Sekaligus",
        description:
          "Bagian kedua di bawah memungkinkan Anda mengunggah lembar daftar akun ('Accounts' sheet) dari buku kerja Excel untuk membuat rekening beserta saldo awalnya secara massal.",
        targetSelector: ".import-section:nth-of-type(2), .import-page",
      },
    ],
  },
  automation: {
    key: "automation",
    featureName: "Otomatisasi & Alokasi",
    steps: [
      {
        badge: "Jadwal Rutin",
        title: "Transaksi Terjadwal (Recurring Rules)",
        description:
          "Buat aturan jadwal harian, mingguan, atau bulanan untuk tagihan rutin maupun gaji. Anda bisa memilih mode 'Catat otomatis saat jatuh tempo' atau 'Konfirmasi sebelum mencatat' agar nominalnya bisa disesuaikan dulu.",
        targetSelector: ".main-content section:first-of-type, .page-heading",
      },
      {
        badge: "Alokasi Pintar",
        title: "Aturan Alokasi Otomatis Saat Ada Pemasukan",
        description:
          "Di bagian aturan alokasi, Anda dapat mengatur tindakan otomatis (misalnya menyisihkan persentase tertentu dari pemasukan) setiap kali transaksi pemasukan baru tercatat.",
        targetSelector: ".automation-rules-section, .main-content",
      },
    ],
  },
  planning: {
    key: "planning",
    featureName: "Perencanaan Keuangan (Planning)",
    steps: [
      {
        badge: "Simulasi Posisi",
        title: "Jangka Waktu Kewajiban (7 / 30 / 90 Hari)",
        description:
          "Pilih jangka waktu 7, 30, atau 90 hari untuk melihat berapa dana yang benar-benar siap digunakan setelah dikurangi dana cadangan aktif dan kewajiban tagihan yang akan jatuh tempo.",
        targetSelector: ".planning-horizon, .planning-position-grid, .planning-first-run",
      },
      {
        badge: "4 Pilar Rencana",
        title: "Anggaran, Target Tabungan, Cadangan & Kewajiban",
        description:
          "Gunakan tombol pembuatan rencana untuk mengatur: (1) Batas pengeluaran bulanan, (2) Target tabungan, (3) Dana cadangan (menyisihkan uang secara virtual tanpa memindah rekening), dan (4) Kewajiban/tagihan.",
        targetSelector: ".planning-first-actions, .planning-sections",
      },
      {
        badge: "Ekspor Rencana",
        title: "Tombol 'Ekspor Rencana'",
        description:
          "Unduh seluruh daftar batas anggaran, progres target, dana cadangan, dan jadwal kewajiban Anda ke dokumen PDF, Excel (.xlsx), atau CSV.",
        targetSelector: ".planning-page .export-menu-trigger, .planning-page .page-heading-actions",
      },
    ],
  },
  insights: {
    key: "insights",
    featureName: "Analitik Keuangan (Insights)",
    steps: [
      {
        badge: "Filter Periode",
        title: "Pilih Rentang Waktu & Mata Uang Analisis",
        description:
          "Klik panel periode laporan ini untuk memilih Bulan ini, Bulan lalu, Tahun ini, Tren bulanan (hingga 36 bulan), atau Rentang tanggal kustom, lalu tekan 'Terapkan'.",
        targetSelector: ".insight-filter-disclosure, .insight-workspace",
      },
      {
        badge: "Evaluasi Arus Kas",
        title: "Perbandingan Periode, Komposisi Kategori & Biaya",
        description:
          "Pantau kenaikan/penurunan pemasukan dan belanja dibanding periode sebelumnya, distribusi pengeluaran per kategori & rekening, total biaya admin/pajak, serta arus kas investasi.",
        targetSelector: ".insight-workspace, .main-content",
      },
    ],
  },
  settings: {
    key: "settings",
    featureName: "Pengaturan & Katalog (Settings)",
    steps: [
      {
        badge: "Katalog Keuangan",
        title: "Kelola Kategori, Mata Uang & Preset Penyedia",
        description:
          "Di bagian Keuangan, Anda dapat menambah atau mengurutkan kategori pemasukan/pengeluaran, jenis biaya tambahan, mata uang, grup aset, jaringan pembayaran (QRIS, BI-FAST, Visa), hingga preset bank & e-wallet.",
        targetSelector: ".settings-nav-section:first-of-type",
      },
      {
        badge: "Pusat Ekspor",
        title: "Menu 'Ekspor & cadangan data'",
        description:
          "Buka menu ini untuk mengakses Pusat Ekspor lengkap: unduh e-Statement PDF, Excel (.xlsx), CSV untuk setiap modul, atau simpan Snapshot JSON penuh sebagai cadangan (backup) seluruh database Anda.",
        targetSelector: "a[href='/settings/data']",
      },
      {
        badge: "Keamanan Pemilik",
        title: "Passkeys, Kode Pemulihan & Sesi Aktif",
        description:
          "Di bagian Keamanan, Anda dapat mendaftarkan Passkey tambahan (misalnya di ponsel atau laptop cadangan), membuat ulang 8 kode pemulihan darurat, serta mencabut sesi perangkat lain.",
        targetSelector: ".settings-nav-section:nth-of-type(2)",
      },
    ],
  },
  "settings-data": {
    key: "settings-data",
    featureName: "Pusat Ekspor & Cadangan Data",
    steps: [
      {
        badge: "Unduh Laporan",
        title: "Pilih Format PDF, Excel (.xlsx), atau CSV per Modul",
        description:
          "Setiap kartu mewakili satu koleksi data (Transaksi, Aset, Investasi, dan Perencanaan). Klik tombol PDF untuk e-Statement siap cetak, XLSX untuk lembar kerja Excel, atau CSV untuk pengolahan data.",
        targetSelector: ".export-datasets-grid",
      },
      {
        badge: "Backup Penuh",
        title: "Unduh Snapshot JSON Lengkap",
        description:
          "Gunakan tombol 'Unduh Snapshot (.json)' di bagian bawah untuk menyimpan salinan utuh seluruh data keuangan Anda dalam satu file terstruktur.",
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
        title: "Tambah Item Baru atau Gunakan Preset Cepat",
        description:
          "Tambahkan item katalog sesuai kebutuhan Anda, gunakan tombol preset instan (jika tersedia untuk institusi/jaringan pembayaran), atau ubah nama dan arsipkan item lama tanpa merusak transaksi historis.",
        targetSelector: ".settings-page .surface, .settings-page",
      },
    ],
  },
  "settings-security": {
    key: "settings-security",
    featureName: "Keamanan & Akses Perangkat",
    steps: [
      {
        badge: "Kontrol Keamanan",
        title: "Kelola Passkey, Kode Pemulihan & Sesi",
        description:
          "Halaman ini melindungi akses tunggal ke moneytor Anda. Pastikan Anda memiliki minimal satu Passkey aktif dan menyimpan 8 kode pemulihan di tempat aman di luar perangkat ini.",
        targetSelector: ".settings-page .surface, .settings-page",
      },
    ],
  },
};

export function resolveFeatureTour(pathname: string): FeatureTourDefinition | null {
  if (pathname === "/") return FEATURE_TOURS.home;
  if (pathname === "/assets") return FEATURE_TOURS.assets;
  if (pathname.startsWith("/assets/investments")) return FEATURE_TOURS.investments;
  if (pathname === "/transactions") return FEATURE_TOURS.transactions;
  if (pathname.startsWith("/transactions/imports")) return FEATURE_TOURS.imports;
  if (pathname.startsWith("/transactions/automation")) return FEATURE_TOURS.automation;
  if (pathname.startsWith("/planning")) return FEATURE_TOURS.planning;
  if (pathname.startsWith("/insights")) return FEATURE_TOURS.insights;
  if (pathname === "/settings") return FEATURE_TOURS.settings;
  if (pathname.startsWith("/settings/data")) return FEATURE_TOURS["settings-data"];
  if (pathname.startsWith("/settings/catalogs")) return FEATURE_TOURS["settings-catalogs"];
  if (pathname.startsWith("/settings/security")) return FEATURE_TOURS["settings-security"];
  return null;
}
