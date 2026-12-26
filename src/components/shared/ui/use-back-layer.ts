"use client";

import { useLayoutEffect, useRef } from "react";

let settled: Promise<void> = Promise.resolve();

/** Menjalankan sesuatu setelah entri riwayat lapisan yang baru ditutup benar-benar dibuang; `refresh()` yang bersamaan bisa dibatalkan router. */
export function afterBackLayer(run: () => void) {
  window.setTimeout(() => void settled.then(run), 60);
}

/** Selama komponen ini terpasang, tombol Kembali memanggil `onBack` dan tetap di halaman yang sama. */
export function useBackLayer(onBack: () => void) {
  const latest = useRef(onBack);
  const layer = useRef("");
  useLayoutEffect(() => { latest.current = onBack; });
  useLayoutEffect(() => {
    const id = layer.current || crypto.randomUUID();
    layer.current = id;
    let mounted = true;
    const isOnTop = () => window.history.state?.backLayer === id;
    // Isi state lama disalin: router dan `useLeaveGuard` mengenali entrinya dari sana.
    if (!isOnTop()) window.history.pushState({ ...window.history.state, backLayer: id }, "", window.location.href);
    const onPop = () => { if (mounted && !isOnTop()) latest.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      mounted = false;
      window.removeEventListener("popstate", onPop);
      if (!isOnTop()) return;
      settled = new Promise((resolve) => {
        // Ditunda sesaat: React mode pengembangan memasang ulang komponen yang sama tepat setelah melepasnya.
        window.setTimeout(() => {
          if (mounted || !isOnTop()) return resolve();
          const done = () => { window.clearTimeout(timer); window.removeEventListener("popstate", done); window.setTimeout(resolve, 0); };
          const timer = window.setTimeout(done, 500);
          window.addEventListener("popstate", done);
          window.history.back();
        }, 0);
      });
    };
  }, []);
}
