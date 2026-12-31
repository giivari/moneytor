"use client";

import { useEffect } from "react";
import { readLockFlag, setLockFlag, subscribeLockFlag, takeLockReturn } from "./lock-flag";
import { UnlockForm } from "./pin-forms";

/** Halaman yang dimuat selama terkunci: tanpa data apa pun. Terbuka juga bila tab lain membuka kuncinya. */
export function LockPagePanel() {
  useEffect(() => {
    setLockFlag(true);
    let leaving = false;
    return subscribeLockFlag(() => { if (!leaving && !readLockFlag()) { leaving = true; window.location.assign(takeLockReturn()); } });
  }, []);
  return <><h1>Layar terkunci</h1><UnlockForm onUnlocked={() => setLockFlag(false)} /></>;
}
