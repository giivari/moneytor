"use client";

import { useState } from "react";
import { requestJson } from "@/lib/finance/client";
import type { FinanceAsset } from "@/lib/finance/types";
import {
  SYNC_PROVIDERS,
  SYNC_PROVIDER_LABELS,
  type SyncProvider,
  type SyncWorkspaceData,
} from "@/lib/sync/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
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
  const [copied, setCopied] = useState(false);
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
      notify("Pemetaan rekening sumber tersimpan.");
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
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="sync-workspace">
      <Card
        title="Pemetaan Rekening Otomatis"
        meta="Anda juga bisa mengatur pantauan Gmail langsung di menu Aset saat menambah/mengubah rekening"
      >
        <form className="sync-paste-box" onSubmit={saveMapping}>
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
                placeholder="Kosongkan untuk bawaan"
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
          {error && (
            <p className="finance-error" role="alert">
              {error}
            </p>
          )}
          <div className="sync-actions">
            <button type="submit" className="button-primary" disabled={!assetId || pending || refreshing}>
              {pending ? <LoadingIndicator>Menyimpan…</LoadingIndicator> : "Simpan Pemetaan"}
            </button>
          </div>
        </form>

        {workspace.mappings.length > 0 && (
          <ul className="sync-mapping-list">
            {workspace.mappings.map((m) => (
              <li className="sync-mapping-row" key={m.id}>
                <span>
                  <strong>
                    {m.provider === "custom" ? m.label || m.senderDomain || "Bank Lain" : SYNC_PROVIDER_LABELS[m.provider]}
                  </strong>{" "}
                  <span className="ui-muted">
                    {m.senderDomain ? `[${m.senderDomain}] ` : ""}
                    {m.accountHint ? `(akhir *${m.accountHint})` : "(bawaan)"} → {m.assetName}
                  </span>
                </span>
                <button
                  type="button"
                  className="finance-secondary"
                  disabled={pending || refreshing}
                  onClick={() => void removeMapping(m.id)}
                >
                  Hapus
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Hubungkan Gmail (Google Apps Script Dinamis)"
        meta="Skrip menarik daftar domain pantauan langsung dari server Anda sehingga tidak perlu diedit ulang saat rekening berubah"
        action={
          <button type="button" className="finance-secondary" onClick={() => void copyScript()}>
            {copied ? "Tersalin!" : "Salin skrip"}
          </button>
        }
      >
        <div className="sync-paste-box">
          {workspace.activeDomains && workspace.activeDomains.length > 0 && (
            <div className="sync-filter-group" aria-label="Domain pengirim aktif">
              <span className="ui-muted">Domain dipantau Apps Script:</span>
              {workspace.activeDomains.map((dom) => (
                <span key={dom} className="ui-chip" data-tone="info">
                  {dom}
                </span>
              ))}
            </div>
          )}
          <ol className="sync-steps">
            <li>Tambahkan environment variable <code>SYNC_INGEST_SECRET</code> (string acak rahasia) di Vercel &amp; <code>.env.local</code>.</li>
            <li>Buka <strong>script.google.com</strong> → <em>New Project</em> → tempel kode di bawah (atau salin dari <code>scripts/gmail-sync.gs</code>).</li>
            <li>Di <em>Project Settings → Script Properties</em>, isi <code>MONEYTOR_SYNC_URL</code> (<code>https://domain-anda/api/sync/ingest</code>) dan <code>SYNC_INGEST_SECRET</code>.</li>
            <li>Jalankan <code>syncMoneytorEmails</code> sekali untuk izin Gmail, lalu pasang <em>Trigger</em> waktu setiap 10 menit.</li>
          </ol>
          <pre className="sync-script-code">
            <code>{GMAIL_SCRIPT_SNIPPET}</code>
          </pre>
        </div>
      </Card>
    </div>
  );
}
