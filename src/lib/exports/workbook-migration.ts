import "server-only";
import { randomUUID } from "node:crypto";
import { requireOwnerSession } from "@/lib/auth/session";
import { inDatabaseTransaction } from "@/lib/db/pool";
import { validateCatalogName } from "@/lib/domain/catalog";
import { assertStoredMinor, parseMinor } from "@/lib/domain/money";
import { assertImportFileSize } from "@/lib/imports/parser";
import { listAssets } from "@/lib/repositories/assets";
import {
  parseWorkbookAccountsSheet,
  type WorkbookAccountMigrationPreview,
} from "./format";

function jakartaToday(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function previewWorkbookAccountMigration(input: {
  fileName: string;
  contentBase64: string;
  sheetName?: string;
}): Promise<WorkbookAccountMigrationPreview & { availableSheets: string[] }> {
  await requireOwnerSession();
  const buffer = Buffer.from(input.contentBase64, "base64");
  assertImportFileSize(buffer);
  const existingAssets = await listAssets(true);
  const parsed = parseWorkbookAccountsSheet(
    buffer,
    existingAssets.map((a) => ({ id: a.id, displayName: a.displayName, currency: a.currency })),
    input.sheetName,
  );
  return {
    ...parsed,
    fileName: input.fileName.trim() || "workbook.xlsx",
  };
}

export async function commitWorkbookAccountMigration(input: {
  fileName: string;
  contentBase64: string;
  sheetName?: string;
  selectedRowNumbers: number[];
  openingEffectiveAt?: string;
}): Promise<{ createdAssetsCount: number; createdProvidersCount: number; assetIds: string[] }> {
  await requireOwnerSession();
  const preview = await previewWorkbookAccountMigration({
    fileName: input.fileName,
    contentBase64: input.contentBase64,
    sheetName: input.sheetName,
  });
  const selectedSet = new Set(input.selectedRowNumbers);
  const toCreate = preview.accounts.filter((a) => selectedSet.has(a.rowNumber) && !a.alreadyExists);
  if (toCreate.length === 0) {
    throw new Error("Pilih setidaknya satu akun baru yang belum ada di daftar aset.");
  }

  const effectiveAt = input.openingEffectiveAt ? new Date(input.openingEffectiveAt) : new Date(`${jakartaToday()}T00:00:00.000Z`);
  if (Number.isNaN(effectiveAt.getTime())) {
    throw new Error("Tanggal saldo awal tidak valid.");
  }

  return inDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('moneytor_workbook_account_migration'))");

    const typesRes = await client.query<{ id: string; system_key: string }>(
      "SELECT id, system_key FROM asset_types WHERE system_key IS NOT NULL AND is_active",
    );
    const typeByKey = new Map(typesRes.rows.map((r) => [r.system_key, r.id]));

    const groupsRes = await client.query<{ id: string; system_key: string }>(
      "SELECT id, system_key FROM asset_groups WHERE system_key IS NOT NULL AND is_active",
    );
    const groupByKey = new Map(groupsRes.rows.map((r) => [r.system_key, r.id]));

    const providersRes = await client.query<{ id: string; display_name: string }>(
      "SELECT id, display_name FROM financial_providers WHERE is_active",
    );
    const providerByNorm = new Map(
      providersRes.rows.map((r) => [r.display_name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), r.id]),
    );

    const existingAssetsRes = await client.query<{ id: string; display_name: string }>(
      "SELECT id, display_name FROM assets",
    );
    const existingNames = new Set(
      existingAssetsRes.rows.map((r) => r.display_name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()),
    );

    let createdProvidersCount = 0;
    const assetIds: string[] = [];

    for (const acc of toCreate) {
      const normName = acc.displayName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (existingNames.has(normName)) continue;

      let providerId: string | null = null;
      if (acc.inferredProviderName) {
        const normProv = acc.inferredProviderName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        providerId = providerByNorm.get(normProv) ?? null;
        if (!providerId) {
          const newProvId = randomUUID();
          await client.query(
            "INSERT INTO financial_providers (id, display_name, is_builtin, system_key) VALUES ($1, $2, false, NULL)",
            [newProvId, validateCatalogName(acc.inferredProviderName)],
          );
          providerByNorm.set(normProv, newProvId);
          providerId = newProvId;
          createdProvidersCount += 1;
        }
      }

      const assetTypeId = typeByKey.get(acc.assetTypeSystemKey) ?? typesRes.rows[0]?.id;
      if (!assetTypeId) throw new Error("Jenis aset bawaan tidak ditemukan.");
      const assetGroupId = groupByKey.get(acc.assetGroupSystemKey) ?? null;
      const openingMinor = assertStoredMinor(parseMinor(acc.openingAmountMinor));

      const assetId = randomUUID();
      await client.query(
        `INSERT INTO assets (id, display_name, provider_id, asset_type_id, asset_group_id,
          payment_network_id, currency_code, normally_liquid, normally_spendable, safe_suffix, note, asset_class)
         VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,$8,NULL,$9,'asset')`,
        [
          assetId,
          validateCatalogName(acc.displayName),
          providerId,
          assetTypeId,
          assetGroupId,
          acc.currency,
          acc.normallyLiquid,
          acc.normallySpendable,
          acc.note || null,
        ],
      );
      await client.query(
        "INSERT INTO asset_opening_states (asset_id, amount_minor, effective_at) VALUES ($1,$2,$3)",
        [assetId, openingMinor.toString(), effectiveAt],
      );
      existingNames.add(normName);
      assetIds.push(assetId);
    }

    return {
      createdAssetsCount: assetIds.length,
      createdProvidersCount,
      assetIds,
    };
  });
}
