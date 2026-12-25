import { financeSnapshot } from "@/lib/finance/summary";
import { CreditOverview } from "@/components/credit-overview";
import "./credit.css";
import { folderMetadata } from "@/components/shared/layout/navigation";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) => folderMetadata("/credit", searchParams);
export default async function CreditPage() {
  const snapshot = await financeSnapshot({ includeRecent: false, includeExpenses: false });
  return <><PageReady /><CreditOverview snapshot={snapshot} /></>;
}
