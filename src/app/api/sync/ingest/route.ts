import { NextResponse } from "next/server";
import { publicMessage } from "@/lib/http/public-error";
import { syncIngestAuthorization } from "@/lib/sync/auth";
import { ingestSyncEmail, readActiveSyncDomains } from "@/lib/sync/service";
import { SyncError, type RawEmailPayload } from "@/lib/sync/types";
import { recordAuditLog } from "@/lib/audit/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const MAX_INGEST_BYTES = 131072; // 128 KB untuk batch hingga 25 email teks

async function readBoundedIngestBody(request: Request): Promise<string> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_INGEST_BYTES || !request.body) {
    throw new SyncError("Ukuran muatan tidak valid atau melebihi batas 128 KB.");
  }
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_INGEST_BYTES) {
        await reader.cancel();
        throw new SyncError("Ukuran muatan melebihi batas 128 KB.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts).toString("utf8");
}

function asPayload(raw: unknown): RawEmailPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SyncError("Item email tidak valid.");
  }
  const obj = raw as Record<string, unknown>;
  const pickStr = (key: string, max: number) => {
    const val = obj[key];
    if (val === undefined || val === null) return undefined;
    if (typeof val !== "string") throw new SyncError(`Field ${key} harus berupa teks.`);
    return val.slice(0, max);
  };
  return {
    messageId: pickStr("messageId", 200),
    from: pickStr("from", 300),
    subject: pickStr("subject", 300),
    receivedAt: pickStr("receivedAt", 60),
    bodyText: pickStr("bodyText", 32000),
    bodyHtml: pickStr("bodyHtml", 48000),
  };
}

/** Endpoint konfigurasi dinamis untuk Apps Script: mengembalikan daftar domain pengirim & gmailQuery aktif. */
export async function GET(request: Request) {
  const auth = syncIngestAuthorization(request.headers.get("authorization"), process.env.SYNC_INGEST_SECRET);
  if (auth === 503) return NextResponse.json({ error: "SYNC_INGEST_SECRET belum dikonfigurasi." }, { status: 503, headers });
  if (auth === 401) return NextResponse.json({ error: "Tidak berwenang." }, { status: 401, headers });
  try {
    const config = await readActiveSyncDomains();
    return NextResponse.json(
      { ok: true, domains: config.domains, gmailQuery: config.gmailQuery },
      { status: 200, headers },
    );
  } catch (error) {
    return NextResponse.json(
      { error: publicMessage(error, "Gagal memuat konfigurasi sinkronisasi.") },
      { status: 500, headers },
    );
  }
}

/** Endpoint khusus Google Apps Script. Tanpa sesi passkey: diotorisasi Bearer SYNC_INGEST_SECRET (timing-safe); hanya menulis ke sync_drafts. */
export async function POST(request: Request) {
  const auth = syncIngestAuthorization(request.headers.get("authorization"), process.env.SYNC_INGEST_SECRET);
  if (auth === 503) return NextResponse.json({ error: "SYNC_INGEST_SECRET belum dikonfigurasi." }, { status: 503, headers });
  if (auth === 401) return NextResponse.json({ error: "Tidak berwenang." }, { status: 401, headers });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Format permintaan harus JSON." }, { status: 415, headers });
  }

  try {
    const raw = JSON.parse(await readBoundedIngestBody(request)) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ error: "Muatan JSON tidak valid." }, { status: 400, headers });
    }
    const obj = raw as Record<string, unknown>;
    const rawItems = Array.isArray(obj.items) ? obj.items : [raw];
    if (rawItems.length === 0 || rawItems.length > 25) {
      return NextResponse.json({ error: "Jumlah item harus antara 1 sampai 25 email per permintaan." }, { status: 400, headers });
    }
    const results = [];
    for (const item of rawItems) {
      results.push(await ingestSyncEmail(asPayload(item)));
    }
    const counts = { created: 0, merged: 0, duplicate: 0, ignored: 0 };
    for (const item of results) {
      if (item.status === "created") counts.created += 1;
      else if (item.status === "merged") counts.merged += 1;
      else if (item.status === "duplicate") counts.duplicate += 1;
      else counts.ignored += 1;
    }
    await recordAuditLog({
      domain: "sync",
      action: "sync_ingest",
      actor: "sync_webhook",
      entityType: "sync_batch",
      summary: `Menerima webhook Gmail (${results.length} email: ${counts.created} draft baru, ${counts.merged} digabung)`,
      metadata: { total: results.length, ...counts },
    });
    return NextResponse.json({ ok: true, results }, { status: 200, headers });
  } catch (error) {
    const status = error instanceof SyncError ? 400 : 500;
    return NextResponse.json(
      { error: publicMessage(error, "Gagal memproses sinkronisasi email.") },
      { status, headers },
    );
  }
}
