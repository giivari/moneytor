export const UNDO_MS = 5000;

/**
 * "Lewati" baru dikirim ke server setelah jeda. Selama jeda itu draft tidak berubah: "Urungkan", pindah halaman, atau
 * menutup tab membuatnya tetap menunggu.
 */
export function createSkipQueue(send: (id: string) => void, delayMs = UNDO_MS) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    skip(id: string) {
      if (timers.has(id)) return;
      timers.set(id, setTimeout(() => { timers.delete(id); send(id); }, delayMs));
    },
    /** False bila sudah terlanjur dikirim. */
    undo(id: string): boolean {
      clearTimeout(timers.get(id));
      return timers.delete(id);
    },
    cancelAll() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}
