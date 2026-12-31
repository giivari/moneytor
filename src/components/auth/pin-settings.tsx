"use client";

import { useCallback, useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { AppLink as Link } from "@/components/shared/layout/app-link";
import { BusyLabel } from "../shared/ui/busy-label";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { ModalDialog } from "../shared/ui/modal-dialog";
import { authRequest } from "./auth-panel";
import { PinField, pinProblem, SavePinForm, type ScreenLockReply } from "./pin-forms";

/** Setelan > Keamanan > Kunci layar. `fresh`: baru masuk dengan passkey, jadi PIN lama tidak ditanyakan. */
export function PinSettings({ ready, hasPin: initial, fresh }: { ready: boolean; hasPin: boolean; fresh: boolean }) {
  const { notify } = useFinanceFeedback();
  const [hasPin, setHasPin] = useState(initial), [removing, setRemoving] = useState(false);
  const closeRemove = useCallback(() => setRemoving(false), []);
  return <section className="security-panel settings-security-detail" aria-label="Pengelolaan kunci layar">
    <div className="security-intro"><p>Tombol gembok mengunci moneytor di browser ini, di semua tabnya. Lupa PIN lama? <Link href="/unlock">Konfirmasi dengan passkey</Link>, lalu ganti PIN dalam 10 menit.</p></div>
    <div className="security-group">
      <div className="security-group-heading"><div><h3>{hasPin ? "Ganti PIN" : "Buat PIN"}</h3><p>Satu PIN untuk semua perangkat. Setelah 5 kali salah, layar hanya bisa dibuka dengan passkey.</p></div><span className="ui-chip" data-tone="neutral">{hasPin ? "Aktif" : "Belum dibuat"}</span></div>
      {ready ? <SavePinForm key={String(hasPin)} askCurrent={hasPin && !fresh} submitLabel={hasPin ? "Ganti PIN" : "Simpan PIN"} onSaved={() => { notify(hasPin ? "PIN diganti." : "PIN dibuat."); setHasPin(true); }}
        extra={hasPin && <button type="button" className="finance-danger" onClick={() => setRemoving(true)}><Trash size={17} aria-hidden="true" />Hapus PIN</button>} />
        : <p>Kunci layar belum tersedia di server ini.</p>}
    </div>
    {removing && <RemovePinDialog askCurrent={!fresh} onClose={closeRemove} onRemoved={() => { setHasPin(false); notify("PIN dihapus."); }} />}
  </section>;
}

function RemovePinDialog({ askCurrent, onClose, onRemoved }: { askCurrent: boolean; onClose: () => void; onRemoved: () => void }) {
  const { pending, begin, finish } = useMutationPending();
  const [needsCurrent, setNeedsCurrent] = useState(askCurrent), [current, setCurrent] = useState(""), [error, setError] = useState("");
  async function remove(event: React.FormEvent, close: () => void) {
    event.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      const reply: ScreenLockReply = await authRequest("screen-pin-delete", needsCurrent ? { current } : {});
      if (reply.ok) { close(); onRemoved(); return; }
      setNeedsCurrent(true); setCurrent(""); setError(pinProblem(reply));
    } catch { setError("PIN belum terhapus. Periksa PIN lama lalu coba lagi."); }
    finally { finish(); }
  }
  return <ModalDialog title="Hapus PIN kunci layar?" className="finance-dialog pin-dialog" pending={pending} onClose={onClose}>{(close) => <form className="pin-form" onSubmit={(event) => void remove(event, close)}>
    <p className="finance-hint">Tombol gembok akan meminta PIN baru saat ditekan lagi.</p>
    {needsCurrent && <PinField label="PIN lama" required disabled={pending} value={current} onChange={setCurrent} />}
    {error && <p role="alert" className="auth-error">{error}</p>}
    <div className="finance-actions"><button type="button" className="finance-secondary" disabled={pending} onClick={close}>Batal</button><button className="finance-danger" disabled={pending} aria-busy={pending}><BusyLabel busy={pending} busyText="Menghapus PIN…">Hapus PIN</BusyLabel></button></div>
  </form>}</ModalDialog>;
}
