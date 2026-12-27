import { TransactionsView } from "@/components/transactions-view";
import "./transactions.css";
import { redirect } from "next/navigation";
import { listActivities, readLatestActivity } from "@/lib/finance/service";
import { readAnalytics } from "@/lib/analytics/service";
import { activityTotals } from "@/lib/finance/summary";
import { reconcilePageNavigation } from "@/lib/automation/reconcile";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transaksi" };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ detail?: string | string[] }> }) {
  const requested = (await searchParams).detail;
  const detailId = typeof requested === "string" ? requested : null;
  await reconcilePageNavigation();
  const [activities, report, totals, detail] = await Promise.all([
    listActivities(false, 51),
    readAnalytics({ period: { kind: "current_month" }, includeContext: false, routineOnly: true }).catch(() => null),
    activityTotals(),
    detailId && UUID.test(detailId) ? readLatestActivity(detailId) : null,
  ]);
  // Tautan lama, misalnya dari riwayat draft: koreksi membuat id baru, jadi yang dibuka selalu versi terakhirnya.
  if (detail && detail.id !== detailId) redirect(`/transactions?detail=${detail.id}`);
  return (
    <>
      <PageReady />
      <TransactionsView
        activities={activities}
        detail={detailId ? { id: detailId, item: detail } : null}
        report={report}
        totals={totals}
      />
    </>
  );
}
