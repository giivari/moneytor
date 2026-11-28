import "server-only";
import { requireOwnerSession } from "@/lib/auth/session";
import { addDays, jakartaToday, occursOn, scheduledAt, type Frequency, type Schedule } from "@/lib/automation/schedule";
import { saveRule, setRuleStatus } from "@/lib/automation/service";
import { database } from "@/lib/db/pool";
import { encodeAssetTermsNote, parseAssetTerms } from "@/lib/domain/asset-terms";
import { assertUuid } from "@/lib/domain/catalog";
import { isCreditAsset } from "@/lib/domain/credit";
import type { AssetClass } from "@/lib/finance/types";

export async function hasRecurringRulesTable(): Promise<boolean> {
  try {
    const res = await database().query<{ ready: boolean }>(
      "SELECT to_regclass('recurring_transaction_rules') IS NOT NULL AS ready",
    );
    return Boolean(res.rows[0]?.ready);
  } catch {
    return false;
  }
}

export async function pauseAdminRuleIfPresent(ruleId: string): Promise<void> {
  try {
    if (!(await hasRecurringRulesTable())) return;
    const row = await database().query<{ status: string }>(
      "SELECT status FROM recurring_transaction_rules WHERE id=$1",
      [ruleId],
    );
    if (row.rows[0] && row.rows[0].status === "active") {
      await setRuleStatus(ruleId, "paused");
    }
  } catch {
    // Non-fatal: asset mutation itself already succeeded.
  }
}

/** Kategori biaya admin = entri bawaan hasil seed migrasi 019 (system_key); tidak pernah mengambil alih kategori milik pemilik. */
async function adminExpenseCategoryId(): Promise<string | undefined> {
  const found = await database().query<{ id: string }>(
    `SELECT id FROM transaction_categories
     WHERE applies_to = 'expense' AND is_active AND system_key IN ('fees_bank_admin', 'bank_admin_fee')
     ORDER BY (system_key = 'fees_bank_admin') DESC, created_at ASC, id ASC LIMIT 1`,
  );
  return found.rows[0]?.id;
}

export async function syncAssetAdminAutomation(
  assetId: string,
  previousNote?: string | null,
): Promise<void> {
  await requireOwnerSession();
  assertUuid(assetId);
  if (!(await hasRecurringRulesTable())) return;

  const assetRow = (
    await database().query<{
      id: string;
      display_name: string;
      note: string | null;
      is_active: boolean;
      asset_class: AssetClass;
    }>("SELECT id, display_name, note, is_active, asset_class FROM assets WHERE id=$1", [assetId])
  ).rows[0];
  if (!assetRow) return;

  const prevTerms = parseAssetTerms(previousNote);
  const terms = parseAssetTerms(assetRow.note);
  const isCredit = isCreditAsset({ assetClass: assetRow.asset_class });
  const candidateRuleId = terms.adminRuleId ?? prevTerms.adminRuleId;

  if (isCredit || !assetRow.is_active || terms.adminFeeMinor <= 0n || !terms.autoPostAdminFee) {
    if (candidateRuleId) {
      await pauseAdminRuleIfPresent(candidateRuleId);
    }
    return;
  }

  try {
    const frequency: Frequency = terms.adminDay === 0 ? "monthly_last_day" : "monthly_day";
    const monthDay = terms.adminDay === 0 ? undefined : terms.adminDay;
    const localTime = "08:00";
    const today = jakartaToday();
    const probeSchedule: Schedule = {
      frequency,
      monthDay: monthDay ?? null,
      weekday: null,
      localTime,
      startOn: today,
      endOn: null,
    };
    const startOn =
      occursOn(probeSchedule, today) && new Date(scheduledAt(today, localTime)) <= new Date()
        ? addDays(today, 1)
        : today;

    const categoryId = await adminExpenseCategoryId();
    const ruleInput = {
      title: `Biaya admin ${assetRow.display_name}`.slice(0, 120),
      kind: "expense" as const,
      amountMode: "fixed" as const,
      amountMinor: terms.adminFeeMinor.toString(),
      executionMode: "auto_post" as const,
      sourceAssetId: assetId,
      categoryId,
      note: `Biaya admin bulanan · ${assetRow.display_name}`,
      frequency,
      monthDay,
      localTime,
      startOn,
    };

    let existingRuleId: string | undefined;
    if (candidateRuleId) {
      const check = await database().query<{ id: string; status: string }>(
        "SELECT id, status FROM recurring_transaction_rules WHERE id=$1",
        [candidateRuleId],
      );
      if (check.rows[0]) {
        existingRuleId = check.rows[0].id;
      }
    }

    const savedRuleId = await saveRule(ruleInput, existingRuleId);
    if (existingRuleId) {
      await setRuleStatus(savedRuleId, "active");
    }

    if (savedRuleId !== terms.adminRuleId) {
      const updatedNote = encodeAssetTermsNote(terms.cleanNote, {
        adminFeeMinor: terms.adminFeeMinor,
        adminDay: terms.adminDay,
        autoPostAdminFee: terms.autoPostAdminFee,
        interestRateBps: terms.interestRateBps,
        interestTaxBps: terms.interestTaxBps,
        interestCycle: terms.interestCycle,
        interestDay: terms.interestDay,
        adminRuleId: savedRuleId,
      });
      if (!updatedNote || updatedNote.length <= 1000) {
        await database().query("UPDATE assets SET note=$2 WHERE id=$1", [assetId, updatedNote ?? null]);
      }
    }
  } catch {
    // Non-fatal if automation subsystem is unavailable; asset terms remain stored in note.
  }
}
