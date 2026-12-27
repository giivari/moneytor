import { financeSnapshot } from "@/lib/finance/summary";
import { isReserveSourceAsset } from "@/lib/domain/credit";
import { creditDebtThrough } from "@/lib/domain/net-worth";
import { horizonDay, planningToday } from "@/lib/domain/planning";
import { creditBillsDue } from "@/lib/domain/home-briefing";
import { budgetNonRoutineSpending, listPlanning } from "@/lib/planning/repository";
import { listCatalog } from "@/lib/repositories/catalogs";
import { PlanningManager } from "@/components/planning-manager";
import { folderMetadata } from "@/components/shared/layout/navigation";
import { PageHeader } from "@/components/shared/layout/page-header";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) => folderMetadata("/planning", searchParams);
export default async function PlanningPage() {
  const [planning, snapshot, nonRoutine, categories] = await Promise.all([
    listPlanning(),
    financeSnapshot({ includeRecent: false, includeExpenses: false }),
    budgetNonRoutineSpending(),
    listCatalog("transactionCategories", true),
  ]);
  if (!planning.ready) return <div className="page planning-page"><PageReady /><PageHeader title="Rencana" />
    <section className="surface finance-empty"><h2>Rencana belum diaktifkan di database lokal</h2>
      <p>Migrasi 007_planning.sql perlu diterapkan sebelum Anda dapat mencatat rencana. Data keuangan yang ada tetap utuh.</p></section></div>;
  const positions = snapshot.currencies.map(({ currency, exponent, liquidMinor, eligibleMinor }) => ({ currency, exponent, liquidMinor, eligibleMinor }));
  for (const plan of [...planning.budgets,...planning.goals,...planning.reserves,...planning.obligations]) {
    if (!positions.some((row) => row.currency === plan.currency)) positions.push({ currency: plan.currency,exponent: plan.exponent,liquidMinor: "0",eligibleMinor: "0" });
  }
  const sources = snapshot.assets.filter(isReserveSourceAsset)
    .map((asset) => ({ id: asset.id,name: asset.displayName,currency: asset.currency,balanceMinor: asset.balanceMinor }));
  // Credit bills due inside each horizon, from the same function financeSnapshot uses for Beranda.
  const today = planningToday(snapshot.throughDay);
  const creditDebt: Record<string, Record<number, string>> = {};
  for (const { currency } of positions) {
    creditDebt[currency] = Object.fromEntries([7, 30, 90].map((days) =>
      [days, creditDebtThrough(snapshot.assets, currency, horizonDay(today, days)).toString()]));
  }
  // Tagihan kartu untuk daftar Tagihan: hanya tampilan, dengan batas hari yang sama seperti creditDebt di atas.
  const cardBills = positions.flatMap(({ currency, exponent }) => creditBillsDue(snapshot.assets, currency, horizonDay(today, 90)).items
    .map((bill) => ({ id: `${bill.assetId}:${bill.dueIso}`, assetId: bill.assetId, name: bill.name, currency, exponent, amountMinor: bill.amountMinor.toString(), dueOn: bill.dueIso })));
  const categoryRoots = Object.fromEntries(categories.map((item) => [item.id, item.parentId ?? item.id]));
  return <><PageReady /><PlanningManager data={planning} positions={positions} sources={sources} throughDay={snapshot.throughDay} creditDebt={creditDebt} cardBills={cardBills} nonRoutine={nonRoutine} categoryRoots={categoryRoots} /></>;
}
