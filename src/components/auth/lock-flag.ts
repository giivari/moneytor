/** Tanda "layar terkunci" milik browser ini. Semua tab membacanya, jadi mengunci satu tab mengunci semuanya. Penjaga datanya tetap server. */
const LOCK_KEY = "moneytor.screen-lock", RETURN_KEY = "moneytor.screen-lock-return", LOCK_EVENT = "moneytor:screen-lock";
let memory = false;

export function readLockFlag(): boolean {
  try { return window.localStorage.getItem(LOCK_KEY) === "1"; } catch { return memory; }
}
export function setLockFlag(locked: boolean) {
  memory = locked;
  try { if (locked) window.localStorage.setItem(LOCK_KEY, "1"); else window.localStorage.removeItem(LOCK_KEY); } catch { /* tab ini tetap memakai `memory` */ }
  window.dispatchEvent(new Event(LOCK_EVENT));
}
export function subscribeLockFlag(notify: () => void) {
  // Halaman yang dipulihkan tombol Kembali tidak menerima event "storage" selama tersimpan.
  const events = ["storage", "pageshow", LOCK_EVENT];
  for (const name of events) window.addEventListener(name, notify);
  return () => { for (const name of events) window.removeEventListener(name, notify); };
}

/** Halaman yang sedang dibuka saat terkunci, supaya halaman /lock kembali ke sana. */
export function rememberLockReturn() {
  if (window.location.pathname === "/lock") return;
  try { window.sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search); } catch { /* kembali ke Beranda */ }
}
export function takeLockReturn(): string {
  try {
    const path = window.sessionStorage.getItem(RETURN_KEY) ?? "";
    window.sessionStorage.removeItem(RETURN_KEY);
    if (/^\/(?![/\\])/.test(path)) return path;
  } catch { /* kembali ke Beranda */ }
  return "/";
}
