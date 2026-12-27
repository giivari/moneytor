import { AssetsManager } from "@/components/assets-manager";
import { financeSnapshot } from "@/lib/finance/summary";
import { folderMetadata } from "@/components/shared/layout/navigation";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) => folderMetadata("/assets", searchParams);
export default async function AssetsPage() {
  const { assets, currencies, investment, planningReady } = await financeSnapshot({ includeRecent: false, includeExpenses: false });
  return <><PageReady /><AssetsManager assets={assets} investmentTotals={investment.totals} totals={currencies.map((item) => ({
    currency: item.currency, exponent: item.exponent, amountMinor: item.totalMinor, unpricedCount: item.unpricedCount,
    liquidMinor: item.liquidMinor, eligibleMinor: item.eligibleMinor, readyMinor: planningReady ? item.availableMinor : item.spendableMinor, liabilitiesMinor: item.liabilitiesMinor,
  }))} /></>;
}
