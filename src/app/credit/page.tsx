import { financeSnapshot } from "@/lib/finance/summary";
import { CreditOverview } from "@/components/credit-overview";
import "./credit.css";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export default async function CreditPage() {
  const snapshot = await financeSnapshot({ includeRecent: false, includeExpenses: false });
  return <><PageReady /><CreditOverview snapshot={snapshot} /></>;
}
