"use client";

import { useLayoutEffect, useRef } from "react";

let settled: Promise<void> = Promise.resolve();
/** Lapisan yang baru ditutup dan entrinya belum dibuang; lapisan yang langsung menggantikannya memakai entri itu, supaya tidak ada ketukan Kembali yang kosong. */
let closing = "";

/** Menjalankan sesuatu setelah entri riwayat lapisan yang baru ditutup benar-benar dibuang; `refresh()` yang bersamaan bisa dibatalkan router. */
export function afterBackLayer(run: () => void) {
  window.setTimeout(() => void settled.then(run), 60);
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
    const isOnTop = () => window.history.state?.backLayer === id;
    // Isi state lama disalin: router dan `useLeaveGuard` mengenali entrinya dari sana.
    if (!isOnTop()) {
      const reuse = Boolean(closing) && window.history.state?.backLayer === closing;
      window.history[reuse ? "replaceState" : "pushState"]({ ...window.history.state, backLayer: id }, "", window.location.href);
    }
    closing = "";
    const onPop = () => { if (!isOnTop()) latest.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!isOnTop()) return;
      closing = id;
      settled = new Promise((resolve) => {
        // Ditunda sesaat: React mode pengembangan memasang ulang komponen yang sama tepat setelah melepasnya.
        window.setTimeout(() => {
          if (remounted() || !isOnTop()) return resolve();
          closing = "";
          const done = () => { window.clearTimeout(timer); window.removeEventListener("popstate", done); window.setTimeout(resolve, 0); };
          const timer = window.setTimeout(done, 500);
          window.addEventListener("popstate", done);
          window.history.back();
        }, 0);
      });
    };
  }, []);
}
