import { TransactionsView } from "@/components/transactions-view";
import "./transactions.css";
import { listActivities } from "@/lib/finance/service";
import { activityTotals, monthlyExpenses } from "@/lib/finance/summary";
import { reconcilePageNavigation } from "@/lib/automation/reconcile";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transaksi" };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ detail?: string | string[] }> }) {
  const requested = (await searchParams).detail;
  const detailId = typeof requested === "string" ? requested : null;
  await reconcilePageNavigation();
  const [activities, monthly, totals, detail] = await Promise.all([
    listActivities(false, 51),
    monthlyExpenses(),
    activityTotals(),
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
      />
    </>
  );
}
