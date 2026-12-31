import type { AuditActor, AuditDomain, AuditLogEntry } from "./types";

/**
 * Kalimat log dalam bahasa sehari-hari, disusun saat ditampilkan. Catatan di database tidak diubah: kalimat aslinya tetap ada di rincian
 * teknis dan ekspor, dan kalimat yang tidak dikenal ditampilkan apa adanya.
 */
export const LOG_MODULES: Record<AuditDomain, string> = {
  transaction: "Transaksi", asset: "Aset", catalog: "Katalog", investment: "Investasi", planning: "Rencana",
  automation: "Otomatisasi", sync: "Sinkron", import: "Impor", export: "Ekspor", security: "Keamanan",
};
export const LOG_ACTORS: Record<AuditActor, string> = { owner: "Anda", sync_webhook: "Email masuk", cron: "Terjadwal", system: "Sistem" };

const KINDS: Record<string, string> = {
  income: "pemasukan", expense: "pengeluaran", transfer: "transfer", borrow: "pinjaman", repay: "pembayaran utang", refund: "refund", adjustment: "penyesuaian saldo",
};
const kind = (value: string) => KINDS[value] ?? "transaksi";
const CATALOGS: Record<string, string> = {
  transactionCategories: "kategori", chargeTypes: "biaya tambahan", assetTypes: "jenis aset", assetGroups: "grup aset", providers: "penyedia",
  paymentNetworks: "jaringan kartu", instrumentTypes: "jenis instrumen",
};
const catalog = (value: string) => CATALOGS[value] ?? "item katalog";
const INVESTMENTS: Record<string, string> = {
  "portfolio-create": "Membuat portofolio", "instrument-create": "Menambah instrumen", "type-create": "Menambah jenis instrumen", rename: "Mengubah data investasi",
  restore: "Memulihkan dari arsip", delete: "Menghapus data investasi", archive: "Mengarsipkan data investasi", price: "Menyimpan harga pasar", "price-correct": "Mengubah harga pasar",
  "price-refresh": "Memperbarui harga pasar", opening: "Mencatat posisi awal", "opening-correct": "Mengubah posisi awal", trade: "Mencatat jual beli investasi",
  replace: "Mengubah jual beli investasi", void: "Membatalkan jual beli investasi", "pending-order-create": "Menambah pesanan tertunda",
  "pending-order-settle": "Menyelesaikan pesanan tertunda", "pending-order-cancel": "Membatalkan pesanan tertunda",
};
const PLANS: Record<string, string> = {
  "save-budget": "Menyimpan anggaran", "save-goal": "Menyimpan target", "save-reserve": "Menyimpan dana cadangan", "save-obligation": "Menyimpan kewajiban", "save-installments": "Menyimpan jadwal cicilan",
  archive: "Mengarsipkan rencana", restore: "Memulihkan rencana", settle: "Menandai kewajiban lunas", cancel: "Membatalkan kewajiban", reopen: "Membuka kembali kewajiban", delete: "Menghapus rencana",
  "label-save": "Menyimpan label rencana", "label-archive": "Mengarsipkan label rencana", "label-restore": "Memulihkan label rencana",
};
/** Aksi otomatisasi punya awalan menurut jenis aturannya (general-, event-); artinya sama. */
const RULES: Record<string, string> = {
  save: "Menyimpan aturan otomatis", pause: "Menjeda aturan otomatis", resume: "Melanjutkan aturan otomatis", archive: "Mengarsipkan aturan otomatis", restore: "Memulihkan aturan otomatis",
  skip: "Melewati jadwal otomatis", post: "Mencatat transaksi dari jadwal otomatis", void: "Membatalkan hasil otomatis", reconcile: "Memeriksa jadwal otomatis", "reconcile-all": "Memeriksa jadwal otomatis",
  "category-save": "Menyimpan kelompok aturan", "category-archive": "Mengarsipkan kelompok aturan", "category-restore": "Memulihkan kelompok aturan",
  "allocation-assess": "Menghitung pembagian dana", "allocation-confirm": "Mengonfirmasi pembagian dana", "activity-review": "Memeriksa hasil otomatis",
};
const REPORTS: Record<string, string> = { transactions: "Transaksi", assets: "Aset", investments: "Investasi", planning: "Rencana" };
const SECURITY: Record<string, string> = { logout: "Keluar", revoke: "Mencabut passkey", rename: "Mengganti nama passkey", "recovery-codes": "Membuat kode pemulihan baru", "revoke-session": "Mengeluarkan satu perangkat", "revoke-sessions": "Mengakhiri sesi lain" };

type Rule = readonly [RegExp, string | ((...parts: string[]) => string | undefined)];
const RULES_TEXT: readonly Rule[] = [
  [/^Mencatat transaksi split bill \((\d+) porsi talangan\)$/, (_, count) => `Mencatat split bill dengan ${count} talangan`],
  [/^(?:Mencatat transaksi|Transaksi) (\w+)(: .+)?$/s, (_, type, note = "") => `Mencatat ${kind(type)}${note}`],
  [/^(?:Mengoreksi|Koreksi) transaksi (\w+)(: .+)?$/s, (_, type, note = "") => `Mengubah ${kind(type)}${note}`],
  [/^Transaksi dibatalkan \((\w+)\)(: .+)?$/s, (_, type, note = "") => `Membatalkan ${kind(type)}${note}`],
  [/^Membatalkan \(void\) transaksi$/, "Membatalkan transaksi"],
  [/^Menandai tidak rutin: (\w+)$/, (_, type) => `Menandai ${kind(type)} tidak rutin`],
  [/^Menghapus tanda tidak rutin: (\w+)$/, (_, type) => `Menghapus tanda tidak rutin dari ${kind(type)}`],
  [/^Mencatat pelunasan piutang \(\w+\)$/, "Mencatat pelunasan piutang"],
  [/^(?:Membuat rekening |Rekening\/aset dibuat: )(.+) \([\w-]+\)$/s, (_, name) => `Menambah akun: ${name}`],
  [/^Memperbarui detail rekening (.+)$/s, (_, name) => `Mengubah akun: ${name}`],
  [/^(?:Mengoreksi|Koreksi) saldo awal rekening$/, "Mengubah saldo awal akun"],
  [/^Mengubah kelas rekening.*$/, "Mengubah kelompok akun"],
  [/^Memulihkan rekening dari arsip$/, "Memulihkan akun dari arsip"],
  [/^Mengarsipkan rekening$/, "Mengarsipkan akun"],
  [/^Menambah item katalog (\w+): (.+)$/s, (_, which, name) => `Menambah ${catalog(which)}: ${name}`],
  [/^(Memulihkan|Menghapus|Mengarsipkan) item katalog (\w+)$/, (_, verb, which) => `${verb} ${catalog(which)}`],
  [/^Mengganti nama item katalog menjadi (.+)$/s, (_, name) => `Mengganti nama di katalog menjadi ${name}`],
  [/^Operasi investasi: ([\w-]+)$/, (_, action) => INVESTMENTS[action]],
  [/^Memperbarui harga pasar investasi lewat cron terjadwal$/, "Memperbarui harga pasar"],
  [/^Memperbarui perencanaan: ([\w-]+)$/, (_, action) => PLANS[action]],
  [/^Menjalankan otomatisasi: ([\w-]+)$/, (_, action) => RULES[action] ?? RULES[action.replace(/^(general|event)-/, "")]],
  [/^Menerima webhook Gmail \((.+)\)$/, (_, counts) => `Menerima ${counts}`],
  [/^Mengonfirmasi draft sinkronisasi \((\w+)\)$/, (_, type) => `Mencatat ${kind(type)} dari draft email`],
  [/^Mengabaikan draft sinkronisasi$/, "Melewati draft email"],
  [/^Menghubungkan draft sinkronisasi ke transaksi \((\w+)\)$/, (_, type) => `Menghubungkan draft email ke ${kind(type)}`],
  [/^Mencatat biaya admin bulanan rekening$/, "Mencatat biaya admin bulanan"],
  [/^Memproses tempelan email sinkronisasi \(\w+\)$/, "Memproses email yang ditempel"],
  [/^Menyimpan pemetaan akun sinkronisasi \((.+)\)$/, (_, source) => `Menyimpan sumber email: ${source}`],
  [/^Menghapus pemetaan akun sinkronisasi$/, "Menghapus sumber email"],
  [/^Mengaktifkan pantauan Gmail pada rekening \((.+)\)$/, (_, source) => `Memantau email akun: ${source}`],
  [/^Menonaktifkan pantauan Gmail pada rekening$/, "Berhenti memantau email akun"],
  [/^Memeriksa rekap sisa dompet \(saldo sesuai\)$/, "Mencocokkan saldo: sudah sesuai"],
  [/^Mencatat rekap sisa dompet \((\w+)\)$/, (_, type) => `Mencocokkan saldo: selisih dicatat sebagai ${kind(type)}`],
  [/^Mengunduh laporan (\w+) \((\w+)\)$/, (_, which, format) => `Mengunduh laporan ${REPORTS[which] ?? which} (${format})`],
  [/^Mengunduh snapshot data \(JSON\)$/, "Mengunduh salinan data (JSON)"],
  [/^Menjalankan migrasi saldo awal workbook \((.+)\)$/, (_, count) => `Mengimpor saldo awal dari Excel (${count})`],
  [/^Aksi keamanan akun: ([\w-]+)$/, (_, action) => SECURITY[action]],
];

export function plainSummary(entry: Pick<AuditLogEntry, "summary">): string {
  for (const [pattern, text] of RULES_TEXT) {
    const match = pattern.exec(entry.summary);
    if (match) return (typeof text === "string" ? text : text(...match)) ?? entry.summary;
  }
  return entry.summary;
}
