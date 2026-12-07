/**
 * Google Apps Script — Sinkronisasi Email Transaksi ke moneytor
 * ==============================================================
 * Cara pasang (3 menit, gratis di akun Gmail pribadi Anda):
 * 1. Buka https://script.google.com → New Project → salin seluruh skrip ini.
 * 2. Buka Project Settings (ikon roda gigi) → Script Properties → tambah 2 properti:
 *    - MONEYTOR_SYNC_URL    : https://<domain-moneytor-anda>/api/sync/ingest
 *    - SYNC_INGEST_SECRET   : <nilai sama dengan env SYNC_INGEST_SECRET di Vercel>
 * 3. Jalankan fungsi `syncMoneytorEmails` sekali secara manual untuk memberi izin akses Gmail.
 * 4. Buka Triggers (ikon jam) → Add Trigger:
 *    - Function: syncMoneytorEmails
 *    - Event source: Time-driven → Minutes timer → Every 10 minutes
 */

const SYNC_LABEL_NAME = "moneytor/synced";
const GMAIL_QUERY =
  "from:(bankmandiri.co.id OR bni.co.id OR shopee.co.id) -label:moneytor/synced newer_than:7d";

function ensureSyncLabel() {
  return GmailApp.getUserLabelByName(SYNC_LABEL_NAME) || GmailApp.createLabel(SYNC_LABEL_NAME);
}

function syncMoneytorEmails() {
  const props = PropertiesService.getScriptProperties();
  const url = (props.getProperty("MONEYTOR_SYNC_URL") || "").trim();
  const secret = (props.getProperty("SYNC_INGEST_SECRET") || "").trim();
  if (!url || !secret) {
    throw new Error("Set Script Properties: MONEYTOR_SYNC_URL dan SYNC_INGEST_SECRET terlebih dahulu.");
  }

  const label = ensureSyncLabel();
  const threads = GmailApp.search(GMAIL_QUERY, 0, 15);
  if (!threads.length) return;

  const items = [];
  const processedThreads = [];

  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const msg of messages) {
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
    processedThreads.push(thread);
    if (items.length >= 25) break;
  }

  if (!items.length) return;

  const response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + secret,
    },
    payload: JSON.stringify({ items }),
    muteHttpExceptions: true,
  });

  const code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error("Sinkronisasi gagal (" + code + "): " + response.getContentText());
  }

  for (const thread of processedThreads) {
    thread.addLabel(label);
  }
}
