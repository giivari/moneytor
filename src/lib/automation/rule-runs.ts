import "server-only";
import { database } from "@/lib/db/pool";
import { requireOwnerSession } from "@/lib/auth/session";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import type { AutomationBook } from "./rule-text";

/** Tiga kejadian terakhir tiap aturan. Hanya membaca. */
async function lastRuns(ready: { schedule: boolean; income: boolean; general: boolean }): Promise<AutomationBook["runs"]> {
  await requireOwnerSession();
  const sources = [
    ready.schedule && "SELECT 'schedule:'||rule_id AS key,scheduled_at AS at,status FROM recurring_transaction_occurrences WHERE status IN ('posted','skipped','voided')",
    ready.income && "SELECT 'income_event:'||rule_id,created_at,status FROM income_event_instances WHERE status IN ('posted','skipped')",
    ready.general && "SELECT 'general:'||rule_id,eligible_at,status FROM automation_instances WHERE status IN ('posted','skipped')",
  ].filter(Boolean);
  if (!sources.length) return {};
  const { rows } = await database().query<{ key: string; at: Date; status: string }>(`SELECT key,at,status FROM (
    SELECT *,row_number() OVER (PARTITION BY key ORDER BY at DESC) AS place FROM (${sources.join(" UNION ALL ")}) AS done(key,at,status)) AS ranked
    WHERE place<=3 ORDER BY key,at DESC`);
  const runs: AutomationBook["runs"] = {};
  for (const row of rows) (runs[row.key] ??= []).push({ at: row.at.toISOString(), status: row.status });
  return runs;
}

export async function readAutomationBook(ready: { schedule: boolean; income: boolean; general: boolean }): Promise<AutomationBook> {
  const [assets, categories, runs] = await Promise.all([listAssets(), listCatalog("transactionCategories", true), lastRuns(ready)]);
  return {
    assets: Object.fromEntries(assets.map((item) => [item.id, { name: item.displayName, currency: item.currency, exponent: item.exponent }])),
    categories: Object.fromEntries(categories.map((item) => [item.id, { name: item.displayName, root: item.parentId ?? item.id }])),
    runs,
  };
}
