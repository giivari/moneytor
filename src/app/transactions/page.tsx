import { TransactionsView } from "@/components/transactions-view";
import "./transactions.css";
import { listActivities } from "@/lib/finance/service";
import { activityTotals, monthlyExpenses } from "@/lib/finance/summary";
import { reconcilePageNavigation } from "@/lib/automation/reconcile";
import { readAutomation } from "@/lib/automation/service";
import { readIncomeEvents } from "@/lib/automation/income-events";
import { readGeneralAutomation } from "@/lib/automation/composable-service";
import { listImportBatches } from "@/lib/imports/service";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ detail?: string | string[] }> }) {
  const requested = (await searchParams).detail;
  const detailId = typeof requested === "string" ? requested : null;
  await reconcilePageNavigation();
  const [activities, monthly, totals, schedules, income, general, assets, categories, batches, detail] = await Promise.all([
    listActivities(false, 51),
    monthlyExpenses(),
    activityTotals(),
    readAutomation([]),
    readIncomeEvents([]),
    readGeneralAutomation([]),
    listAssets(false),
    listCatalog("transactionCategories", false),
    listImportBatches(),
    detailId && UUID.test(detailId) ? listActivities(false, 1, {}, { id: detailId }) : [],
  ]);
  return (
    <>
      <PageReady />
      <TransactionsView
        activities={activities}
        detail={detailId ? { id: detailId, item: detail[0] ?? null } : null}
        monthly={monthly}
        totals={totals}
        automation={{ schedules, income, general }}
        imports={{ assets, categories, initialBatches: batches }}
      />
    </>
  );
}
