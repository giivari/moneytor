"use client";

import { useRef, useState, type ReactNode } from "react";
import { Fingerprint } from "@phosphor-icons/react";
import { BusyLabel } from "../shared/ui/busy-label";
import { useMutationPending } from "../shared/ui/finance-feedback";
import { ICON_MD } from "../shared/ui/icon-size";
import { authRequest, loginWithPasskey } from "./auth-panel";

export type ScreenLockReply = { ok: true } | { ok: false; reason: "pin"; remaining: number } | { ok: false; reason: "passkey" | "current" | "no-pin" };
export const PIN_LENGTH = 6;
const digits = (value: string) => value.replace(/\D/g, "").slice(0, PIN_LENGTH);

export function PinField({ label, value, onChange, ...input }: { label: string; value: string; onChange: (value: string) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  return <label className="field"><span>{label}</span><input {...input} className="pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={PIN_LENGTH} value={value} onChange={(event) => onChange(digits(event.target.value))} /></label>;
}

/** Satu kalimat untuk PIN lama yang ditolak, dipakai saat mengganti dan menghapus. */
export function pinProblem(reply: Exclude<ScreenLockReply, { ok: true }>): string {
  return reply.reason === "pin" ? `PIN lama salah. Sisa ${reply.remaining} percobaan.`
    : reply.reason === "current" ? "Isi PIN lama untuk melanjutkan." : "PIN lama tidak diterima lagi di sesi ini. Konfirmasi dengan passkey.";
}

/** Isi layar kunci. Enam angka langsung diperiksa; setelah 5 kali salah hanya passkey yang diterima. `settled` menunggu permintaan kunci yang masih berjalan. */
export function UnlockForm({ onUnlocked, settled }: { onUnlocked: () => void; settled?: () => Promise<void> }) {
  const { pending, begin, finish } = useMutationPending();
  const [using, setUsing] = useState<"pin" | "passkey">("pin");
  const [pin, setPin] = useState(""), [error, setError] = useState(""), [passkeyOnly, setPasskeyOnly] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  async function open(how: "pin" | "passkey", value = "") {
    if (!begin()) return;
    setUsing(how); setError("");
    try {
      await settled?.();
      if (how === "passkey") { await loginWithPasskey(); onUnlocked(); return; }
      const reply: ScreenLockReply = await authRequest("screen-unlock", { pin: value });
      if (reply.ok) { onUnlocked(); return; }
      if (reply.reason === "pin") setError(`PIN salah. Sisa ${reply.remaining} percobaan.`);
      else { setPasskeyOnly(true); setError("PIN tidak diterima lagi di sesi ini. Buka dengan passkey."); }
    } catch {
      setError(how === "passkey" ? "Verifikasi passkey belum selesai atau dibatalkan. Coba lagi." : "Belum dapat dibuka. Periksa koneksi lalu coba lagi, atau pakai passkey.");
    } finally { setPin(""); finish(); field.current?.querySelector("input")?.focus(); }
  }
  return <div className="lock-form" ref={field} aria-busy={pending}>
    {!passkeyOnly && <PinField label="PIN 6 angka" autoFocus readOnly={pending} value={pin} onChange={(value) => { setPin(value); if (value.length === PIN_LENGTH) void open("pin", value); }} />}
    {pending && using === "pin" && <p role="status">Memeriksa PIN…</p>}
    {error && <p role="alert" className="auth-error">{error}</p>}
    <button type="button" className="finance-secondary" disabled={pending} onClick={() => void open("passkey")}><BusyLabel busy={pending && using === "passkey"} busyText="Memverifikasi passkey…"><><Fingerprint size={ICON_MD} aria-hidden="true" />Buka dengan passkey</></BusyLabel></button>
  </div>;
}

/** Membuat atau mengganti PIN. PIN lama ditanyakan bila server memintanya. */
export function SavePinForm({ askCurrent = false, submitLabel, primary, extra, onSaved, onPending }: { askCurrent?: boolean; submitLabel: string; primary?: boolean; extra?: ReactNode; onSaved: () => void; onPending?: (pending: boolean) => void }) {
  const { pending, begin, finish } = useMutationPending();
  const [needsCurrent, setNeedsCurrent] = useState(askCurrent);
  const [current, setCurrent] = useState(""), [pin, setPin] = useState(""), [again, setAgain] = useState(""), [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pin.length !== PIN_LENGTH || (needsCurrent && current.length !== PIN_LENGTH)) { setError("PIN terdiri dari 6 angka."); return; }
    if (pin !== again) { setError("PIN baru dan ulangannya tidak sama."); return; }
    if (!begin()) return;
    setError(""); onPending?.(true);
    try {
      const reply: ScreenLockReply = await authRequest("screen-pin-save", needsCurrent ? { pin, current } : { pin });
      if (reply.ok) { setCurrent(""); setPin(""); setAgain(""); onSaved(); return; }
      setNeedsCurrent(true); setCurrent(""); setError(pinProblem(reply));
    } catch { setError("PIN belum tersimpan. Coba lagi."); }
    finally { finish(); onPending?.(false); }
  }
  return <form className="pin-form" onSubmit={save} aria-busy={pending}>
    {needsCurrent && <PinField label="PIN lama" required disabled={pending} value={current} onChange={setCurrent} />}
    <PinField label="PIN baru, 6 angka" required disabled={pending} value={pin} onChange={setPin} />
    <PinField label="Ulangi PIN baru" required disabled={pending} value={again} onChange={setAgain} />
    {error && <p role="alert" className="auth-error">{error}</p>}
    <div className="finance-actions">{extra}<button className={primary ? "button-primary" : "finance-secondary"} disabled={pending} aria-busy={pending}><BusyLabel busy={pending} busyText="Menyimpan PIN…">{submitLabel}</BusyLabel></button></div>
  </form>;
}
