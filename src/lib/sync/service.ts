import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { requireOwnerSession } from "@/lib/auth/session";
import { jakartaToday } from "@/lib/automation/schedule";
import { database, inDatabaseTransaction } from "@/lib/db/pool";
import { tablesReady } from "@/lib/db/readiness";
import { parseAssetTerms } from "@/lib/domain/asset-terms";
import { assertUuid } from "@/lib/domain/catalog";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { assertStoredMinor, parseMinor } from "@/lib/domain/money";
import { postActivity, postActivityInTransaction } from "@/lib/finance/service";
import type { ActivityDraft, AssetClass } from "@/lib/finance/types";
import { listAssets } from "@/lib/repositories/assets";
import {
  extractMerchantSearchTokens,
  normalizeMerchantSignature,
  parentCategorySystemKey,
  suggestCategoryKeyFromMerchant,
} from "./category-suggest";
import { buildDynamicGmailQuery, normalizeSenderDomain, resolveProviderDefaultDomain } from "./domain-config";
import { buildMergedEnrichment, planWalletRecap, shouldAutoMergeShopee } from "./merge";
import { parseSyncEmail } from "./parsers";
import {
  SYNC_PROVIDERS,
  SyncError,
  type RawEmailPayload,
  type SyncBankAdminFeeItem,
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

export async function readActiveSyncDomains(client?: PoolClient): Promise<{
  domains: string[];
  customDomains: string[];
  gmailQuery: string;
}> {
  if (!(await syncSchemaReady(client))) {
    return { ...buildDynamicGmailQuery([]), customDomains: [] };
  }
  try {
    const db = client ?? database();
    const res = await db.query<{ provider: SyncProvider; sender_domain: string }>(
      `SELECT DISTINCT m.provider, m.sender_domain
       FROM sync_source_mappings m
       JOIN assets a ON a.id = m.asset_id
       WHERE m.is_enabled = true AND a.is_active = true`,
    );
    const activeDomains: string[] = [];
    const customSet = new Set<string>();
    for (const row of res.rows) {
      if (row.provider === "custom") {
        if (row.sender_domain) {
          activeDomains.push(row.sender_domain);
          customSet.add(row.sender_domain);
        }
      } else {
        const domain = row.sender_domain || resolveProviderDefaultDomain(row.provider);
        if (domain) activeDomains.push(domain);
      }
    }
    // Always include Shopee alongside bank sync so Shopee order auto-merge remains active.
    if (activeDomains.length > 0 && !activeDomains.includes("shopee.co.id")) {
      activeDomains.push("shopee.co.id");
    }
    return {
      ...buildDynamicGmailQuery(activeDomains),
      customDomains: Array.from(customSet).sort(),
    };
  } catch {
    return { ...buildDynamicGmailQuery([]), customDomains: [] };
  }
}

async function resolveSuggestedAssetId(
  client: PoolClient,
  provider: SyncProvider,
  accountHint: string | null,
  senderDomain?: string | null,
): Promise<string | null> {
  const domainKey = senderDomain?.trim().toLowerCase() ?? "";

  if (accountHint) {
    const exact = await client.query<{ asset_id: string }>(
      `SELECT m.asset_id FROM sync_source_mappings m
       JOIN assets a ON a.id = m.asset_id
       WHERE m.provider = $1 AND m.sender_domain = $2 AND m.account_hint = $3
         AND m.is_enabled = true AND a.is_active = true
       LIMIT 1`,
      [provider, provider === "custom" ? domainKey : "", accountHint],
    );
    if (exact.rows[0]) return exact.rows[0].asset_id;
  }

  const fallback = await client.query<{ asset_id: string }>(
    `SELECT m.asset_id FROM sync_source_mappings m
     JOIN assets a ON a.id = m.asset_id
     WHERE m.provider = $1 AND m.sender_domain = $2 AND m.account_hint = ''
       AND m.is_enabled = true AND a.is_active = true
     LIMIT 1`,
    [provider, provider === "custom" ? domainKey : ""],
  );
  if (fallback.rows[0]) return fallback.rows[0].asset_id;

  // Fallback otomatis ke safe_suffix rekening aktif jika hanya ada satu akun yang cocok.
  if (accountHint && /^[0-9]{3,4}$/.test(accountHint)) {
    const suffixMatch = await client.query<{ id: string }>(
      `SELECT id FROM assets
       WHERE is_active = true AND safe_suffix IS NOT NULL
         AND right(safe_suffix, length($1)) = $1
       LIMIT 2`,
      [accountHint],
    );
    if (suffixMatch.rows.length === 1) {
      return suffixMatch.rows[0].id;
    }
  }
  return null;
}

async function resolveSuggestedCategoryId(
  client: PoolClient,
  kind: SyncDraftKind,
  merchantName: string,
  extraText?: string | null,
): Promise<string | null> {
  if (kind === "transfer") return null;
  const signature = normalizeMerchantSignature(merchantName);
  if (signature.length >= 4) {
    const exactMatch = await client.query<{ category_id: string }>(
      `SELECT f.category_id
       FROM financial_activities f
       JOIN transaction_categories c ON c.id = f.category_id
       WHERE f.status = 'posted' AND f.kind = $1 AND c.is_active = true
         AND f.note ILIKE $2
       ORDER BY f.occurred_at DESC
       LIMIT 1`,
      [kind, `%${signature}%`],
    );
    if (exactMatch.rows[0]) return exactMatch.rows[0].category_id;
  }

  const tokens = extractMerchantSearchTokens(merchantName);
  if (tokens.length > 0) {
    const tokenMatch = await client.query<{ category_id: string }>(
      `SELECT f.category_id
       FROM financial_activities f
       JOIN transaction_categories c ON c.id = f.category_id
       WHERE f.status = 'posted' AND f.kind = $1 AND c.is_active = true
         AND f.note ILIKE ANY($2::text[])
       ORDER BY f.occurred_at DESC
       LIMIT 1`,
      [kind, tokens.map((token) => `%${token}%`)],
    );
    if (tokenMatch.rows[0]) return tokenMatch.rows[0].category_id;
  }

  const suggestedKey = suggestCategoryKeyFromMerchant(kind, merchantName, extraText);
  if (!suggestedKey) return null;
  const fallbackParentKey = parentCategorySystemKey(suggestedKey);
  const keyCandidates = fallbackParentKey ? [suggestedKey, fallbackParentKey] : [suggestedKey];
  const catalogMatch = await client.query<{ id: string }>(
    `SELECT id
     FROM transaction_categories
     WHERE is_active = true
       AND applies_to = $1
       AND system_key = ANY($2::text[])
     ORDER BY CASE WHEN system_key = $3 THEN 0 ELSE 1 END
     LIMIT 1`,
    [kind, keyCandidates, suggestedKey],
  );
  return catalogMatch.rows[0]?.id ?? null;
}

export type IngestResult =
  | { status: "created"; draftId: string }
  | { status: "merged"; draftId: string }
  | { status: "duplicate"; draftId: string }
  | { status: "ignored"; reason: string };

/** Mem-parsing payload email dan memasukkan draft ke sync_drafts (idempoten & auto-merge Shopee). */
export async function ingestSyncEmail(
  payload: RawEmailPayload,
  options?: { allowAnyCustomDomain?: boolean },
): Promise<IngestResult> {
  if (!(await syncSchemaReady())) {
    throw new SyncError("Skema sinkronisasi belum dimigrasi (jalankan migrasi terbaru).");
  }
  const activeConfig = await readActiveSyncDomains();
  const parsed = parseSyncEmail(payload, {
    customDomains: activeConfig.customDomains,
    allowAnyCustomDomain: options?.allowAnyCustomDomain,
  });
  if (!parsed) {
    return { status: "ignored", reason: "Format email belum dikenali." };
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
        const suggestedCategory = await resolveSuggestedCategoryId(
          client,
          "expense",
          enriched.merchantName,
          enriched.enrichmentNote,
        );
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
      resolveSuggestedAssetId(client, parsed.provider, parsed.accountHint, parsed.senderDomain),
      resolveSuggestedCategoryId(client, parsed.kind, finalMerchant, finalEnrichment),
    ]);

    const newId = randomUUID();
    await client.query(
      `INSERT INTO sync_drafts
        (id, external_key, provider, sender_domain, kind, status, occurred_at, amount_minor, fee_minor, currency_code,
         merchant_name, reference_code, account_hint, suggested_asset_id, suggested_category_id, note, enrichment_note)
       VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        newId,
        parsed.externalKey,
        parsed.provider,
        parsed.senderDomain ?? null,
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

async function readBankAdminFeesStatus(): Promise<SyncBankAdminFeeItem[]> {
  const db = database();
  const assetRes = await db.query<{
    id: string;
    display_name: string;
    currency_code: string;
    exponent: number;
    note: string | null;
    asset_class: AssetClass;
  }>(
    `SELECT a.id, a.display_name, a.currency_code, c.minor_unit_exponent AS exponent, a.note, a.asset_class
     FROM assets a
     JOIN currencies c ON c.code = a.currency_code
     WHERE a.is_active = true AND a.asset_class = 'asset'
     ORDER BY a.display_name`,
  );

  const configured = assetRes.rows
    .map((row) => {
      if (isCreditAsset({ assetClass: row.asset_class }) || isReceivableAsset({ assetClass: row.asset_class })) {
        return null;
      }
      const terms = parseAssetTerms(row.note);
      if (terms.adminFeeMinor <= 0n) return null;
      return { row, terms };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (configured.length === 0) return [];

  const monthKey = jakartaToday().slice(0, 7);
  const recordedRes = await db.query<{
    id: string;
    source_asset_id: string;
    occurred_at: Date;
  }>(
    `SELECT DISTINCT ON (f.source_asset_id) f.id, f.source_asset_id, f.occurred_at
     FROM financial_activities f
     JOIN transaction_categories c ON c.id = f.category_id
     WHERE f.status = 'posted'
       AND f.kind = 'expense'
       AND c.system_key IN ('fees_bank_admin', 'bank_admin_fee')
       AND to_char(f.occurred_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = $1
       AND f.source_asset_id = ANY($2::uuid[])
     ORDER BY f.source_asset_id, f.occurred_at DESC`,
    [monthKey, configured.map((item) => item.row.id)],
  );

  const recordedByAsset = new Map<string, { id: string; occurredAt: string }>();
  for (const row of recordedRes.rows) {
    recordedByAsset.set(row.source_asset_id, { id: row.id, occurredAt: row.occurred_at.toISOString() });
  }

  return configured
    .map(({ row, terms }) => {
      const match = recordedByAsset.get(row.id);
      return {
        assetId: row.id,
        assetName: row.display_name,
        currency: row.currency_code,
        exponent: row.exponent,
        adminFeeMinor: terms.adminFeeMinor.toString(),
        autoPostAdminFee: terms.autoPostAdminFee,
        recordedThisMonth: Boolean(match),
        recordedActivityId: match?.id ?? null,
        recordedOccurredAt: match?.occurredAt ?? null,
      };
    })
    .sort((a, b) => Number(a.recordedThisMonth) - Number(b.recordedThisMonth) || a.assetName.localeCompare(b.assetName));
}

export async function readSyncWorkspace(): Promise<SyncWorkspaceData> {
  await requireOwnerSession();
  const bankAdminFees = await readBankAdminFeesStatus();
  if (!(await syncSchemaReady())) {
    return { ready: false, pendingCount: 0, drafts: [], mappings: [], bankAdminFees };
  }
  const db = database();
  const [pendingRes, resolvedRes, mappingRes, domainInfo] = await Promise.all([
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
      sender_domain: string;
      label: string | null;
      is_enabled: boolean;
      account_hint: string;
      asset_id: string;
      asset_name: string;
      updated_at: Date;
    }>(
      `SELECT m.id, m.provider, m.sender_domain, m.label, m.is_enabled,
              m.account_hint, m.asset_id, a.display_name AS asset_name, m.updated_at
       FROM sync_source_mappings m
       JOIN assets a ON a.id = m.asset_id
       WHERE a.is_active = true
       ORDER BY m.provider, m.sender_domain, m.account_hint`,
    ),
    readActiveSyncDomains(),
  ]);

  const pending = pendingRes.rows.map(toDraftRecord);
  if (pending.some((d) => !d.suggestedCategoryId && d.kind !== "transfer")) {
    const categoryKeyRows = await db.query<{
      id: string;
      system_key: string;
      applies_to: "income" | "expense";
    }>(
      `SELECT id, system_key, applies_to
       FROM transaction_categories
       WHERE is_active = true AND system_key IS NOT NULL`,
    );
    const categoryByKey = new Map<string, string>();
    for (const row of categoryKeyRows.rows) {
      categoryByKey.set(`${row.applies_to}:${row.system_key}`, row.id);
    }
    for (const draft of pending) {
      if (draft.suggestedCategoryId || draft.kind === "transfer") continue;
      const suggestedKey = suggestCategoryKeyFromMerchant(draft.kind, draft.merchantName, draft.enrichmentNote);
      if (!suggestedKey) continue;
      const fallbackParentKey = parentCategorySystemKey(suggestedKey);
      draft.suggestedCategoryId =
        categoryByKey.get(`${draft.kind}:${suggestedKey}`) ??
        (fallbackParentKey ? categoryByKey.get(`${draft.kind}:${fallbackParentKey}`) : undefined) ??
        null;
    }
  }
  const resolved = resolvedRes.rows.map(toDraftRecord);
  const mappings: SyncSourceMapping[] = mappingRes.rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    senderDomain: row.sender_domain,
    label: row.label,
    isEnabled: row.is_enabled,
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
    bankAdminFees,
    activeDomains: domainInfo.domains,
    gmailQuery: domainInfo.gmailQuery,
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
    const locked = await client.query<{
      status: string;
      confirmed_activity_id: string | null;
      merchant_name: string;
    }>(
      "SELECT status, confirmed_activity_id, merchant_name FROM sync_drafts WHERE id = $1 FOR UPDATE",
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
    if (input.kind !== "transfer" && input.categoryId) {
      await client.query(
        `UPDATE sync_drafts
         SET suggested_category_id = $4
         WHERE id <> $1
           AND status = 'pending'
           AND kind = $2
           AND lower(btrim(merchant_name)) = lower(btrim($3))`,
        [input.id, input.kind, row.merchant_name, input.categoryId],
      );
    }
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

export async function linkConfirmedSyncDraft(input: {
  id: string;
  activityId: string;
  kind?: string;
  categoryId?: string;
}): Promise<{ ok: true }> {
  await requireOwnerSession();
  assertUuid(input.id);
  assertUuid(input.activityId);
  if (!(await syncSchemaReady())) throw new SyncError("Skema sinkronisasi belum dimigrasi.");

  return inDatabaseTransaction(async (client) => {
    const locked = await client.query<{ status: string; confirmed_activity_id: string | null; merchant_name: string }>(
      "SELECT status, confirmed_activity_id, merchant_name FROM sync_drafts WHERE id = $1 FOR UPDATE",
      [input.id],
    );
    const row = locked.rows[0];
    if (!row) throw new SyncError("Draft sinkronisasi tidak ditemukan.");
    if (row.status === "confirmed") {
      if (row.confirmed_activity_id && row.confirmed_activity_id !== input.activityId) {
        throw new SyncError("Draft ini sudah terhubung dengan transaksi lain.");
      }
      return { ok: true };
    }
    if (row.status !== "pending") {
      throw new SyncError("Draft ini sudah diproses sebelumnya.");
    }

    const actRes = await client.query<{ id: string }>(
      "SELECT id FROM financial_activities WHERE id = $1 AND status = 'posted'",
      [input.activityId],
    );
    if (!actRes.rows[0]) {
      throw new SyncError("Transaksi hasil pencatatan tidak ditemukan.");
    }

    await client.query(
      `UPDATE sync_drafts
       SET status = 'confirmed',
           confirmed_activity_id = $2,
           resolved_at = now()
       WHERE id = $1`,
      [input.id, input.activityId],
    );
    if ((input.kind === "expense" || input.kind === "income") && input.categoryId) {
      assertUuid(input.categoryId);
      await client.query(
        `UPDATE sync_drafts
         SET suggested_category_id = $4
         WHERE id <> $1
           AND status = 'pending'
           AND kind = $2
           AND lower(btrim(merchant_name)) = lower(btrim($3))`,
        [input.id, input.kind, row.merchant_name, input.categoryId],
      );
    }
    return { ok: true };
  });
}

export async function recordBankAdminFee(input: {
  assetId: string;
  amountMinor: string;
  occurredOn: string;
  note?: string;
  idempotencyKey: string;
}): Promise<{ activityId: string }> {
  await requireOwnerSession();
  assertUuid(input.assetId);
  assertUuid(input.idempotencyKey);
  const amount = assertStoredMinor(parseMinor(input.amountMinor));
  if (amount <= 0n) throw new SyncError("Nominal biaya admin harus lebih dari nol.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn)) {
    throw new SyncError("Pilih tanggal potong biaya admin yang valid.");
  }

  const assets = await listAssets(false);
  const asset = assets.find((item) => item.id === input.assetId && item.isActive && item.assetClass === "asset");
  if (!asset) throw new SyncError("Rekening aset aktif tidak ditemukan.");

  const catRes = await database().query<{ id: string }>(
    `SELECT id FROM transaction_categories
     WHERE applies_to = 'expense' AND is_active = true
       AND system_key IN ('fees_bank_admin', 'bank_admin_fee')
     ORDER BY (system_key = 'fees_bank_admin') DESC, id ASC
     LIMIT 1`,
  );

  const activityId = await postActivity(
    {
      kind: "expense",
      amountMinor: amount.toString(),
      sourceAssetId: asset.id,
      categoryId: catRes.rows[0]?.id,
      occurredAt: `${input.occurredOn}T12:00:00+07:00`,
      note: input.note?.trim() || `Biaya admin bulanan · ${asset.displayName}`,
    },
    input.idempotencyKey,
  );
  return { activityId };
}

export async function saveSyncSourceMapping(input: {
  provider: string;
  senderDomain?: string;
  accountHint?: string;
  assetId: string;
  label?: string;
  isEnabled?: boolean;
}): Promise<{ id: string }> {
  await requireOwnerSession();
  const { provider, assetId } = input;
  if (!SYNC_PROVIDERS.includes(provider as SyncProvider)) {
    throw new SyncError("Penyedia tidak dikenal.");
  }
  assertUuid(assetId);
  const cleanHint = (input.accountHint ?? "").trim();
  if (cleanHint.length > 16 || (cleanHint && !/^[a-zA-Z0-9]+$/.test(cleanHint))) {
    throw new SyncError("Petunjuk digit rekening hanya boleh huruf/angka (maks 16 karakter).");
  }
  const normalizedDomain =
    provider === "custom" ? normalizeSenderDomain(input.senderDomain ?? "") : "";
  if (provider === "custom" && !normalizedDomain) {
    throw new SyncError("Isi domain pengirim email untuk sumber bank/e-wallet lain (contoh: bca.co.id).");
  }
  const cleanLabel = input.label?.trim().slice(0, 80) || null;
  const isEnabled = input.isEnabled ?? true;

  if (!(await syncSchemaReady())) throw new SyncError("Skema sinkronisasi belum dimigrasi.");

  const db = database();
  const asset = await db.query<{ id: string }>("SELECT id FROM assets WHERE id = $1 AND is_active = true", [assetId]);
  if (!asset.rows[0]) throw new SyncError("Pilih rekening aktif.");

  const id = randomUUID();
  const res = await db.query<{ id: string }>(
    `INSERT INTO sync_source_mappings
       (id, provider, sender_domain, label, is_enabled, account_hint, asset_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (provider, sender_domain, account_hint)
     DO UPDATE SET asset_id = EXCLUDED.asset_id,
                   label = EXCLUDED.label,
                   is_enabled = EXCLUDED.is_enabled,
                   updated_at = now()
     RETURNING id`,
    [id, provider, normalizedDomain, cleanLabel, isEnabled, cleanHint, assetId],
  );
  return { id: res.rows[0].id };
}

export async function saveAssetSyncPreference(input: {
  assetId: string;
  enabled: boolean;
  provider?: string;
  senderDomain?: string;
  accountHint?: string;
  label?: string;
}): Promise<{ id: string | null; enabled: boolean }> {
  await requireOwnerSession();
  assertUuid(input.assetId);
  if (!(await syncSchemaReady())) {
    return { id: null, enabled: false };
  }

  return inDatabaseTransaction(async (client) => {
    const assetRow = await client.query<{ id: string; is_active: boolean; safe_suffix: string | null }>(
      "SELECT id, is_active, safe_suffix FROM assets WHERE id = $1 FOR UPDATE",
      [input.assetId],
    );
    const asset = assetRow.rows[0];
    if (!asset) throw new SyncError("Rekening tidak ditemukan.");

    await client.query("DELETE FROM sync_source_mappings WHERE asset_id = $1", [input.assetId]);

    if (!input.enabled || !asset.is_active) {
      return { id: null, enabled: false };
    }

    const provider = (input.provider || "mandiri_livin") as SyncProvider;
    if (!SYNC_PROVIDERS.includes(provider)) {
      throw new SyncError("Penyedia email tidak dikenal.");
    }
    const normalizedDomain =
      provider === "custom" ? normalizeSenderDomain(input.senderDomain ?? "") : "";
    if (provider === "custom" && !normalizedDomain) {
      throw new SyncError("Isi domain pengirim email (contoh: bca.co.id).");
    }

    const hint = ((input.accountHint ?? asset.safe_suffix) || "").trim();
    if (hint.length > 16 || (hint && !/^[a-zA-Z0-9]+$/.test(hint))) {
      throw new SyncError("Akhiran rekening hanya boleh huruf/angka.");
    }
    const cleanLabel = input.label?.trim().slice(0, 80) || null;
    const id = randomUUID();

    const res = await client.query<{ id: string }>(
      `INSERT INTO sync_source_mappings
         (id, provider, sender_domain, label, is_enabled, account_hint, asset_id, updated_at)
       VALUES ($1, $2, $3, $4, true, $5, $6, now())
       ON CONFLICT (provider, sender_domain, account_hint)
       DO UPDATE SET asset_id = EXCLUDED.asset_id,
                     label = EXCLUDED.label,
                     is_enabled = true,
                     updated_at = now()
       RETURNING id`,
      [id, provider, normalizedDomain, cleanLabel, hint, input.assetId],
    );
    return { id: res.rows[0].id, enabled: true };
  });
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
