import { NextRequest, NextResponse } from "next/server";
import { assertRequestOrigin, boundedBody } from "@/lib/auth/http";
import { currentOwnerSession } from "@/lib/auth/session";
import { AdminFeeConfirmationRequired, recordBankAdminFee } from "@/lib/sync/admin-fee";
import { publicMessage } from "@/lib/http/public-error";
import {
  confirmSyncDraft,
  deleteSyncSourceMapping,
  dismissSyncDraft,
  ingestSyncEmail,
  linkConfirmedSyncDraft,
  readSyncWorkspace,
  saveAssetSyncPreference,
  saveSyncSourceMapping,
  submitWalletRecap,
} from "@/lib/sync/service";
import { SyncError, type SyncDraftKind } from "@/lib/sync/types";
import { recordAuditLog } from "@/lib/audit/service";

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
        await recordAuditLog({
          domain: "sync",
          action: "sync_draft_confirm",
          entityType: "sync_draft",
          entityId: String(body.id ?? ""),
          summary: `Mengonfirmasi draft sinkronisasi (${String(body.kind ?? "expense")})`,
          metadata: { kind: String(body.kind ?? "expense"), activityId: result.activityId },
        });
        return json(result);
      }
      case "dismiss": {
        const draftId = String(body.id ?? "");
        await dismissSyncDraft(draftId);
        await recordAuditLog({
          domain: "sync",
          action: "sync_draft_dismiss",
          entityType: "sync_draft",
          entityId: draftId,
          summary: "Mengabaikan draft sinkronisasi",
        });
        return json({ ok: true });
      }
      case "link-confirmed": {
        const draftId = String(body.id ?? "");
        const activityId = String(body.activityId ?? "");
        const kind = typeof body.kind === "string" ? body.kind : undefined;
        const categoryId = typeof body.categoryId === "string" && body.categoryId ? body.categoryId : undefined;
        const result = await linkConfirmedSyncDraft({ id: draftId, activityId, kind, categoryId });
        await recordAuditLog({
          domain: "sync",
          action: "sync_draft_link_confirmed",
          entityType: "sync_draft",
          entityId: draftId,
          summary: `Menghubungkan draft sinkronisasi ke transaksi (${kind ?? "activity"})`,
          metadata: { activityId, kind },
        });
        return json(result);
      }
      case "record-bank-admin": {
        const assetId = String(body.assetId ?? "");
        const result = await recordBankAdminFee({
          assetId,
          amountMinor: String(body.amountMinor ?? "0"),
          occurredOn: String(body.occurredOn ?? ""),
          note: typeof body.note === "string" ? body.note : undefined,
          idempotencyKey: String(body.idempotencyKey ?? ""),
          confirmation: typeof body.confirmation === "string" ? body.confirmation : undefined,
        });
        await recordAuditLog({
          domain: "sync",
          action: "sync_bank_admin_fee",
          entityType: "financial_activity",
          entityId: result.activityId,
          summary: "Mencatat biaya admin bulanan rekening",
          metadata: { assetId, occurredOn: String(body.occurredOn ?? "") },
        });
        return json(result);
      }
      case "paste-email": {
        const bodyText = typeof body.bodyText === "string" ? body.bodyText.slice(0, 32000) : "";
        if (!bodyText.trim()) throw new SyncError("Tempel isi teks email terlebih dahulu.");
        const result = await ingestSyncEmail(
          {
            subject: typeof body.subject === "string" ? body.subject.slice(0, 300) : undefined,
            from: typeof body.from === "string" ? body.from.slice(0, 300) : undefined,
            bodyText,
          },
          { allowAnyCustomDomain: true },
        );
        await recordAuditLog({
          domain: "sync",
          action: "sync_paste_email",
          entityType: "sync_draft",
          entityId: "draftId" in result ? result.draftId : null,
          summary: `Memproses tempelan email sinkronisasi (${result.status})`,
          metadata: { status: result.status, ...("reason" in result ? { reason: result.reason } : {}) },
        });
        return json(result);
      }
      case "mapping-save": {
        const provider = String(body.provider ?? "");
        const senderDomain = typeof body.senderDomain === "string" ? body.senderDomain : "";
        const accountHint = typeof body.accountHint === "string" ? body.accountHint : "";
        const label = typeof body.label === "string" ? body.label : undefined;
        const assetId = String(body.assetId ?? "");
        const result = await saveSyncSourceMapping({
          provider,
          senderDomain,
          accountHint,
          assetId,
          label,
        });
        await recordAuditLog({
          domain: "sync",
          action: "sync_mapping_save",
          entityType: "sync_source_mapping",
          entityId: result.id,
          summary: `Menyimpan pemetaan akun sinkronisasi (${provider}${senderDomain ? `: ${senderDomain}` : ""})`,
          metadata: { provider, senderDomain, accountHint },
        });
        return json(result);
      }
      case "asset-sync-save": {
        const assetId = String(body.assetId ?? "");
        const enabled = Boolean(body.enabled);
        const provider = typeof body.provider === "string" ? body.provider : "mandiri_livin";
        const senderDomain = typeof body.senderDomain === "string" ? body.senderDomain : "";
        const accountHint = typeof body.accountHint === "string" ? body.accountHint : undefined;
        const label = typeof body.label === "string" ? body.label : undefined;
        const result = await saveAssetSyncPreference({
          assetId,
          enabled,
          provider,
          senderDomain,
          accountHint,
          label,
        });
        await recordAuditLog({
          domain: "sync",
          action: "sync_asset_preference",
          entityType: "asset",
          entityId: assetId,
          summary: enabled
            ? `Mengaktifkan pantauan Gmail pada rekening (${provider}${senderDomain ? `: ${senderDomain}` : ""})`
            : "Menonaktifkan pantauan Gmail pada rekening",
          metadata: { enabled, provider, senderDomain },
        });
        return json(result);
      }
      case "mapping-delete": {
        const mappingId = String(body.id ?? "");
        await deleteSyncSourceMapping(mappingId);
        await recordAuditLog({
          domain: "sync",
          action: "sync_mapping_delete",
          entityType: "sync_source_mapping",
          entityId: mappingId,
          summary: "Menghapus pemetaan akun sinkronisasi",
        });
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
        await recordAuditLog({
          domain: "sync",
          action: "sync_wallet_recap",
          entityType: "financial_activity",
          entityId: result.activityId ?? null,
          summary: result.balanced
            ? "Memeriksa rekap sisa dompet (saldo sesuai)"
            : `Mencatat rekap sisa dompet (${mode})`,
          metadata: {
            mode,
            balanced: result.balanced,
            differenceMinor: result.differenceMinor,
            assetId: String(body.assetId ?? ""),
          },
        });
        return json(result);
      }
      default:
        return json({ error: "Tindakan tidak tersedia." }, 404);
    }
  } catch (error) {
    if (error instanceof AdminFeeConfirmationRequired) return json({ error: error.message, confirmation: error.confirmation }, 409);
    return json({ error: publicMessage(error, "Permintaan sinkronisasi gagal.") }, 400);
  }
}
