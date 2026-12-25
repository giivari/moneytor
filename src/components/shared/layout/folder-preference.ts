/** Pilihan "panel folder dilipat", disimpan di browser. Hanya berubah lewat tombol; lipatan otomatis tidak menyentuhnya. */
const STORAGE_KEY = "moneytor.folder-panel";

/** Berjalan di <head>, supaya panel tidak sempat tampil lalu menghilang. */
export const FOLDER_SCRIPT = `try{if(localStorage.getItem("${STORAGE_KEY}")==="collapsed")document.documentElement.setAttribute("data-folder-panel","collapsed")}catch(e){}`;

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
