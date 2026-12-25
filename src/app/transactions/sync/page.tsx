import { SyncWorkspace } from "@/components/sync-workspace";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { readSyncWorkspace } from "@/lib/sync/service";
import "./sync.css";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";

export default async function TransactionsSyncPage() {
  const [workspace, assets, categories] = await Promise.all([
    readSyncWorkspace(),
    listAssets(false),
    listCatalog("transactionCategories", false),
  ]);
  return <><PageReady /><SyncWorkspace workspace={workspace} assets={assets} categories={categories} /></>;
}
