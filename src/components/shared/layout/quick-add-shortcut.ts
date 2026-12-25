type KeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat" | "isComposing" | "defaultPrevented"> & { target: EventTarget | null };

const TYPING = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";
/** Dialog, panel detail, tur, menu, dan daftar pilihan yang sedang terbuka. */
const OPEN_LAYER = "dialog[open], [role='dialog'], [role='alertdialog'], [role='menu']:not([hidden]), [role='listbox']";

/** `N` membuka Catat, kecuali saat pemilik sedang mengetik atau ada lapisan lain yang terbuka. */
export function opensQuickAdd(event: KeyPress, root: Pick<Document, "querySelector">): boolean {
  if (event.key !== "n" && event.key !== "N") return false;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat || event.isComposing || event.defaultPrevented) return false;
  if ((event.target as Element | null)?.closest?.(TYPING)) return false;
  return !root.querySelector(OPEN_LAYER);
}
