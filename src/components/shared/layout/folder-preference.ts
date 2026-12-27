/** Pilihan "panel folder dilipat", disimpan di browser. Hanya berubah lewat tombol; lipatan otomatis tidak menyentuhnya. */
const STORAGE_KEY = "moneytor.folder-panel";
/** Versi lengkap di ponsel berlaku selama tab ini terbuka. */
const FULL_KEY = "moneytor.full-version";

/** Berjalan di <head>, supaya panel tidak sempat tampil lalu menghilang. */
export const FOLDER_SCRIPT = `try{if(localStorage.getItem("${STORAGE_KEY}")==="collapsed")document.documentElement.setAttribute("data-folder-panel","collapsed");if(sessionStorage.getItem("${FULL_KEY}")==="1")document.documentElement.setAttribute("data-full","")}catch(e){}`;

export function rememberFolderPanel(collapsed: boolean) {
  if (collapsed) document.documentElement.setAttribute("data-folder-panel", "collapsed");
  else document.documentElement.removeAttribute("data-folder-panel");
  try {
    if (collapsed) window.localStorage.setItem(STORAGE_KEY, "collapsed");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Penyimpanan browser tidak tersedia: pilihan hanya berlaku sampai halaman dimuat ulang.
  }
}

export function rememberFullVersion(full: boolean) {
  document.documentElement.toggleAttribute("data-full", full);
  try {
    if (full) window.sessionStorage.setItem(FULL_KEY, "1");
    else window.sessionStorage.removeItem(FULL_KEY);
  } catch {
    // Sama seperti di atas.
  }
}
