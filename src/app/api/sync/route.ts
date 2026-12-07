import { NextRequest, NextResponse } from "next/server";
import { assertRequestOrigin, boundedBody } from "@/lib/auth/http";
import { currentOwnerSession } from "@/lib/auth/session";
import { publicMessage } from "@/lib/http/public-error";
import {
  confirmSyncDraft,
  deleteSyncSourceMapping,
  dismissSyncDraft,
  ingestSyncEmail,
  readSyncWorkspace,
  saveSyncSourceMapping,
  submitWalletRecap,
} from "@/lib/sync/service";
import { SyncError, type SyncDraftKind } from "@/lib/sync/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers });
}

export async function GET() {
  if (!(await currentOwnerSession())) return json({ error: "Sesi berakhir." }, 401);
  try {
    return json(await readSyncWorkspace());
  } catch (error) {
    return json({ error: publicMessage(error, "Gagal memuat data sinkronisasi.") }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertRequestOrigin(request);
    if (!(await currentOwnerSession())) return json({ error: "Sesi berakhir." }, 401);
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Format permintaan tidak valid." }, 415);
    }
    const body = JSON.parse(await boundedBody(request)) as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new SyncError("Permintaan tidak valid.");
    }

    switch (body.action) {
      case "confirm": {
        const result = await confirmSyncDraft({
          id: String(body.id ?? ""),
          kind: String(body.kind ?? "expense") as SyncDraftKind,
          amountMinor: String(body.amountMinor ?? "0"),
          feeMinor: typeof body.feeMinor === "string" ? body.feeMinor : undefined,
          sourceAssetId: typeof body.sourceAssetId === "string" && body.sourceAssetId ? body.sourceAssetId : undefined,
          destinationAssetId:
            typeof body.destinationAssetId === "string" && body.destinationAssetId ? body.destinationAssetId : undefined,
          categoryId: typeof body.categoryId === "string" && body.categoryId ? body.categoryId : undefined,
          occurredAt: String(body.occurredAt ?? ""),
          note: typeof body.note === "string" ? body.note : undefined,
        });
        return json(result);
      }
      case "dismiss": {
        await dismissSyncDraft(String(body.id ?? ""));
        return json({ ok: true });
      }
      case "paste-email": {
        const bodyText = typeof body.bodyText === "string" ? body.bodyText.slice(0, 32000) : "";
        if (!bodyText.trim()) throw new SyncError("Tempel isi teks email terlebih dahulu.");
        const result = await ingestSyncEmail({
          subject: typeof body.subject === "string" ? body.subject.slice(0, 300) : undefined,
          from: typeof body.from === "string" ? body.from.slice(0, 300) : undefined,
          bodyText,
        });
        return json(result);
      }
      case "mapping-save": {
        const result = await saveSyncSourceMapping(
          String(body.provider ?? ""),
          typeof body.accountHint === "string" ? body.accountHint : "",
          String(body.assetId ?? ""),
        );
        return json(result);
      }
      case "mapping-delete": {
        await deleteSyncSourceMapping(String(body.id ?? ""));
        return json({ ok: true });
      }
      case "wallet-recap": {
        const mode = String(body.mode ?? "expense");
        if (!["expense", "income", "adjustment"].includes(mode)) {
          throw new SyncError("Mode rekap dompet tidak valid.");
        }
        const result = await submitWalletRecap({
          assetId: String(body.assetId ?? ""),
          physicalMinor: String(body.physicalMinor ?? "0"),
          mode: mode as "expense" | "income" | "adjustment",
          categoryId: typeof body.categoryId === "string" && body.categoryId ? body.categoryId : undefined,
          note: typeof body.note === "string" ? body.note : undefined,
          idempotencyKey: String(body.idempotencyKey ?? ""),
        });
        return json(result);
      }
      default:
        return json({ error: "Tindakan tidak tersedia." }, 404);
    }
  } catch (error) {
    return json({ error: publicMessage(error, "Permintaan sinkronisasi gagal.") }, 400);
  }
}
