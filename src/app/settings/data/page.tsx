import { DataToolsWorkspace } from "@/components/settings/data-tools-workspace";
import { requireOwnerSession } from "@/lib/auth/session";
import { countActivities } from "@/lib/finance/service";
import { investmentSnapshot } from "@/lib/investments/read";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ekspor data" };

export default async function SettingsDataPage() {
  await requireOwnerSession();
  const [assets, activities, investments, providers] = await Promise.all([
    listAssets(true),
    countActivities(),
    investmentSnapshot(),
    listCatalog("providers", true),
  ]);
  return (
    <>
      <PageReady />
      <DataToolsWorkspace
        counts={{
          assets: assets.length,
          activities,
          holdings: investments.holdings.length,
          providers: providers.length,
        }}
      />
    </>
  );
}

