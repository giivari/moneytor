import "server-only";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { requireOwnerSession } from "@/lib/auth/session";
import { dateOnly, jakartaToday, scheduledAt } from "@/lib/automation/schedule";
import { database, inDatabaseTransaction } from "@/lib/db/pool";
import { parseAssetTerms } from "@/lib/domain/asset-terms";
import { assertUuid } from "@/lib/domain/catalog";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { assertStoredMinor, parseMinor } from "@/lib/domain/money";
import { postActivityInTransaction } from "@/lib/finance/service";
import type { AssetClass } from "@/lib/finance/types";
import { SyncError, type SyncAdminFeeConfirmation, type SyncAdminFeeSchedule, type SyncBankAdminFeeItem } from "./types";

type Reader = Pick<Pool | PoolClient, "query">;
const ADMIN_CATEGORY_KEYS = ["fees_bank_admin", "bank_admin_fee"];

type RecordedFee = { ids: string[]; latestId: string; amountMinor: string; occurredAt: string; on: string };

/**
 * Satu-satunya aturan "biaya admin bulan ini sudah dicatat", dipakai layar dan pemeriksaan sebelum mencatat. Yang dihitung adalah
 * transaksi aktif dengan akun, kategori, dan bulan Jakarta yang cocok, dari mana pun asalnya: manual, jadwal, draft email, atau impor.
 */
async function readRecordedFees(reader: Reader, assetIds: string[], month: string): Promise<Map<string, RecordedFee>> {
  const result = await (reader as Pool).query<{ source_asset_id: string; id: string; amount_minor: string; occurred_at: Date }>(
    `SELECT f.source_asset_id, f.id, f.base_amount_minor::text AS amount_minor, f.occurred_at
     FROM financial_activities f
     JOIN transaction_categories c ON c.id = f.category_id
     WHERE f.status = 'posted'
       AND f.kind = 'expense'
       AND c.system_key = ANY($3::text[])
       AND to_char(f.occurred_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = $2
       AND f.source_asset_id = ANY($1::uuid[])
     ORDER BY f.occurred_at DESC, f.id DESC`,
    [assetIds, month, ADMIN_CATEGORY_KEYS],
  );
  const recorded = new Map<string, RecordedFee>();
  for (const row of result.rows) {
    const known = recorded.get(row.source_asset_id);
    if (known) known.ids.push(row.id);
    else recorded.set(row.source_asset_id, { ids: [row.id], latestId: row.id, amountMinor: row.amount_minor, occurredAt: row.occurred_at.toISOString(), on: jakartaToday(row.occurred_at) });
  }
  return recorded;
}

/** Jadwal biaya admin yang aktif. `nextOn` hanya dari kejadian yang sudah dibuat mesin jadwal; null bila belum ada, tidak pernah ditebak. */
async function readSchedules(reader: Reader, assetIds: string[]): Promise<Map<string, SyncAdminFeeSchedule>> {
  const result = await (reader as Pool).query<{ source_asset_id: string; next_on: string | null }>(
    `SELECT r.source_asset_id, min(o.local_date)::text AS next_on
     FROM recurring_transaction_rules r
     JOIN transaction_categories c ON c.id = r.category_id
     LEFT JOIN recurring_transaction_occurrences o ON o.rule_id = r.id
       AND o.status IN ('upcoming', 'due', 'pending_confirmation') AND o.local_date >= $3::date
     WHERE r.status = 'active' AND r.kind = 'expense' AND c.system_key = ANY($2::text[]) AND r.source_asset_id = ANY($1::uuid[])
       AND (r.end_on IS NULL OR r.end_on >= $3::date)
     GROUP BY r.source_asset_id`,
    [assetIds, ADMIN_CATEGORY_KEYS, jakartaToday()],
  );
  return new Map(result.rows.map((row) => [row.source_asset_id, { nextOn: row.next_on }]));
}

/** Pemanggil wajib memeriksa sesi pemilik lebih dulu (lihat readSyncWorkspace). */
export async function readBankAdminFeesStatus(): Promise<SyncBankAdminFeeItem[]> {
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

  const ids = configured.map((item) => item.row.id);
  const [recordedByAsset, schedules] = await Promise.all([
    readRecordedFees(db, ids, jakartaToday().slice(0, 7)),
    readSchedules(db, ids),
  ]);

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
        schedule: schedules.get(row.id) ?? null,
        recordedThisMonth: Boolean(match),
        recordedActivityId: match?.latestId ?? null,
        recordedOccurredAt: match?.occurredAt ?? null,
        recordedOn: match?.on ?? null,
      };
    })
    .sort((a, b) => Number(a.recordedThisMonth) - Number(b.recordedThisMonth) || a.assetName.localeCompare(b.assetName));
}

/** Belum ada yang dicatat: pemilik harus melihat `confirmation` lalu mengirim ulang dengan kodenya. */
export class AdminFeeConfirmationRequired extends SyncError {
  readonly confirmation: SyncAdminFeeConfirmation;
  constructor(confirmation: SyncAdminFeeConfirmation) {
    super(confirmation.recorded ? "Biaya admin bulan itu sudah dicatat." : "Rekening ini punya jadwal biaya admin otomatis.");
    this.confirmation = confirmation;
  }
}

export async function recordBankAdminFee(input: {
  assetId: string;
  amountMinor: string;
  occurredOn: string;
  note?: string;
  idempotencyKey: string;
  /** Kode dari AdminFeeConfirmationRequired; hanya sah untuk keadaan yang ditampilkan saat itu. */
  confirmation?: string;
}): Promise<{ activityId: string }> {
  await requireOwnerSession();
  assertUuid(input.assetId);
  assertUuid(input.idempotencyKey);
  const amount = assertStoredMinor(parseMinor(input.amountMinor));
  if (amount <= 0n) throw new SyncError("Nominal biaya admin harus lebih dari nol.");
  try {
    dateOnly(input.occurredOn);
  } catch {
    throw new SyncError("Pilih tanggal potong biaya admin yang valid.");
  }
  const month = input.occurredOn.slice(0, 7);

  const activityId = await inDatabaseTransaction(async (client) => {
    // Kunci akun membuat dua pencatatan bersamaan bergantian, sehingga yang kedua melihat hasil yang pertama.
    const asset = (await client.query<{ display_name: string }>(
      "SELECT display_name FROM assets WHERE id = $1 AND is_active AND asset_class = 'asset' FOR UPDATE",
      [input.assetId],
    )).rows[0];
    if (!asset) throw new SyncError("Rekening aset aktif tidak ditemukan.");
    const category = (await client.query<{ id: string }>(
      `SELECT id FROM transaction_categories
       WHERE applies_to = 'expense' AND is_active = true AND system_key = ANY($1::text[])
       ORDER BY (system_key = 'fees_bank_admin') DESC, id ASC
       LIMIT 1`,
      [ADMIN_CATEGORY_KEYS],
    )).rows[0];
    // Tanpa kategori ini pencatatannya tidak akan pernah terbaca sebagai "sudah dicatat".
    if (!category) throw new SyncError("Kategori biaya admin sedang nonaktif. Aktifkan lagi di Setelan, bagian kategori transaksi, lalu coba lagi.");

    // Permintaan yang sudah berhasil lalu terkirim ulang bukan pencatatan kedua; idempotensi mengembalikan hasil pertamanya.
    const replayed = (await client.query("SELECT 1 FROM finance_operations WHERE idempotency_key = $1", [input.idempotencyKey])).rowCount;
    if (!replayed) {
      const recorded = (await readRecordedFees(client, [input.assetId], month)).get(input.assetId);
      const schedule = (await readSchedules(client, [input.assetId])).get(input.assetId) ?? null;
      if (recorded || schedule) {
        const token = createHash("sha256")
          .update(JSON.stringify([input.assetId, month, amount.toString(), recorded?.ids ?? [], schedule]))
          .digest("hex");
        if (input.confirmation !== token) {
          throw new AdminFeeConfirmationRequired({
            token,
            month,
            recorded: recorded ? { count: recorded.ids.length, on: recorded.on, amountMinor: recorded.amountMinor } : null,
            schedule,
          });
        }
      }
    }
    return postActivityInTransaction(
      client,
      {
        kind: "expense",
        amountMinor: amount.toString(),
        sourceAssetId: input.assetId,
        categoryId: category.id,
        occurredAt: scheduledAt(input.occurredOn, "12:00"),
        note: input.note?.trim() || `Biaya admin bulanan · ${asset.display_name}`,
      },
      input.idempotencyKey,
    );
  });
  return { activityId };
}
