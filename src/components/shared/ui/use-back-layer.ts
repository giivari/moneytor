"use client";

import { useLayoutEffect, useRef } from "react";

/** Lapisan yang terpasang, dari yang paling bawah. */
const open: string[] = [];
/** Entri lapisan yang sudah ditutup sedang dibuang lewat `history.go()`. */
let leaving = false;
let scheduled = false;
let settled: Promise<void> = Promise.resolve();

/** Tiap entri riwayat menyimpan semua lapisan yang terbuka di atas halaman saat entri itu dibuat. */
const layersHere = (): string[] => window.history.state?.backLayers ?? [];
function mark(how: "pushState" | "replaceState", layers: string[]) {
  // Isi state lama disalin: router dan `useLeaveGuard` mengenali entrinya dari sana.
  window.history[how]({ ...window.history.state, backLayers: layers }, "", window.location.href);
}
/** Banyaknya entri teratas milik lapisan yang sudah tidak terpasang. */
function closedOnTop(): number {
  const layers = layersHere();
  return layers.length - 1 - layers.findLastIndex((id) => open.includes(id));
}

/** Ada lapisan yang terbuka, baru ditutup, atau entrinya sedang dibuang. */
export const usesBackLayer = () => open.length > 0 || scheduled || leaving;

/** Menjalankan sesuatu setelah entri riwayat lapisan yang baru ditutup benar-benar dibuang. */
export function afterBackLayer(run: () => void) {
  window.setTimeout(() => void settled.then(run), 60);
}

/** `router.refresh()` menghapus tanda lapisan dari entri riwayat yang sedang tampil; tandanya dipasang lagi. */
export function restoreBackLayer() {
  if (open.length && !leaving && !layersHere().length) mark("replaceState", [...open]);
}

function enter(id: string) {
  if (!open.includes(id) || layersHere().includes(id)) return;
  if (leaving) { void settled.then(() => enter(id)); return; }
  // Entri milik lapisan yang sudah tidak terpasang (baru ditutup, atau ditinggal ke halaman lain) dipakai lagi, supaya tidak ada ketukan Kembali yang kosong.
  if (closedOnTop()) mark("replaceState", [...layersHere().slice(0, -1), id]);
  else mark("pushState", [...layersHere(), id]);
}

/** Membuang entri semua lapisan yang ditutup bersamaan. Ditunda sesaat: penggantinya boleh memakai entri itu, dan React Strict Mode memasang ulang komponen yang sama. */
function discardClosed() {
  if (scheduled) return;
  scheduled = true;
  settled = settled.then(() => new Promise((resolve) => window.setTimeout(() => {
    scheduled = false;
    const extra = closedOnTop();
    if (!extra) return resolve();
    leaving = true;
    const done = () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", done);
      window.setTimeout(() => { leaving = false; resolve(); }, 0);
    };
    const timer = window.setTimeout(done, 500);
    window.addEventListener("popstate", done);
    window.history.go(-extra);
  }, 0)));
}

/** Selama komponen ini terpasang, tombol Kembali memanggil `onBack` dan tetap di halaman yang sama. Lapisan di bawahnya tidak ikut tertutup. `active` yang berubah memasangnya ulang; nilai kosong melepasnya. */
export function useBackLayer(onBack: () => void, active: unknown = true) {
  const latest = useRef(onBack);
  const layer = useRef("");
  useLayoutEffect(() => { latest.current = onBack; });
  useLayoutEffect(() => {
    if (!active) return;
    const id = layer.current || crypto.randomUUID();
    layer.current = id;
    open.push(id);
    enter(id);
    // Selama `leaving`, yang berpindah adalah entri lapisan lain yang baru ditutup.
    const onPop = () => { if (!leaving && !layersHere().includes(id)) latest.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      open.splice(open.indexOf(id), 1);
      discardClosed();
    };
  }, [active]);
}

/** `useBackLayer` untuk lapisan yang sudah terbuka: dipasang atau dilepas lewat render. */
export function BackLayer({ onBack }: { onBack: () => void }) {
  useBackLayer(onBack);
  return null;
}
