/**
 * Vercel menolak respons fungsi di atas 4,5 MB. Ekspor yang melewati batas ini harus gagal dengan pesan yang jelas,
 * bukan dipotong: berkas yang tidak lengkap terlihat sama dengan berkas yang lengkap.
 */
export const MAX_EXPORT_BYTES = 4_400_000;

export class ExportTooLargeError extends Error {}

export function assertExportSize(body: string | Uint8Array, label: string): void {
  const bytes = typeof body === "string" ? Buffer.byteLength(body, "utf8") : body.byteLength;
  if (bytes <= MAX_EXPORT_BYTES) return;
  const size = (bytes / 1_000_000).toFixed(1).replace(".", ",");
  throw new ExportTooLargeError(`${label} berukuran ${size} MB, melebihi batas unduhan 4,4 MB. Tidak ada berkas yang dibuat supaya datanya tidak terpotong.`);
}
