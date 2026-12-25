import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/auth/session";
import { listCatalog } from "@/lib/repositories/catalogs";
import { catalogSection } from "@/lib/settings/catalog-sections";
import { CatalogManager } from "@/components/catalog-manager";
import { SettingsDetailHeader } from "@/components/settings/settings-detail-header";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ catalog: string }> }) {
  return { title: catalogSection((await params).catalog)?.title };
}

export default async function CatalogDetailPage({ params }: { params: Promise<{ catalog: string }> }) {
  await requireOwnerSession();
  const section = catalogSection((await params).catalog);
  if (!section) notFound();
  const items = await listCatalog(section.catalog, true);
  return <div className="page settings-page settings-detail-page"><PageReady />
    <SettingsDetailHeader title={section.title} description={section.description} />
    <CatalogManager catalog={section.catalog} items={items} />
  </div>;
}
