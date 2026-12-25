import { ImportWorkspace } from "@/components/import-workspace";
import { listImportBatches } from "@/lib/imports/service";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Impor" };

export default async function TransactionsImportsPage() {
  const [assets, categories, batches] = await Promise.all([
    listAssets(false),
    listCatalog("transactionCategories", false),
    listImportBatches(),
  ]);
  return <><PageReady /><ImportWorkspace assets={assets} categories={categories} initialBatches={batches} /></>;
}

