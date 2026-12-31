"use client";

import { createContext, Suspense, use, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LockSimple } from "@phosphor-icons/react";
import { ICON_MD } from "../shared/ui/icon-size";
import { ModalDialog } from "../shared/ui/modal-dialog";
import { afterBackLayer, useBackLayer } from "../shared/ui/use-back-layer";
import { authRequest } from "./auth-panel";
import { readLockFlag, rememberLockReturn, setLockFlag, subscribeLockFlag } from "./lock-flag";
import { SavePinForm, UnlockForm, type ScreenLockReply } from "./pin-forms";

type LockContext = { offered: Promise<boolean> | null; lock: () => void };
const ScreenLockContext = createContext<LockContext>({ offered: null, lock: () => {} });
const RETRY_MS = 3_000, RETRY_MAX_MS = 60_000;

/** Menutup seluruh layar begitu tanda kunci menyala, lalu memberi tahu server. Halaman di bawahnya tetap terpasang, jadi isian yang belum disimpan tidak hilang. */
export function ScreenLockProvider({ offered, children }: { offered?: Promise<boolean>; children: ReactNode }) {
  const locked = useSyncExternalStore(subscribeLockFlag, readLockFlag, () => false);
  const [creating, setCreating] = useState(false), [saving, setSaving] = useState(false);
  const pressed = useRef(false), request = useRef<Promise<void>>(Promise.resolve());
  const lock = useCallback(() => { pressed.current = true; setLockFlag(true); }, []);
  const closeCreate = useCallback(() => setCreating(false), []);

  useEffect(() => {
    if (!locked) return;
    rememberLockReturn();
    let timer = 0;
    // Jaringan boleh putus: layar tetap tertutup dan server dicoba lagi sampai kuncinya tercatat.
    const send = async (wait: number) => {
      try {
        const reply: ScreenLockReply = await authRequest("screen-lock");
        if (reply.ok || !readLockFlag()) return;
        setLockFlag(false);
        if (pressed.current) setCreating(true);
      } catch { if (readLockFlag()) timer = window.setTimeout(() => { request.current = send(Math.min(wait * 2, RETRY_MAX_MS)); }, wait); }
    };
    request.current = send(RETRY_MS);
    return () => { window.clearTimeout(timer); pressed.current = false; };
  }, [locked]);

  return <ScreenLockContext.Provider value={{ offered: offered ?? null, lock }}>
    {children}
    {creating && <ModalDialog title="Buat PIN kunci layar" className="finance-dialog pin-dialog" pending={saving} onClose={closeCreate}>{(close) => <>
      <p className="finance-hint">PIN berlaku di semua perangkat Anda. Bila lupa, layar tetap bisa dibuka dengan passkey.</p>
      <SavePinForm primary submitLabel="Simpan & kunci" onPending={setSaving} onSaved={() => { close(); afterBackLayer(lock); }}
        extra={<button type="button" className="finance-secondary" disabled={saving} onClick={close}>Batal</button>} />
    </>}</ModalDialog>}
    {locked && <LockOverlay settled={() => request.current} />}
  </ScreenLockContext.Provider>;
}

function LockOverlay({ settled }: { settled: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Kembali tidak membuka layar: lapisannya langsung dipasang lagi.
  const [armed, setArmed] = useState(1);
  useBackLayer(() => setArmed((times) => times + 1), armed);
  useLayoutEffect(() => {
    const node = dialog.current!;
    const show = () => { if (node.isConnected && !node.open) node.showModal(); };
    // Dialog lain yang terbuka belakangan akan berada di atas; layar kunci dinaikkan lagi.
    const watch = new MutationObserver((changes) => {
      if (!changes.some(({ target }) => target !== node && target instanceof HTMLDialogElement && target.open)) return;
      node.close(); show(); node.querySelector("input")?.focus();
    });
    // Pintasan halaman (cari, catat, Esc) tidak boleh berjalan di balik layar kunci.
    const mute = (event: KeyboardEvent) => event.stopPropagation();
    show();
    node.addEventListener("close", show);
    window.addEventListener("keydown", mute, true);
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    return () => {
      watch.disconnect();
      window.removeEventListener("keydown", mute, true);
      node.removeEventListener("close", show);
      node.close();
    };
  }, []);
  return <dialog ref={dialog} className="screen-lock" aria-labelledby="screen-lock-title" onCancel={(event) => event.preventDefault()}>
    <div className="screen-lock-card">
      <LockSimple size={24} weight="fill" aria-hidden="true" />
      <h2 id="screen-lock-title">Layar terkunci</h2>
      <UnlockForm settled={settled} onUnlocked={() => setLockFlag(false)} />
    </div>
  </dialog>;
}

function OfferedLock({ children }: { children: (lock: () => void) => ReactNode }) {
  const { offered, lock } = use(ScreenLockContext);
  return offered && use(offered) ? children(lock) : null;
}
/** Isinya hanya tampil bila server sudah mendukung kunci layar. */
export function ScreenLockAction({ children }: { children: (lock: () => void) => ReactNode }) {
  return <Suspense fallback={null}><OfferedLock>{children}</OfferedLock></Suspense>;
}
export function ScreenLockButton() {
  return <ScreenLockAction>{(lock) => <button type="button" className="icon-button" aria-label="Kunci layar" title="Kunci layar" onClick={lock}><LockSimple size={ICON_MD} aria-hidden="true" /></button>}</ScreenLockAction>;
}
