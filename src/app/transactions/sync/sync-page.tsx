import { SyncWorkspace, type SyncView } from "@/components/sync/sync-workspace";
import { PageReady } from "@/components/shared/layout/page-ready";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { readSyncWorkspace } from "@/lib/sync/service";
import "./sync.css";

/** Draft email, Cocokkan saldo, dan Sumber email membaca data yang sama. */
export async function syncPage(view: SyncView) {
  const [workspace, assets, categories] = await Promise.all([
    readSyncWorkspace(),
    listAssets(false),
    listCatalog("transactionCategories", false),
  ]);
  return <><PageReady /><SyncWorkspace view={view} workspace={workspace} assets={assets} categories={categories} /></>;
}
