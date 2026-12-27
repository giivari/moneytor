const HIGHLIGHT_MS = 2000;
const STEP_MS = 100;
const LIMIT_MS = 6000;
/** `refresh()` baru terlihat berjalan sesaat setelah dipanggil. */
const START_MS = 300;

const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const wait = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));

/** Menyorot baris 2 detik. Atributnya di luar kendali React, jadi tetap ada saat datanya disegarkan. */
export function highlight(row: HTMLElement) {
  clearTimeout(timers.get(row));
  row.dataset.fresh = "true";
  timers.set(row, setTimeout(() => { delete row.dataset.fresh; }, HIGHLIGHT_MS));
}

/** Baris yang benar-benar terlihat: di dalam layar dan tidak tertutup form, kepala halaman, atau menu bawah. */
function visibleRow(id: string): HTMLElement | null {
  for (const row of document.querySelectorAll<HTMLElement>(`[data-activity-id="${CSS.escape(id)}"]`)) {
    const { left, top, width, height } = row.getBoundingClientRect();
    if (!width || !height) continue;
    if (row.contains(document.elementFromPoint(left + Math.min(24, width / 2), top + height / 2))) return row;
  }
  return null;
}

/** Menunggu baris transaksi muncul lalu menyorotnya. False bila tidak terlihat di layar, jadi hasilnya perlu pesan kecil. */
export async function highlightActivity(id: string, busy: () => boolean): Promise<boolean> {
  for (let waited = STEP_MS, idle = 0; waited <= LIMIT_MS; waited += STEP_MS) {
    await wait();
    const row = visibleRow(id);
    if (row) { highlight(row); return true; }
    const list = document.querySelector("[data-activity-list]");
    if (!list) return false;
    idle = waited < START_MS || busy() || list.getAttribute("aria-busy") === "true" ? 0 : idle + 1;
    if (idle > 1) return false;
  }
  return false;
}

/** Menyorot baris setelah angka barunya tampil. */
export async function highlightRows(ids: readonly string[], busy: () => boolean) {
  for (let waited = STEP_MS; waited <= LIMIT_MS; waited += STEP_MS) {
    await wait();
    if (waited >= START_MS && !busy()) break;
  }
  for (const id of ids) {
    const row = document.getElementById(id);
    if (row) highlight(row);
  }
}
