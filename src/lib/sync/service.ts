import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { requireOwnerSession } from "@/lib/auth/session";
import { database, inDatabaseTransaction } from "@/lib/db/pool";
import { tablesReady } from "@/lib/db/readiness";
import { assertUuid } from "@/lib/domain/catalog";
import { assertStoredMinor, parseMinor } from "@/lib/domain/money";
import { postActivity, postActivityInTransaction } from "@/lib/finance/service";
import type { ActivityDraft } from "@/lib/finance/types";
import { listAssets } from "@/lib/repositories/assets";
import { buildMergedEnrichment, planWalletRecap, shouldAutoMergeShopee } from "./merge";
import { parseSyncEmail } from "./parsers";
import {
  SYNC_PROVIDERS,
  SyncError,
  type RawEmailPayload,
  type SyncDraftKind,
  type SyncDraftRecord,
  type SyncPendingSummary,
  type SyncProvider,
  type SyncSourceMapping,
  type SyncWorkspaceData,
} from "./types";

type DraftRow = {
  id: string;
  external_key: string;
  provider: SyncProvider;
  kind: SyncDraftKind;
  status: "pending" | "confirmed" | "dismissed" | "merged";
  occurred_at: Date;
  amount_minor: string;
  fee_minor: string;
  currency_code: string;
  exponent: number;
  merchant_name: string;
  reference_code: string | null;
  account_hint: string | null;
  suggested_asset_id: string | null;
  suggested_category_id: string | null;
  note: string | null;
  enrichment_note: string | null;
  confirmed_activity_id: string | null;
  resolved_at: Date | null;
  created_at: Date;
};

function toDraftRecord(row: DraftRow): SyncDraftRecord {
  return {
    id: row.id,
    externalKey: row.external_key,
    provider: row.provider,
    kind: row.kind,
    status: row.status,
    occurredAt: row.occurred_at.toISOString(),
    amountMinor: row.amount_minor,
    feeMinor: row.fee_minor,
    currency: row.currency_code,
    exponent: row.exponent,
    merchantName: row.merchant_name,
    referenceCode: row.reference_code,
    accountHint: row.account_hint,
    suggestedAssetId: row.suggested_asset_id,
    suggestedCategoryId: row.suggested_category_id,
    note: row.note,
    enrichmentNote: row.enrichment_note,
    confirmedActivityId: row.confirmed_activity_id,
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function syncSchemaReady(client?: PoolClient): Promise<boolean> {
  try {
    return await tablesReady(client ?? database(), "sync_drafts", "sync_source_mappings");
  } catch {
    return false;
  }
}

async function resolveSuggestedAssetId(
  client: PoolClient,
  provider: SyncProvider,
  accountHint: string | null,
): Promise<string | null> {
  if (accountHint) {
    const exact = await client.query<{ asset_id: string }>(
      `SELECT m.asset_id FROM sync_source_mappings m
       JOIN assets a ON a.id = m.asset_id
       WHERE m.provider = $1 AND m.account_hint = $2 AND a.is_active = true
       LIMIT 1`,
      [provider, accountHint],
    );
    if (exact.rows[0]) return exact.rows[0].asset_id;
  }
  const fallback = await client.query<{ asset_id: string }>(
    `SELECT m.asset_id FROM sync_source_mappings m
     JOIN assets a ON a.id = m.asset_id
     WHERE m.provider = $1 AND m.account_hint = '' AND a.is_active = true
     LIMIT 1`,
    [provider],
  );
  return fallback.rows[0]?.asset_id ?? null;
}

async function resolveSuggestedCategoryId(
  client: PoolClient,
  kind: SyncDraftKind,
  merchantName: string,
): Promise<string | null> {
  if (kind === "transfer") return null;
  const keyword = merchantName
    .replace(/^Shopee\s*·\s*/i, "")
    .split(/\s+/)
    .find((w) => w.length >= 4);
  if (!keyword) return null;
  const res = await client.query<{ category_id: string }>(
    `SELECT f.category_id
     FROM financial_activities f
     JOIN transaction_categories c ON c.id = f.category_id
     WHERE f.status = 'posted' AND f.kind = $1 AND c.is_active = true
       AND f.note ILIKE $2
     ORDER BY f.occurred_at DESC
     LIMIT 1`,
    [kind, `%${keyword}%`],
  );
  return res.rows[0]?.category_id ?? null;
}

export type IngestResult =
  | { status: "created"; draftId: string }
  | { status: "merged"; draftId: string }
  | { status: "duplicate"; draftId: string }
  | { status: "ignored"; reason: string };

/** Mem-parsing payload email dan memasukkan draft ke sync_drafts (idempoten & auto-merge Shopee). */
export async function ingestSyncEmail(payload: RawEmailPayload): Promise<IngestResult> {
  const parsed = parseSyncEmail(payload);
  if (!parsed) {
    return { status: "ignored", reason: "Format email belum dikenali." };
  }
  if (!(await syncSchemaReady())) {
    throw new SyncError("Skema sinkronisasi belum dimigrasi (jalankan migrasi 027).");
  }

  return inDatabaseTransaction(async (client) => {
    const existing = await client.query<{ id: string; merged_into_draft_id: string | null }>(
      "SELECT id, merged_into_draft_id FROM sync_drafts WHERE external_key = $1",
      [parsed.externalKey],
    );
    if (existing.rows[0]) {
      return { status: "duplicate", draftId: existing.rows[0].merged_into_draft_id ?? existing.rows[0].id };
    }

    const windowStart = new Date(Date.parse(parsed.occurredAt) - 45 * 60 * 1000);
    const windowEnd = new Date(Date.parse(parsed.occurredAt) + 45 * 60 * 1000);

    // 1. Jika email Shopee datang setelah email bank (Livin'/BNI), perkaya draft bank tersebut.
    if (parsed.provider === "shopee") {
      const bankCandidates = await client.query<{
        id: string;
        provider: SyncProvider;
        kind: SyncDraftKind;
        occurred_at: Date;
        amount_minor: string;
        fee_minor: string;
        merchant_name: string;
      }>(
        `SELECT id, provider, kind, occurred_at, amount_minor::text, fee_minor::text, merchant_name
         FROM sync_drafts
         WHERE status = 'pending'
           AND provider IN ('mandiri_livin', 'bni_wondr')
           AND occurred_at BETWEEN $1 AND $2
         ORDER BY occurred_at DESC
         FOR UPDATE`,
        [windowStart, windowEnd],
      );

      for (const candidate of bankCandidates.rows) {
        const matched = shouldAutoMergeShopee(
          {
            provider: candidate.provider,
            kind: candidate.kind,
            occurredAt: candidate.occurred_at.toISOString(),
            amountMinor: candidate.amount_minor,
            feeMinor: candidate.fee_minor,
            merchantName: candidate.merchant_name,
          },
          parsed,
        );
        if (!matched) continue;

        const enriched = buildMergedEnrichment(parsed.merchantName, parsed.note);
        const suggestedCategory = await resolveSuggestedCategoryId(client, "expense", enriched.merchantName);
        await client.query(
          `UPDATE sync_drafts
           SET merchant_name = $2,
               enrichment_note = $3,
               suggested_category_id = COALESCE(suggested_category_id, $4)
           WHERE id = $1`,
          [candidate.id, enriched.merchantName, enriched.enrichmentNote, suggestedCategory],
        );

        await client.query(
          `INSERT INTO sync_drafts
            (id, external_key, provider, kind, status, occurred_at, amount_minor, fee_minor, currency_code,
             merchant_name, reference_code, account_hint, note, enrichment_note, merged_into_draft_id, resolved_at)
           VALUES ($1,$2,$3,$4,'merged',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())`,
          [
            randomUUID(),
            parsed.externalKey,
            parsed.provider,
            parsed.kind,
            new Date(parsed.occurredAt),
            parsed.amountMinor,
            parsed.feeMinor,
            parsed.currency,
            parsed.merchantName,
            parsed.referenceCode,
            parsed.accountHint,
            parsed.note,
            enriched.enrichmentNote,
            candidate.id,
          ],
        );
        return { status: "merged", draftId: candidate.id };
      }
    }

    // 2. Jika email bank (Livin'/BNI) datang setelah email Shopee, gabungkan dan tutup draft Shopee lama.
    let mergedShopee: { id: string; merchantName: string; enrichmentNote: string } | null = null;
    if ((parsed.provider === "mandiri_livin" || parsed.provider === "bni_wondr") && parsed.kind !== "income") {
      const shopeeCandidates = await client.query<{
        id: string;
        provider: SyncProvider;
        kind: SyncDraftKind;
        occurred_at: Date;
        amount_minor: string;
        fee_minor: string;
        merchant_name: string;
        note: string | null;
        suggested_category_id: string | null;
      }>(
        `SELECT id, provider, kind, occurred_at, amount_minor::text, fee_minor::text, merchant_name, note, suggested_category_id
         FROM sync_drafts
         WHERE status = 'pending'
           AND provider = 'shopee'
           AND occurred_at BETWEEN $1 AND $2
         ORDER BY occurred_at DESC
         FOR UPDATE`,
        [windowStart, windowEnd],
      );

      for (const candidate of shopeeCandidates.rows) {
        const matched = shouldAutoMergeShopee(parsed, {
          provider: candidate.provider,
          kind: candidate.kind,
          occurredAt: candidate.occurred_at.toISOString(),
          amountMinor: candidate.amount_minor,
          feeMinor: candidate.fee_minor,
          merchantName: candidate.merchant_name,
        });
        if (!matched) continue;
        const enriched = buildMergedEnrichment(candidate.merchant_name, candidate.note);
        mergedShopee = { id: candidate.id, ...enriched };
        break;
      }
    }

    const finalMerchant = mergedShopee ? mergedShopee.merchantName : parsed.merchantName;
    const finalEnrichment = mergedShopee ? mergedShopee.enrichmentNote : null;
    const [suggestedAssetId, suggestedCategoryId] = await Promise.all([
      resolveSuggestedAssetId(client, parsed.provider, parsed.accountHint),
      resolveSuggestedCategoryId(client, parsed.kind, finalMerchant),
    ]);

    const newId = randomUUID();
    await client.query(
      `INSERT INTO sync_drafts
        (id, external_key, provider, kind, status, occurred_at, amount_minor, fee_minor, currency_code,
         merchant_name, reference_code, account_hint, suggested_asset_id, suggested_category_id, note, enrichment_note)
       VALUES ($1,$2,$3,$4,'pending',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        newId,
        parsed.externalKey,
        parsed.provider,
        parsed.kind,
        new Date(parsed.occurredAt),
        parsed.amountMinor,
        parsed.feeMinor,
        parsed.currency,
        finalMerchant,
        parsed.referenceCode,
        parsed.accountHint,
        suggestedAssetId,
        suggestedCategoryId,
        parsed.note,
        finalEnrichment,
      ],
    );

    if (mergedShopee) {
      await client.query(
        `UPDATE sync_drafts
         SET status = 'merged',
             merged_into_draft_id = $2,
             resolved_at = now()
         WHERE id = $1 AND status = 'pending'`,
        [mergedShopee.id, newId],
      );
      return { status: "merged", draftId: newId };
    }

    return { status: "created", draftId: newId };
  });
}

export async function readPendingSyncSummary(client?: PoolClient): Promise<{ count: number; items: SyncPendingSummary[] }> {
  try {
    if (!(await syncSchemaReady(client))) return { count: 0, items: [] };
    const db = client ?? database();
    const [countRes, rowsRes] = await Promise.all([
      db.query<{ count: number }>("SELECT count(*)::int AS count FROM sync_drafts WHERE status = 'pending'"),
      db.query<{
        id: string;
        provider: SyncProvider;
        kind: SyncDraftKind;
        occurred_at: Date;
        amount_minor: string;
        fee_minor: string;
        currency_code: string;
        exponent: number;
        merchant_name: string;
        enrichment_note: string | null;
      }>(
        `SELECT d.id, d.provider, d.kind, d.occurred_at, d.amount_minor::text, d.fee_minor::text,
                d.currency_code, c.minor_unit_exponent AS exponent, d.merchant_name, d.enrichment_note
         FROM sync_drafts d
         JOIN currencies c ON c.code = d.currency_code
         WHERE d.status = 'pending'
         ORDER BY d.occurred_at DESC, d.created_at DESC
         LIMIT 3`,
      ),
    ]);
    return {
      count: countRes.rows[0]?.count ?? 0,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        provider: r.provider,
        kind: r.kind,
        occurredAt: r.occurred_at.toISOString(),
        amountMinor: r.amount_minor,
        feeMinor: r.fee_minor,
        currency: r.currency_code,
        exponent: r.exponent,
        merchantName: r.merchant_name,
        enrichmentNote: r.enrichment_note,
      })),
    };
  } catch {
    return { count: 0, items: [] };
  }
}

export async function readSyncWorkspace(): Promise<SyncWorkspaceData> {
  await requireOwnerSession();
  if (!(await syncSchemaReady())) {
    return { ready: false, pendingCount: 0, drafts: [], mappings: [] };
  }
  const db = database();
  const [pendingRes, resolvedRes, mappingRes] = await Promise.all([
    db.query<DraftRow>(
      `SELECT d.*, c.minor_unit_exponent AS exponent
       FROM sync_drafts d
       JOIN currencies c ON c.code = d.currency_code
       WHERE d.status = 'pending'
       ORDER BY d.occurred_at DESC, d.created_at DESC
       LIMIT 100`,
    ),
    db.query<DraftRow>(
      `SELECT d.*, c.minor_unit_exponent AS exponent
       FROM sync_drafts d
       JOIN currencies c ON c.code = d.currency_code
       WHERE d.status IN ('confirmed', 'dismissed')
       ORDER BY d.resolved_at DESC NULLS LAST
       LIMIT 20`,
    ),
    db.query<{
      id: string;
      provider: SyncProvider;
      account_hint: string;
      asset_id: string;
      asset_name: string;
      updated_at: Date;
    }>(
      `SELECT m.id, m.provider, m.account_hint, m.asset_id, a.display_name AS asset_name, m.updated_at
       FROM sync_source_mappings m
       JOIN assets a ON a.id = m.asset_id
       ORDER BY m.provider, m.account_hint`,
    ),
  ]);

  const pending = pendingRes.rows.map(toDraftRecord);
  const resolved = resolvedRes.rows.map(toDraftRecord);
  const mappings: SyncSourceMapping[] = mappingRes.rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    accountHint: row.account_hint,
    assetId: row.asset_id,
    assetName: row.asset_name,
    updatedAt: row.updated_at.toISOString(),
  }));

  return {
    ready: true,
    pendingCount: pending.length,
    drafts: [...pending, ...resolved],
    mappings,
  };
}

export type ConfirmSyncInput = {
  id: string;
  kind: SyncDraftKind;
  amountMinor: string;
  feeMinor?: string;
  sourceAssetId?: string;
  destinationAssetId?: string;
  categoryId?: string;
  occurredAt: string;
  note?: string;
};

export async function confirmSyncDraft(input: ConfirmSyncInput): Promise<{ activityId: string }> {
  await requireOwnerSession();
  assertUuid(input.id);
  if (!(await syncSchemaReady())) throw new SyncError("Skema sinkronisasi belum dimigrasi.");

  if (!["expense", "income", "transfer"].includes(input.kind)) {
    throw new SyncError("Jenis transaksi tidak valid.");
  }
  const amount = assertStoredMinor(parseMinor(input.amountMinor));
  if (amount <= 0n) throw new SyncError("Nominal harus lebih dari nol.");
  const fee = input.feeMinor && input.feeMinor !== "0" ? assertStoredMinor(parseMinor(input.feeMinor)) : 0n;
  if (fee < 0n) throw new SyncError("Biaya admin tidak boleh negatif.");

  return inDatabaseTransaction(async (client) => {
    const locked = await client.query<{ status: string; confirmed_activity_id: string | null }>(
      "SELECT status, confirmed_activity_id FROM sync_drafts WHERE id = $1 FOR UPDATE",
      [input.id],
    );
    const row = locked.rows[0];
    if (!row) throw new SyncError("Draft sinkronisasi tidak ditemukan.");
    if (row.status === "confirmed" && row.confirmed_activity_id) {
      return { activityId: row.confirmed_activity_id };
    }
    if (row.status !== "pending") {
      throw new SyncError("Draft ini sudah diproses sebelumnya.");
    }

    let charges: { typeId: string; amountMinor: string }[] | undefined;
    if (input.kind === "expense" && fee > 0n) {
      const chargeRow = await client.query<{ id: string }>(
        `SELECT id FROM additional_charge_types
         WHERE is_active = true
         ORDER BY CASE system_key WHEN 'admin_fee' THEN 0 WHEN 'transfer_fee' THEN 1 ELSE 2 END, display_name
         LIMIT 1`,
      );
      if (!chargeRow.rows[0]) throw new SyncError("Jenis biaya admin aktif tidak tersedia.");
      charges = [{ typeId: chargeRow.rows[0].id, amountMinor: fee.toString() }];
    }

    const activityDraft: ActivityDraft =
      input.kind === "income"
        ? {
            kind: "income",
            amountMinor: amount.toString(),
            destinationAssetId: input.destinationAssetId,
            categoryId: input.categoryId || undefined,
            occurredAt: input.occurredAt,
            note: input.note,
          }
        : input.kind === "transfer"
          ? {
              kind: "transfer",
              amountMinor: amount.toString(),
              sourceAssetId: input.sourceAssetId,
              destinationAssetId: input.destinationAssetId,
              transferFeeMinor: fee > 0n ? fee.toString() : undefined,
              occurredAt: input.occurredAt,
              note: input.note,
            }
          : {
              kind: "expense",
              amountMinor: amount.toString(),
              sourceAssetId: input.sourceAssetId,
              categoryId: input.categoryId || undefined,
              charges,
              occurredAt: input.occurredAt,
              note: input.note,
            };

    const activityId = await postActivityInTransaction(client, activityDraft, input.id);
    await client.query(
      `UPDATE sync_drafts
       SET status = 'confirmed',
           confirmed_activity_id = $2,
           resolved_at = now()
       WHERE id = $1`,
      [input.id, activityId],
    );
    return { activityId };
  });
}

export async function dismissSyncDraft(id: string): Promise<void> {
  await requireOwnerSession();
  assertUuid(id);
  if (!(await syncSchemaReady())) throw new SyncError("Skema sinkronisasi belum dimigrasi.");
  await database().query(
    `UPDATE sync_drafts
     SET status = 'dismissed', resolved_at = now()
     WHERE id = $1 AND status = 'pending'`,
    [id],
  );
}

export async function saveSyncSourceMapping(
  provider: string,
  accountHint: string,
  assetId: string,
): Promise<{ id: string }> {
  await requireOwnerSession();
  if (!SYNC_PROVIDERS.includes(provider as SyncProvider)) {
    throw new SyncError("Penyedia tidak dikenal.");
  }
  assertUuid(assetId);
  const cleanHint = accountHint.trim();
  if (cleanHint.length > 16 || (cleanHint && !/^[a-zA-Z0-9]+$/.test(cleanHint))) {
    throw new SyncError("Petunjuk digit rekening hanya boleh huruf/angka (maks 16 karakter).");
  }
  if (!(await syncSchemaReady())) throw new SyncError("Skema sinkronisasi belum dimigrasi.");

  const db = database();
  const asset = await db.query<{ id: string }>("SELECT id FROM assets WHERE id = $1 AND is_active = true", [assetId]);
  if (!asset.rows[0]) throw new SyncError("Pilih rekening aktif.");

  const id = randomUUID();
  const res = await db.query<{ id: string }>(
    `INSERT INTO sync_source_mappings (id, provider, account_hint, asset_id, updated_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (provider, account_hint)
     DO UPDATE SET asset_id = EXCLUDED.asset_id, updated_at = now()
     RETURNING id`,
    [id, provider, cleanHint, assetId],
  );
  return { id: res.rows[0].id };
}

export async function deleteSyncSourceMapping(id: string): Promise<void> {
  await requireOwnerSession();
  assertUuid(id);
  if (!(await syncSchemaReady())) return;
  await database().query("DELETE FROM sync_source_mappings WHERE id = $1", [id]);
}

export async function submitWalletRecap(input: {
  assetId: string;
  physicalMinor: string;
  mode: "expense" | "income" | "adjustment";
  categoryId?: string;
  note?: string;
  idempotencyKey: string;
}): Promise<{ balanced: boolean; activityId?: string; differenceMinor: string }> {
  await requireOwnerSession();
  assertUuid(input.assetId);
  assertUuid(input.idempotencyKey);
  const physical = assertStoredMinor(parseMinor(input.physicalMinor));
  if (physical < 0n) throw new SyncError("Saldo fisik tidak boleh negatif.");

  const assets = await listAssets(false);
  const asset = assets.find((item) => item.id === input.assetId && item.isActive);
  if (!asset) throw new SyncError("Pilih akun aktif terlebih dahulu.");

  const plan = planWalletRecap(BigInt(asset.balanceMinor), physical);
  if (plan.status === "balanced") {
    return { balanced: true, differenceMinor: "0" };
  }

  const nowIso = new Date().toISOString();
  const defaultNote =
    plan.status === "shortage"
      ? "Rekap sisa dompet (pengeluaran harian tunai)"
      : "Rekap sisa dompet (kelebihan fisik)";
  const note = input.note?.trim() || defaultNote;

  let draft: ActivityDraft;
  if (input.mode === "adjustment") {
    draft =
      plan.status === "shortage"
        ? {
            kind: "adjustment",
            amountMinor: plan.absDifferenceMinor,
            sourceAssetId: asset.id,
            adjustmentReason: "reconciliation",
            occurredAt: nowIso,
            note,
          }
        : {
            kind: "adjustment",
            amountMinor: plan.absDifferenceMinor,
            destinationAssetId: asset.id,
            adjustmentReason: "reconciliation",
            occurredAt: nowIso,
            note,
          };
  } else if (plan.status === "shortage") {
    draft = {
      kind: "expense",
      amountMinor: plan.absDifferenceMinor,
      sourceAssetId: asset.id,
      categoryId: input.categoryId || undefined,
      occurredAt: nowIso,
      note,
    };
  } else {
    draft = {
      kind: "income",
      amountMinor: plan.absDifferenceMinor,
      destinationAssetId: asset.id,
      categoryId: input.categoryId || undefined,
      occurredAt: nowIso,
      note,
    };
  }

  const activityId = await postActivity(draft, input.idempotencyKey);
  return { balanced: false, activityId, differenceMinor: plan.differenceMinor };
}
