"use client";

import { useLayoutEffect, useRef } from "react";

let settled: Promise<void> = Promise.resolve();
/** Lapisan yang terpasang, dari yang paling bawah. */
const open: string[] = [];
/** Lapisan yang entrinya sedang dibuang lewat `history.back()`. */
let leaving = "";
const topLayer = () => (window.history.state?.backLayer ?? "") as string;

/** Menjalankan sesuatu setelah entri riwayat lapisan yang baru ditutup benar-benar dibuang; `refresh()` yang bersamaan bisa dibatalkan router. */
export function afterBackLayer(run: () => void) {
  window.setTimeout(() => void settled.then(run), 60);
}

/** `router.refresh()` menghapus tanda lapisan dari entri riwayat yang sedang tampil; tanda lapisan teratas dipasang lagi. */
export function restoreBackLayer() {
  if (open.length && topLayer() === "") window.history.replaceState({ ...window.history.state, backLayer: open.at(-1) }, "", window.location.href);
}

/** Selama komponen ini terpasang, tombol Kembali memanggil `onBack` dan tetap di halaman yang sama. */
export function useBackLayer(onBack: () => void) {
  const latest = useRef(onBack);
  const layer = useRef("");
  /** Naik setiap kali dipasang: pembersihan yang tertunda tahu bila komponennya sudah dipasang lagi (React Strict Mode). */
  const mounts = useRef(0);
  useLayoutEffect(() => { latest.current = onBack; });
  useLayoutEffect(() => {
    const id = layer.current || crypto.randomUUID();
    layer.current = id;
    const mount = ++mounts.current;
    const remounted = () => mounts.current !== mount;
    const isOnTop = () => topLayer() === id;
    if (!open.includes(id)) open.push(id);
    // Isi state lama disalin: router dan `useLeaveGuard` mengenali entrinya dari sana.
    if (!isOnTop()) {
      // Entri milik lapisan yang sudah tidak terpasang (baru ditutup, atau ditinggal ke halaman lain) dipakai lagi, supaya tidak ada ketukan Kembali yang kosong.
      const reuse = topLayer() !== "" && topLayer() !== leaving && !open.includes(topLayer());
      window.history[reuse ? "replaceState" : "pushState"]({ ...window.history.state, backLayer: id }, "", window.location.href);
    }
    // Lapisan di atasnya yang ditutup tidak ikut menutup lapisan ini.
    const onPop = () => { if (open.indexOf(topLayer()) < open.indexOf(id)) latest.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      open.splice(open.indexOf(id), 1);
      if (!isOnTop()) return;
      settled = new Promise((resolve) => {
        // Ditunda sesaat: React mode pengembangan memasang ulang komponen yang sama tepat setelah melepasnya.
        window.setTimeout(() => {
          if (remounted() || !isOnTop()) return resolve();
          leaving = id;
          const done = () => { leaving = ""; window.clearTimeout(timer); window.removeEventListener("popstate", done); window.setTimeout(resolve, 0); };
          const timer = window.setTimeout(done, 500);
          window.addEventListener("popstate", done);
          window.history.back();
        }, 0);
      });
    };
  }, []);
}

/** `useBackLayer` untuk form yang sudah terbuka: dipasang atau dilepas lewat render. */
export function BackLayer({ onBack }: { onBack: () => void }) {
  useBackLayer(onBack);
  return null;
}
