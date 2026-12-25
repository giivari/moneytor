"use client";

import { useRef, useState, type MouseEvent } from "react";

const FALLBACK = "Ekspor gagal dan tidak ada berkas yang diunduh. Coba lagi.";

/** Mengambil berkas ekspor; melempar pesan dari server bila gagal, sehingga kegagalan tidak pernah tersembunyi di balik unduhan browser. */
export async function fetchExportFile(href: string): Promise<{ blob: Blob; fileName: string }> {
  let response: Response;
  try { response = await fetch(href, { cache: "no-store" }); }
  catch { throw new Error("Ekspor gagal karena koneksi terputus. Periksa internet, lalu coba lagi."); }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new Error(typeof body?.error === "string" && body.error ? body.error : FALLBACK);
  }
  const fileName = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "moneytor-ekspor";
  try { return { blob: await response.blob(), fileName }; }
  catch { throw new Error(FALLBACK); }
}

/** Klik pada tautan ekspor: unduh lewat fetch dan simpan pesan gagalnya. Klik dengan Ctrl/Shift tetap ditangani browser. */
export function useExportDownload() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(null);
    try {
      const { blob, fileName } = await fetchExportFile(event.currentTarget.href);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : FALLBACK);
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return { pending, error, download };
}
