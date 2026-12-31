"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/shared/layout/app-link";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { Fingerprint } from "@phosphor-icons/react";
import { BusyLabel } from "../shared/ui/busy-label";
import { useMutationPending } from "../shared/ui/finance-feedback";
import { ICON_MD } from "../shared/ui/icon-size";
import { setLockFlag } from "./lock-flag";

export async function authRequest(operation: string, body: object = {}) {
  let response: Response;
  try { response = await fetch(`/api/auth/${operation}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" }); }
  catch { throw new Error("Koneksi terputus. Coba lagi."); }
  let data;
  try { data = await response.json(); }
  catch { throw new Error("Respons belum dapat diproses. Coba lagi."); }
  if (!response.ok) throw new Error(data.error ?? "Permintaan gagal.");
  return data;
}
/** Masuk dengan passkey: sesi baru yang tidak terkunci menggantikan sesi browser ini. */
export async function loginWithPasskey() {
  const { options } = await authRequest("login-options");
  let response;
  try { response = await startAuthentication({ optionsJSON: options }); }
  catch (error) { await authRequest("cancel", { purpose: "login" }).catch(() => {}); throw error; }
  await authRequest("login-finish", { response });
}
export async function registerPasskey(label: string) {
  const { options, purpose } = await authRequest("register-options");
  let response;
  try { response = await startRegistration({ optionsJSON: options }); }
  catch (error) { await authRequest("cancel", { purpose }).catch(() => {}); throw error; }
  return authRequest("register-finish", { response, purpose, label });
}
export function RecoveryCodes({ codes, done, quiet }: { codes: string[]; done: () => void; /** Di dalam Setelan, tombol gelapnya hanya Catat. */ quiet?: boolean }) {
  return <section className="recovery-codes" aria-label="Kode pemulihan baru"><h2>Simpan kode pemulihan</h2><p>Kode hanya ditampilkan kali ini. Simpan secara privat di luar perangkat ini. Setiap kode hanya bisa dipakai sekali.</p><ul>{codes.map(code => <li key={code}><code>{code}</code></li>)}</ul><div className={quiet ? undefined : "auth-foot"}><button className={quiet ? "finance-secondary" : "button-primary"} onClick={done}>Sudah saya simpan</button></div></section>;
}
export function AuthPanel({ mode }: { mode: "unlock" | "recover" | "enroll" }) {
  const { pending: busy, begin, finish } = useMutationPending();
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [navigating, setNavigating] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (!begin()) return; setError("");
    let leaving = false;
    try {
      if (mode === "unlock") {
        await loginWithPasskey(); setLockFlag(false);
        setNavigating(true); window.location.assign("/"); leaving = true;
      } else if (mode === "recover") {
        await authRequest("recover", { code: value }); setValue(""); setNavigating(true); window.location.assign("/enroll"); leaving = true;
      } else {
        const result = await registerPasskey(value); setLockFlag(false);
        if (result.codes) setCodes(result.codes); else { setNavigating(true); window.location.assign("/settings"); leaving = true; }
      }
    } catch {
      setError(mode === "recover"
        ? "Kode pemulihan belum dapat digunakan. Periksa kodenya dan coba lagi."
        : "Verifikasi belum selesai atau dibatalkan. Coba lagi; jika perangkat tidak mendukung passkey, gunakan kode pemulihan.");
    } finally { if (!leaving) { setNavigating(false); finish(); } }
  }
  if (codes.length) return <RecoveryCodes codes={codes} done={() => { if (!begin()) return; setNavigating(true); setCodes([]); window.location.assign("/"); }} />;
  return <>
    <h1>{mode === "unlock" ? "Keuangan Anda terkunci" : mode === "recover" ? "Pulihkan akses" : "Siapkan passkey"}</h1>
    <p>{mode === "unlock" ? "Buka moneytor dengan passkey Anda." : mode === "recover" ? "Gunakan satu kode pemulihan, lalu daftarkan passkey pengganti dalam 10 menit. Setelah berhasil, passkey dan sesi lama akan dicabut." : "Gunakan kunci perangkat atau security key. Setelah berhasil, simpan kode pemulihan di tempat aman."}</p>
    <form onSubmit={submit}>
      {mode !== "unlock" && <label className="field"><span>{mode === "recover" ? "Kode pemulihan" : "Nama perangkat (opsional)"}</span><input type={mode === "recover" ? "password" : "text"} value={value} onChange={event => setValue(event.target.value)} maxLength={80} required={mode === "recover"} autoComplete="off" spellCheck={false} /></label>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <div className="auth-foot"><button className="button-primary" disabled={busy} aria-busy={busy}><BusyLabel busy={busy} busyText={navigating ? "Membuka halaman…" : mode === "unlock" ? "Memverifikasi passkey…" : mode === "enroll" ? "Menyiapkan passkey…" : "Memulihkan akses…"}><><Fingerprint size={ICON_MD} aria-hidden="true" />{mode === "unlock" ? "Lanjutkan dengan passkey" : mode === "recover" ? "Gunakan kode pemulihan" : "Daftarkan passkey"}</></BusyLabel></button></div>
    </form>
    <Link className="text-link auth-other" href={mode === "unlock" ? "/recover" : "/unlock"}>{mode === "unlock" ? "Tidak dapat memakai passkey?" : "Kembali ke halaman masuk"}</Link>
  </>;
}

/** Keep the established native POST/redirect bootstrap, with immediate pending acknowledgment. */
export function BootstrapForm() {
  const { pending, begin } = useMutationPending();
  return <form method="post" action="/api/auth/bootstrap" aria-busy={pending} onSubmit={(event) => { if (!begin()) event.preventDefault(); }}>
    <label className="field"><span>Secret penyiapan</span><input type="password" name="secret" autoComplete="off" required maxLength={128} /></label>
    <div className="auth-foot"><button className="button-primary" disabled={pending} aria-busy={pending}><BusyLabel busy={pending} busyText="Menyiapkan akses…">Lanjutkan penyiapan</BusyLabel></button></div>
  </form>;
}
