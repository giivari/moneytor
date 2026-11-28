import "server-only";
import { requireOwnerSession } from "@/lib/auth/session";
import { database } from "@/lib/db/pool";
import { parseAssetTerms } from "@/lib/domain/asset-terms";
import { assertUuid } from "@/lib/domain/catalog";
import { hasRecurringRulesTable } from "./asset-admin-sync";

export class OpeningCorrectionError extends Error {}

export type AssetRecentActivity = Readonly<{
  id: string;
  kind: "income" | "expense" | "transfer";
  direction: "in" | "out";
  amountMinor: string;
  chargesMinor: string;
  categoryName: string | null;
  counterpartyName: string | null;
  note: string | null;
  occurredAt: string;
}>;

export type AssetDetailInfo = Readonly<{
  assetId: string;
  paymentNetworkName: string | null;
  openingEffectiveAt: string | null;
  createdAt: string;
  adminAutomationStatus: "active" | "paused" | "archived" | null;
  activitySummary: {
    activityCount: number;
    incomeMinor: string;
    /** Net spending paid from this account: expense + charges (also transfer fees, loan interest) - refunds. */
    expenseMinor: string;
    /** Refunds received against expenses paid from this account (already subtracted from expenseMinor). */
    refundMinor: string;
    transferInMinor: string;
    transferOutMinor: string;
  };
  recentActivities: AssetRecentActivity[];
}>;

export async function readAssetDetail(assetId: string): Promise<AssetDetailInfo> {
  await requireOwnerSession();
  assertUuid(assetId);

  const metaRes = await database().query<{
    id: string;
    note: string | null;
    created_at: Date;
    effective_at: Date | null;
    network_name: string | null;
  }>(
    `SELECT a.id, a.note, a.created_at, o.effective_at, pn.display_name AS network_name
     FROM assets a
     LEFT JOIN asset_opening_states o ON o.asset_id = a.id
     LEFT JOIN payment_networks pn ON pn.id = a.payment_network_id
     WHERE a.id = $1`,
    [assetId],
  );
  const metaRow = metaRes.rows[0];
  if (!metaRow) throw new OpeningCorrectionError("Aset tidak ditemukan.");

  const terms = parseAssetTerms(metaRow.note);
  let adminAutomationStatus: "active" | "paused" | "archived" | null = null;
  if (terms.adminRuleId && (await hasRecurringRulesTable())) {
    const ruleRes = await database().query<{ status: "active" | "paused" | "archived" }>(
      "SELECT status FROM recurring_transaction_rules WHERE id = $1",
      [terms.adminRuleId],
    );
    adminAutomationStatus = ruleRes.rows[0]?.status ?? null;
  }

  const summaryRes = await database().query<{
    activity_count: string;
    income_minor: string;
    expense_minor: string;
    refund_minor: string;
    transfer_in_minor: string;
    transfer_out_minor: string;
  }>(
    `SELECT
       COUNT(*)::text AS activity_count,
       COALESCE(SUM(CASE WHEN f.kind = 'income' AND f.destination_asset_id = $1 THEN f.base_amount_minor ELSE 0 END), 0)::text AS income_minor,
       COALESCE((SELECT sum(s.amount_minor) FROM spending_effects s WHERE s.asset_id = $1), 0)::text AS expense_minor,
       COALESCE((SELECT -sum(s.amount_minor) FROM spending_effects s WHERE s.asset_id = $1 AND s.effect = 'refund'), 0)::text AS refund_minor,
       COALESCE(SUM(CASE WHEN f.kind = 'transfer' AND f.destination_asset_id = $1 THEN f.base_amount_minor ELSE 0 END), 0)::text AS transfer_in_minor,
       COALESCE(SUM(CASE WHEN f.kind = 'transfer' AND f.source_asset_id = $1 THEN f.base_amount_minor ELSE 0 END), 0)::text AS transfer_out_minor
     FROM financial_activities f
     WHERE f.status = 'posted'
       AND (f.source_asset_id = $1 OR f.destination_asset_id = $1)`,
    [assetId],
  );

  const recentRes = await database().query<{
    id: string;
    kind: "income" | "expense" | "transfer";
    base_amount_minor: string;
    charges_minor: string;
    source_asset_id: string | null;
    source_name: string | null;
    destination_asset_id: string | null;
    destination_name: string | null;
    category_name: string | null;
    note: string | null;
    occurred_at: Date;
  }>(
    `SELECT
       f.id,
       f.kind,
       f.base_amount_minor::text,
       COALESCE(ch.charges_minor, 0)::text AS charges_minor,
       f.source_asset_id,
       s.display_name AS source_name,
       f.destination_asset_id,
       d.display_name AS destination_name,
       cat.display_name AS category_name,
       f.note,
       f.occurred_at
     FROM financial_activities f
     LEFT JOIN assets s ON s.id = f.source_asset_id
     LEFT JOIN assets d ON d.id = f.destination_asset_id
     LEFT JOIN transaction_categories cat ON cat.id = f.category_id
     LEFT JOIN (
       SELECT activity_id, SUM(amount_minor)::numeric AS charges_minor
       FROM activity_charges
       GROUP BY activity_id
     ) ch ON ch.activity_id = f.id
     WHERE f.status = 'posted'
       AND (f.source_asset_id = $1 OR f.destination_asset_id = $1)
     ORDER BY f.occurred_at DESC, f.id DESC
     LIMIT 6`,
    [assetId],
  );

  const sumRow = summaryRes.rows[0];
  return {
    assetId,
    paymentNetworkName: metaRow.network_name,
    openingEffectiveAt: metaRow.effective_at ? metaRow.effective_at.toISOString() : null,
    createdAt: metaRow.created_at.toISOString(),
    adminAutomationStatus,
    activitySummary: {
      activityCount: Number(sumRow?.activity_count ?? "0"),
      incomeMinor: sumRow?.income_minor ?? "0",
      expenseMinor: sumRow?.expense_minor ?? "0",
      refundMinor: sumRow?.refund_minor ?? "0",
      transferInMinor: sumRow?.transfer_in_minor ?? "0",
      transferOutMinor: sumRow?.transfer_out_minor ?? "0",
    },
    recentActivities: recentRes.rows.map((row) => {
      const isInflow = row.destination_asset_id === assetId && row.source_asset_id !== assetId;
      const totalOutflow = (BigInt(row.base_amount_minor) + BigInt(row.charges_minor)).toString();
      const counterpartyName =
        row.kind === "transfer"
          ? isInflow
            ? row.source_name
            : row.destination_name
          : null;
      return {
        id: row.id,
        kind: row.kind,
        direction: isInflow ? "in" : "out",
        amountMinor: isInflow ? row.base_amount_minor : totalOutflow,
        chargesMinor: isInflow ? "0" : row.charges_minor,
        categoryName: row.category_name,
        counterpartyName,
        note: row.note,
        occurredAt: row.occurred_at.toISOString(),
      };
    }),
  };
}
