"use client";

import { sortTemporal } from "@/lib/list-order";
import { useListSort } from "../shared/list/use-list-sort";
import { ListSortControl } from "../shared/list/list-sort-control";

import { useEffect, useRef, useState } from "react";
import { formatDateId } from "@/lib/format/date";
import { AppLink as Link } from "@/components/shared/layout/app-link";
import { ArrowClockwise, Devices, Key, Lifebuoy, Plus, SignOut, Trash } from "@phosphor-icons/react";
import { authRequest, registerPasskey, RecoveryCodes } from "./auth-panel";
import { BusyLabel } from "../shared/ui/busy-label";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";

type DeviceSession = { id: string | null; device: string | null; createdAt: string; idleMinutes: number; locked: boolean; current: boolean };
type Overview = { sessions: DeviceSession[]; credentials: { id: string; label: string; createdAt: string; lastUsedAt: string | null }[]; recoveryRemaining: number };
type ConfirmAction = {
  operation: "revoke" | "recovery-codes" | "revoke-session" | "revoke-sessions" | "logout";
  body?: { id: string };
  title: string;
  description: string;
  confirmLabel: string;
  tone: "warning" | "danger";
};

const UNKNOWN_DEVICE = "Perangkat tidak dikenal";
/** Server mencatat aktivitas paling sering tiap 5 menit, jadi di bawah itu tidak disebut angkanya. */
function lastActive({ current, idleMinutes }: DeviceSession): string {
  if (current) return "Aktif sekarang";
  if (idleMinutes <= 5) return "Aktif baru saja";
  return `Terakhir aktif ${idleMinutes < 60 ? `${idleMinutes} menit` : `${Math.floor(idleMinutes / 60)} jam`} lalu`;
}

export function SecurityPanel({ initial, section }: { initial: Overview; section: "passkeys" | "recovery" | "sessions" }) {
  const [overview, setOverview] = useState(initial);
  const credentialSort = useListSort("security.passkeys");
  const [label, setLabel] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const { pending: busy, begin, finish } = useMutationPending();
  const [pendingOperation, setPendingOperation] = useState("");
  const { notify } = useFinanceFeedback();
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const invokingButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!confirmation || !dialogRef.current) return;
    if (!dialogRef.current.open) dialogRef.current.showModal();
    cancelRef.current?.focus();
  }, [confirmation]);

  function ask(action: ConfirmAction, button: HTMLButtonElement) {
    invokingButtonRef.current = button;
    setError("");
    setConfirmation(action);
  }

  function closeConfirmation() { if (!busy) dialogRef.current?.close(); }

  const pendingLabel = pendingOperation === "add" ? "Menyiapkan passkey…" : pendingOperation === "revoke" ? "Mencabut passkey…"
    : pendingOperation === "recovery-codes" ? "Membuat kode baru…" : pendingOperation === "logout" ? "Keluar…" : pendingOperation === "revoke-session" ? "Mengeluarkan perangkat…" : "Mengeluarkan sesi…";

  async function action(operation: string, body: object = {}) {
    if (!begin()) return;
    setPendingOperation(operation);
    setError("");
    let leaving = false;
    try {
      const result = operation === "add" ? await registerPasskey(label) : await authRequest(operation, body);
      if (operation === "logout") { leaving = true; window.location.assign("/unlock"); return; }
      if (result.codes) setCodes(result.codes);
      setLabel("");
      // A revoked current credential can invalidate this session.
      try { setOverview(await authRequest("overview")); }
      catch { leaving = true; window.location.assign("/unlock"); return; }
      dialogRef.current?.close();
      notify(operation === "revoke-session" ? "Perangkat dikeluarkan." : operation === "revoke-sessions" ? "Sesi lain telah dikeluarkan."
        : operation === "recovery-codes" ? "Kode baru dibuat. Simpan sekarang."
        : operation === "revoke" ? "Passkey telah dicabut." : "Passkey ditambahkan.");
    } catch {
      setError("Belum berhasil. Buka ulang dengan passkey, lalu coba lagi.");
    } finally { if (!leaving) finish(); }
  }

  return <>
    <section className="security-panel settings-security-detail" aria-label="Pengelolaan keamanan">
      <div className="security-intro"><p>Perubahan keamanan perlu sesi baru (10 menit). <Link href="/unlock">Konfirmasi dengan passkey</Link> bila diminta.</p></div>
      {busy && <p className="settings-security-pending" role="status" aria-live="polite">{pendingLabel}</p>}

      <div className="security-layout">
      {section === "passkeys" && <div className="security-group security-passkeys" aria-labelledby="passkey-title">
        <div className="security-group-heading"><div><h3 id="passkey-title">Passkey</h3><p>Kunci yang dapat membuka moneytor.</p></div><span className="ui-chip" data-tone="neutral">{overview.credentials.length} aktif</span></div>
        {overview.credentials.length > 1 && <ListSortControl {...credentialSort} />}<ul className="credential-list">{sortTemporal(overview.credentials, credentialSort.direction, item => item.createdAt, item => item.id).map(item => <li key={item.id}>
          <span className="credential-icon"><Key size={20} aria-hidden="true" /></span>
          <div className="credential-details"><strong>{item.label}</strong><small>Ditambahkan {formatDateId(item.createdAt)}</small></div>
          <button type="button" className="finance-danger" disabled={busy || overview.credentials.length <= 1} title={overview.credentials.length <= 1 ? "Passkey terakhir tidak dapat dicabut" : undefined} onClick={event => ask({ operation: "revoke", body: { id: item.id }, title: `Cabut passkey “${item.label}”?`, description: "Passkey ini tidak dapat dipakai lagi. Sesi yang dibuat dengannya juga akan berakhir.", confirmLabel: "Cabut passkey", tone: "danger" }, event.currentTarget)}><Trash size={17} aria-hidden="true" />Cabut passkey</button>
        </li>)}</ul>
        <p className="security-help">Passkey terakhir dilindungi. Tambahkan cadangan sebelum mencabutnya.</p>
        <form className="security-add-form" aria-busy={busy} onSubmit={event => { event.preventDefault(); void action("add"); }}><label>Nama passkey baru<input disabled={busy} value={label} onChange={event => setLabel(event.target.value)} maxLength={80} placeholder="Contoh: perangkat cadangan" /></label><button className="finance-secondary" disabled={busy} aria-busy={busy && pendingOperation === "add"}><BusyLabel busy={busy && pendingOperation === "add"} busyText={pendingLabel}><><Plus size={18} aria-hidden="true" />Tambah passkey</></BusyLabel></button></form>
        {error && !confirmation && <p className="auth-error" role="alert">{error}</p>}
      </div>}

      {section === "recovery" && <div className="security-group security-recovery" aria-labelledby="recovery-title">
        <div className="security-group-heading"><div><h3 id="recovery-title">Pemulihan</h3><p>Simpan kode di tempat privat untuk saat passkey tidak tersedia.</p></div><span className="ui-chip" data-tone="neutral">{overview.recoveryRemaining} tersisa</span></div>
        {codes.length > 0 ? <RecoveryCodes quiet codes={codes} done={() => setCodes([])} /> : <button type="button" className="finance-secondary" disabled={busy} onClick={event => ask({ operation: "recovery-codes", title: "Buat kode pemulihan baru?", description: "Semua kode pemulihan lama akan langsung berhenti berlaku. Simpan kode baru setelah dibuat.", confirmLabel: "Buat kode baru", tone: "warning" }, event.currentTarget)}><ArrowClockwise size={18} aria-hidden="true" />Buat ulang kode pemulihan</button>}
      </div>}

      {section === "sessions" && <div className="security-group security-sessions" aria-labelledby="sessions-title">
        <div className="security-group-heading"><div><h3 id="sessions-title">Sesi</h3><p>Browser yang masih masuk. Sesi berakhir setelah 24 jam tidak dipakai atau 7 hari sejak masuk.</p></div><span className="ui-chip" data-tone="neutral">{overview.sessions.length} perangkat</span></div>
        <ul className="credential-list session-list">{overview.sessions.map((item, index) => { const name = item.device ?? UNKNOWN_DEVICE; return <li key={item.id ?? index}>
          <span className="credential-icon"><Devices size={20} aria-hidden="true" /></span>
          <div className="credential-details"><strong>{name}</strong><small>{lastActive(item)}{item.locked && " · Terkunci"}</small><small>Masuk {formatDateId(item.createdAt)}</small></div>
          {item.current ? <span className="ui-chip" data-tone="neutral">Perangkat ini</span>
            : item.id && <button type="button" className="finance-danger" aria-label={`Keluarkan ${name}`} disabled={busy} onClick={event => ask({ operation: "revoke-session", body: { id: item.id! }, title: `Keluarkan ${name}?`, description: "Perangkat ini perlu masuk lagi dengan passkey. Perangkat lain tetap aktif.", confirmLabel: "Keluarkan", tone: "danger" }, event.currentTarget)}>Keluarkan</button>}
        </li>; })}</ul>
        <div className="security-actions">
          <button type="button" className="finance-secondary" disabled={busy || overview.sessions.length <= 1} onClick={event => ask({ operation: "revoke-sessions", title: "Keluarkan sesi lain?", description: "Browser dan perangkat lain perlu masuk lagi dengan passkey. Sesi ini tetap aktif.", confirmLabel: "Keluarkan sesi lain", tone: "warning" }, event.currentTarget)}><Devices size={18} aria-hidden="true" />Keluarkan sesi lain</button>
        </div>
        <div className="security-signout">
          <button type="button" className="finance-danger" disabled={busy} onClick={event => ask({ operation: "logout", title: "Keluar dari moneytor?", description: "Anda perlu memakai passkey untuk membuka keuangan lagi.", confirmLabel: "Keluar", tone: "danger" }, event.currentTarget)}><SignOut size={18} aria-hidden="true" />Keluar dari moneytor</button>
        </div>
      </div>}
      </div>
    </section>

    <dialog ref={dialogRef} className="security-confirm" aria-busy={busy} aria-labelledby="security-confirm-title" aria-describedby="security-confirm-description" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => { setConfirmation(null); invokingButtonRef.current?.focus(); }}>
      {confirmation && <><span className={`security-confirm-icon ${confirmation.tone}`} aria-hidden="true">{confirmation.tone === "danger" ? <Trash size={22} /> : <Lifebuoy size={22} />}</span><h2 id="security-confirm-title">{confirmation.title}</h2><p id="security-confirm-description">{confirmation.description}</p>{error && <p className="auth-error" role="alert">{error}</p>}<div className="security-confirm-actions"><button ref={cancelRef} type="button" className="finance-secondary" disabled={busy} onClick={closeConfirmation}>Batal</button><button type="button" className={confirmation.tone === "danger" ? "finance-danger" : "finance-secondary"} disabled={busy} aria-busy={busy} onClick={() => void action(confirmation.operation, confirmation.body)}><BusyLabel busy={busy} busyText={pendingLabel}>{confirmation.confirmLabel}</BusyLabel></button></div></>}
    </dialog>
  </>;
}
