import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { requireOwnerSession } from "@/lib/auth/session";
import { inDatabaseTransaction } from "@/lib/db/pool";
import { assertUuid } from "@/lib/domain/catalog";
import { DRAFT_ALREADY_RECORDED } from "@/lib/domain/idempotency";
import { assertStoredMinor, parseMinor } from "@/lib/domain/money";
import { planMultiSplitBill, planSplitBill } from "@/lib/domain/split-bill";
import { insertAssetOnClient } from "@/lib/repositories/assets";
import { LifecycleError } from "@/lib/repositories/lifecycle";
import { postActivityInTransaction } from "./service";

export type SplitBillEntry = Readonly<{
  reimbursedMinor: string;
  person?: string;
  receivableAssetId?: string;
}>;

export type SplitBillRequest = Readonly<{
  sourceAssetId: string;
  /** Principal paid from the source account (personal share + all fronted shares), without charges. */
  totalMinor: string;
  /** Single-friend fronted amount (legacy/shorthand). Omit when `splits` is provided. */
  reimbursedMinor?: string;
  /** Atomic 1-to-N friend splits. When provided, takes precedence over single-friend fields. */
  splits?: readonly SplitBillEntry[];
  occurredAt: string;
  categoryId?: string;
  charges?: readonly { typeId: string; amountMinor: string }[];
  person?: string;
  note?: string;
  /** Existing receivable account for single-friend shorthand; when omitted one is reused or created for the currency. */
  receivableAssetId?: string;
  /** Marks the personal share only; the fronted shares are transfers. */
  nonRoutine?: boolean;
}>;

export type SplitBillTransferResult = Readonly<{
  transferActivityId: string;
  receivableAssetId: string;
  receivableCreated: boolean;
  person?: string;
}>;

export type SplitBillResult = Readonly<{
  personalActivityId: string | null;
  transferActivityId: string;
  receivableAssetId: string;
  receivableCreated: boolean;
  /** Populated for structured `splits` requests (1..N friends). */
  transfers?: readonly SplitBillTransferResult[];
}>;

/** Deterministic UUID per sub-operation so each posting has its own idempotency record under one master key. */
export function derivedKey(key: string, part: string): string {
  const h = createHash("sha256").update(`${key}:${part}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function receivableFor(
  client: PoolClient,
  sourceAssetId: string,
  source: { currency: string; asset_type_id: string; asset_group_id: string | null },
  options: { receivableAssetId?: string; person?: string; useNamedReceivable: boolean },
  txCache: Map<string, string>,
): Promise<{ id: string; created: boolean }> {
  if (options.receivableAssetId) {
    assertUuid(options.receivableAssetId);
    const row = (await client.query<{ asset_class: string; is_active: boolean; currency_code: string }>(
      "SELECT asset_class,is_active,currency_code FROM assets WHERE id=$1 FOR SHARE", [options.receivableAssetId])).rows[0];
    if (!row || !row.is_active || row.asset_class !== "receivable" || row.currency_code !== source.currency || options.receivableAssetId === sourceAssetId) {
      throw new Error("Akun piutang harus akun piutang aktif dengan mata uang yang sama.");
    }
    return { id: options.receivableAssetId, created: false };
  }
  const person = (options.person ?? "").trim();
  if (options.useNamedReceivable && person) {
    const wanted = person.toLowerCase();
    const cached = txCache.get(wanted);
    if (cached) return { id: cached, created: false };
    const targetTitle = `piutang · ${wanted}`;
    const existingNamed = await client.query<{ id: string }>(
      `SELECT id FROM assets
       WHERE asset_class='receivable' AND is_active AND currency_code=$1 AND id<>$2
         AND LOWER(TRIM(display_name)) IN ($3, $4)
       ORDER BY created_at, id LIMIT 1`,
      [source.currency, sourceAssetId, targetTitle, wanted],
    );
    if (existingNamed.rows[0]) {
      txCache.set(wanted, existingNamed.rows[0].id);
      return { id: existingNamed.rows[0].id, created: false };
    }
    const id = await insertAssetOnClient(client, {
      displayName: `Piutang · ${person}`.slice(0, 120),
      currency: source.currency, assetTypeId: source.asset_type_id, assetGroupId: source.asset_group_id ?? undefined,
      normallyLiquid: false, normallySpendable: false, openingAmountMinor: 0n, openingEffectiveAt: new Date(),
      note: `Talangan split bill untuk ${person}`.slice(0, 1000), assetClass: "receivable",
    });
    txCache.set(wanted, id);
    return { id, created: true };
  }
  const genericKey = "__generic__";
  const cachedGeneric = txCache.get(genericKey);
  if (cachedGeneric) return { id: cachedGeneric, created: false };
  const existing = await client.query<{ id: string }>(
    "SELECT id FROM assets WHERE asset_class='receivable' AND is_active AND currency_code=$1 AND id<>$2 ORDER BY created_at,id LIMIT 1",
    [source.currency, sourceAssetId]);
  if (existing.rows[0]) {
    txCache.set(genericKey, existing.rows[0].id);
    return { id: existing.rows[0].id, created: false };
  }
  const id = await insertAssetOnClient(client, {
    displayName: source.currency === "IDR" ? "Piutang & Talangan" : `Piutang & Talangan (${source.currency})`,
    currency: source.currency, assetTypeId: source.asset_type_id, assetGroupId: source.asset_group_id ?? undefined,
    normallyLiquid: false, normallySpendable: false, openingAmountMinor: 0n, openingEffectiveAt: new Date(),
    note: "Akun penampung uang talangan / split bill yang belum diganti.", assetClass: "receivable",
  });
  txCache.set(genericKey, id);
  return { id, created: true };
}

/** Personal expense + 1..N fronted-share transfers + receivable accounts in ONE transaction under ONE idempotency key. */
export async function postSplitBill(request: SplitBillRequest, key: string): Promise<SplitBillResult> {
  await requireOwnerSession();
  assertUuid(key); assertUuid(request.sourceAssetId);
  const charges = (request.charges ?? []).map((c) => ({ typeId: c.typeId, amountMinor: assertStoredMinor(parseMinor(c.amountMinor)).toString() }));
  const chargesMinor = charges.reduce((sum, c) => sum + BigInt(c.amountMinor), 0n);
  const totalMinor = assertStoredMinor(parseMinor(request.totalMinor));
  const note = (request.note ?? "").trim();

  const isStructured = Array.isArray(request.splits);
  const normalizedSplits = isStructured
    ? request.splits!.map((entry) => ({
        reimbursedMinor: assertStoredMinor(parseMinor(entry.reimbursedMinor)),
        person: (entry.person ?? "").trim(),
        receivableAssetId: entry.receivableAssetId,
      }))
    : [{
        reimbursedMinor: assertStoredMinor(parseMinor(request.reimbursedMinor ?? "")),
        person: (request.person ?? "").trim(),
        receivableAssetId: request.receivableAssetId,
      }];

  const plan = isStructured
    ? planMultiSplitBill({ totalMinor, splits: normalizedSplits, chargesMinor })
    : planSplitBill({ totalMinor, reimbursedMinor: normalizedSplits[0].reimbursedMinor, chargesMinor });

  const payload = isStructured
    ? {
        sourceAssetId: request.sourceAssetId,
        totalMinor: request.totalMinor,
        occurredAt: request.occurredAt,
        categoryId: request.categoryId,
        charges,
        note,
        splits: normalizedSplits.map((s) => ({
          reimbursedMinor: s.reimbursedMinor.toString(),
          person: s.person,
          receivableAssetId: s.receivableAssetId,
        })),
        nonRoutine: request.nonRoutine || undefined,
      }
    : { ...request, nonRoutine: request.nonRoutine || undefined, charges, totalMinor: request.totalMinor, person: normalizedSplits[0].person, note };

  const requestHash = createHash("sha256").update(JSON.stringify({ operation: "split-bill", payload })).digest("hex");

  return inDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
    const prior = (await client.query<{ request_hash: string; personal_activity_id: string | null; transfer_activity_id: string; receivable_asset_id: string; receivable_created: boolean }>(
      "SELECT * FROM split_bill_operations WHERE idempotency_key=$1", [key])).rows[0];
    if (prior) {
      if (prior.request_hash !== requestHash) throw new LifecycleError("Kunci permintaan sudah digunakan untuk perubahan lain");
      if (!isStructured) {
        return { personalActivityId: prior.personal_activity_id, transferActivityId: prior.transfer_activity_id,
          receivableAssetId: prior.receivable_asset_id, receivableCreated: prior.receivable_created };
      }
      const transferKeys = normalizedSplits.map((_, idx) => derivedKey(key, `transfer:${idx}`));
      const rows = (await client.query<{ idempotency_key: string; result_activity_id: string; destination_asset_id: string }>(
        `SELECT fo.idempotency_key, fo.result_activity_id, fa.destination_asset_id
         FROM finance_operations fo
         JOIN financial_activities fa ON fa.id = fo.result_activity_id
         WHERE fo.idempotency_key = ANY($1::uuid[])`,
        [transferKeys],
      )).rows;
      const byKey = new Map(rows.map((r) => [r.idempotency_key, r]));
      const transfers: SplitBillTransferResult[] = normalizedSplits.map((entry, idx) => {
        const hit = byKey.get(transferKeys[idx]);
        return {
          transferActivityId: hit?.result_activity_id ?? prior.transfer_activity_id,
          receivableAssetId: hit?.destination_asset_id ?? prior.receivable_asset_id,
          receivableCreated: idx === 0 ? prior.receivable_created : false,
          ...(entry.person ? { person: entry.person } : {}),
        };
      });
      return {
        personalActivityId: prior.personal_activity_id,
        transferActivityId: prior.transfer_activity_id,
        receivableAssetId: prior.receivable_asset_id,
        receivableCreated: prior.receivable_created,
        transfers,
      };
    }

    // Kunci yang sama sudah dipakai pencatatan biasa (form atau tombol "Catat" pada draft).
    if ((await client.query("SELECT 1 FROM finance_operations WHERE idempotency_key=$1", [key])).rowCount) throw new LifecycleError(DRAFT_ALREADY_RECORDED);

    const source = (await client.query<{ currency: string; asset_type_id: string; asset_group_id: string | null; is_active: boolean }>(
      "SELECT currency_code AS currency,asset_type_id,asset_group_id,is_active FROM assets WHERE id=$1 FOR UPDATE", [request.sourceAssetId])).rows[0];
    if (!source?.is_active) throw new Error("Akun sumber tidak ditemukan atau tidak aktif");

    const txCache = new Map<string, string>();
    const resolvedReceivables: { id: string; created: boolean }[] = [];
    for (const entry of normalizedSplits) {
      resolvedReceivables.push(
        await receivableFor(client, request.sourceAssetId, source, {
          receivableAssetId: entry.receivableAssetId,
          person: entry.person,
          useNamedReceivable: isStructured,
        }, txCache),
      );
    }

    let personalActivityId: string | null = null;
    if (plan.personalMinor > 0n) {
      personalActivityId = await postActivityInTransaction(client, { kind: "expense", amountMinor: plan.personalMinor.toString(),
        sourceAssetId: request.sourceAssetId, categoryId: request.categoryId, charges, occurredAt: request.occurredAt, note: note || undefined, nonRoutine: request.nonRoutine || undefined },
      derivedKey(key, "personal"));
    }

    const transfers: SplitBillTransferResult[] = [];
    for (let idx = 0; idx < normalizedSplits.length; idx++) {
      const entry = normalizedSplits[idx];
      const receivable = resolvedReceivables[idx];
      const transferNote = `Talangan${entry.person ? ` ${entry.person}` : ""}${note ? ` · ${note}` : ""}`.slice(0, 1000);
      const transferKey = isStructured ? derivedKey(key, `transfer:${idx}`) : derivedKey(key, "transfer");
      const transferActivityId = await postActivityInTransaction(client, {
        kind: "transfer",
        amountMinor: entry.reimbursedMinor.toString(),
        sourceAssetId: request.sourceAssetId,
        destinationAssetId: receivable.id,
        occurredAt: request.occurredAt,
        note: transferNote,
      }, transferKey);
      transfers.push({
        transferActivityId,
        receivableAssetId: receivable.id,
        receivableCreated: receivable.created,
        ...(entry.person ? { person: entry.person } : {}),
      });
    }

    const anyCreated = transfers.some((t) => t.receivableCreated);
    await client.query(`INSERT INTO split_bill_operations (idempotency_key,request_hash,personal_activity_id,transfer_activity_id,receivable_asset_id,receivable_created)
      VALUES ($1,$2,$3,$4,$5,$6)`, [key, requestHash, personalActivityId, transfers[0].transferActivityId, transfers[0].receivableAssetId, anyCreated]);

    if (!isStructured) {
      return {
        personalActivityId,
        transferActivityId: transfers[0].transferActivityId,
        receivableAssetId: transfers[0].receivableAssetId,
        receivableCreated: transfers[0].receivableCreated,
      };
    }
    return {
      personalActivityId,
      transferActivityId: transfers[0].transferActivityId,
      receivableAssetId: transfers[0].receivableAssetId,
      receivableCreated: anyCreated,
      transfers,
    };
  });
}
