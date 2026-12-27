"use client";

import { useState } from "react";
import { CaretRight, Copy, EnvelopeSimple } from "@phosphor-icons/react";
import { requestJson } from "@/lib/finance/client";
import type { FinanceAsset } from "@/lib/finance/types";
import {
  SYNC_PROVIDERS,
  SYNC_PROVIDER_LABELS,
  type SyncProvider,
  type SyncWorkspaceData,
} from "@/lib/sync/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";
import { Mark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { Card } from "../shared/ui/ui";

const GMAIL_SCRIPT_SNIPPET = `const SYNC_LABEL_NAME = "moneytor/synced";
const DEFAULT_GMAIL_QUERY =
  "from:(bankmandiri.co.id OR bni.co.id OR shopee.co.id) -label:moneytor/synced newer_than:7d";

function fetchDynamicGmailQuery(url, secret) {
  try {
    const res = UrlFetchApp.fetch(url, {
      method: "get",
      headers: { Authorization: "Bearer " + secret },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() === 200) {
      const parsed = JSON.parse(res.getContentText() || "{}");
      if (parsed && typeof parsed.gmailQuery === "string" && parsed.gmailQuery.trim()) {
        return parsed.gmailQuery.trim();
      }
    }
  } catch (err) {
    Logger.log("Fallback query bawaan: " + err);
  }
  return DEFAULT_GMAIL_QUERY;
}

function syncMoneytorEmails() {
  const props = PropertiesService.getScriptProperties();
  const url = (props.getProperty("MONEYTOR_SYNC_URL") || "").trim();
  const secret = (props.getProperty("SYNC_INGEST_SECRET") || "").trim();
  if (!url || !secret) throw new Error("Set Script Properties terlebih dahulu.");
  const label = GmailApp.getUserLabelByName(SYNC_LABEL_NAME) || GmailApp.createLabel(SYNC_LABEL_NAME);
  const query = fetchDynamicGmailQuery(url, secret);
  const threads = GmailApp.search(query, 0, 15);
  if (!threads.length) return;
  const items = [];
  for (const thread of threads) {
    for (const msg of thread.getMessages()) {
      if (items.length >= 25) break;
      const plain = (msg.getPlainBody() || "").slice(0, 20000);
      const html = !plain ? (msg.getBody() || "").slice(0, 32000) : "";
      items.push({
        messageId: msg.getId(),
        from: msg.getFrom(),
        subject: msg.getSubject(),
        receivedAt: msg.getDate().toISOString(),
        bodyText: plain || undefined,
        bodyHtml: html || undefined,
      });
    }
    if (items.length >= 25) break;
  }
  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + secret },
    payload: JSON.stringify({ items }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error("Sinkronisasi gagal: " + res.getContentText());
  }
  for (const thread of threads) thread.addLabel(label);
}`;

export function SyncSettingsPanel({
  workspace,
  assets,
  onSyncUpdate,
}: {
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  onSyncUpdate: (next: SyncWorkspaceData) => void;
}) {
  const { notify, refresh, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const activeAssets = assets.filter((a) => a.isActive);

  const [provider, setProvider] = useState<SyncProvider>("mandiri_livin");
  const [senderDomain, setSenderDomain] = useState("");
  const [label, setLabel] = useState("");
  const [accountHint, setAccountHint] = useState("");
  const [assetId, setAssetId] = useState(activeAssets[0]?.id ?? "");
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const [error, setError] = useState("");

  async function reloadWorkspace() {
    const fresh = await requestJson<SyncWorkspaceData>("/api/sync", { cache: "no-store" });
    onSyncUpdate(fresh);
  }

  async function saveMapping(event: React.FormEvent) {
    event.preventDefault();
    if (!assetId || refreshing || !begin()) return;
    setError("");
    try {
      await requestJson<{ id: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mapping-save",
          provider,
          senderDomain: provider === "custom" ? senderDomain.trim() : "",
          label: provider === "custom" ? label.trim() || undefined : undefined,
          accountHint: accountHint.trim(),
          assetId,
        }),
        cache: "no-store",
      });
      setAccountHint("");
      setSenderDomain("");
      setLabel("");
      await reloadWorkspace();
      notify("Pemetaan tersimpan.");
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menyimpan pemetaan.");
    } finally {
      finish();
    }
  }

  async function removeMapping(id: string) {
    if (refreshing || !begin()) return;
    setError("");
    try {
      await requestJson<{ ok: true }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mapping-delete", id }),
        cache: "no-store",
      });
      await reloadWorkspace();
      notify("Pemetaan dihapus.");
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menghapus pemetaan.");
    } finally {
      finish();
    }
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(GMAIL_SCRIPT_SNIPPET);
      setCopied("done");
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="sync-workspace">
      <Card title="Pemetaan akun" meta="Email dari tiap sumber masuk ke akun ini. Bisa juga diatur saat menambah atau mengubah akun di Aset.">
        {workspace.mappings.length > 0 && (
          <ul className="list-rows">
            {workspace.mappings.map((m) => {
              const name = m.provider === "custom" ? m.label || m.senderDomain || "Bank lain" : SYNC_PROVIDER_LABELS[m.provider];
              const context = [m.senderDomain, m.accountHint ? `nomor berakhiran ${m.accountHint}` : "semua nomor"].filter(Boolean).join(" · ");
              return <li className="list-row sync-mapping" key={m.id}>
                <Mark tint="sync"><EnvelopeSimple size={ICON_SM} /></Mark>
                <span className="list-copy">
                  <strong className="list-cut" title={name}>{name}</strong>
                  <small className="list-cut wide-only">{context}</small>
                  <small className="list-cut phone-only">{m.assetName}</small>
                </span>
                <span className="list-cut wide-only" title={m.assetName}>{m.assetName}</span>
                <button type="button" className="finance-secondary" aria-label={`Hapus pemetaan ${name}`} disabled={pending || refreshing} onClick={() => void removeMapping(m.id)}>Hapus</button>
              </li>;
            })}
          </ul>
        )}
        <form className="sync-paste-box sync-mapping-form" onSubmit={saveMapping}>
          <h3>Tambah pemetaan</h3>
          <div className="sync-form-grid">
            <label className="field">
              <span>Penyedia email</span>
              <select value={provider} onChange={(e) => setProvider(e.target.value as SyncProvider)}>
                {SYNC_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {SYNC_PROVIDER_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>3–4 digit akhir (opsional)</span>
              <input
                type="text"
                maxLength={16}
                value={accountHint}
                placeholder="Kosongkan untuk semua"
                onChange={(e) => setAccountHint(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Akun moneytor</span>
              <select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                {activeAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.displayName} ({a.currency})
                  </option>
                ))}
              </select>
            </label>

            {provider === "custom" && (
              <>
                <label className="field">
                  <span>Domain pengirim email</span>
                  <input
                    type="text"
                    maxLength={120}
                    required
                    value={senderDomain}
                    placeholder="Mis. bca.co.id atau seabank.co.id"
                    onChange={(e) => setSenderDomain(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Nama sumber / bank (opsional)</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={label}
                    placeholder="Mis. myBCA atau SeaBank"
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </label>
              </>
            )}
          </div>
          {error && <p className="finance-error" role="alert">{error}</p>}
          <div className="sync-actions">
            <button type="submit" className="finance-secondary" disabled={!assetId || pending || refreshing}>
              <BusyLabel busy={pending} busyText="Menyimpan…">Simpan pemetaan</BusyLabel>
            </button>
          </div>
        </form>
      </Card>

      <details className="surface sync-guide">
        <summary><CaretRight size={ICON_SM} aria-hidden="true" />Cara menghubungkan Gmail</summary>
        <div className="sync-paste-box">
          <p className="finance-hint">Skrip kecil di akun Google Anda membaca email bank tiap 10 menit dan mengirimkannya ke moneytor. Daftar pengirimnya diambil dari pemetaan di atas, jadi skripnya cukup dipasang sekali.</p>
          {workspace.activeDomains && workspace.activeDomains.length > 0 && (
            <div className="sync-filter-group" aria-label="Pengirim yang dibaca">
              <span className="ui-muted">Pengirim yang dibaca:</span>
              {workspace.activeDomains.map((dom) => <span key={dom} className="ui-chip" data-tone="info">{dom}</span>)}
            </div>
          )}
          <ol className="sync-steps">
            <li>Buat satu kata sandi acak, lalu simpan sebagai <code>SYNC_INGEST_SECRET</code> di pengaturan Vercel.</li>
            <li>Buka <strong>script.google.com</strong>, buat proyek baru (<em>New project</em>), lalu tempel skrip di bawah ini.</li>
            <li>Di <em>Project Settings</em>, bagian <em>Script Properties</em>, isi <code>MONEYTOR_SYNC_URL</code> dengan <code>https://domain-anda/api/sync/ingest</code> dan <code>SYNC_INGEST_SECRET</code> dengan kata sandi tadi.</li>
            <li>Jalankan <code>syncMoneytorEmails</code> sekali untuk memberi izin Gmail, lalu pasang pemicu (<em>Trigger</em>) tiap 10 menit.</li>
          </ol>
          <div className="sync-script-head">
            <strong>Isi skrip</strong>
            <button type="button" className="finance-secondary" onClick={() => void copyScript()}><Copy size={ICON_SM} aria-hidden="true" />{copied === "done" ? "Tersalin" : "Salin skrip"}</button>
          </div>
          {copied === "failed" && <p className="finance-error" role="alert">Skrip belum tersalin. Pilih teks di bawah ini, lalu salin sendiri.</p>}
          <pre className="sync-script-code" tabIndex={0} aria-label="Isi skrip"><code>{GMAIL_SCRIPT_SNIPPET}</code></pre>
          <span className="sr-only" role="status">{copied === "done" ? "Skrip tersalin." : ""}</span>
        </div>
      </details>
    </div>
  );
}
