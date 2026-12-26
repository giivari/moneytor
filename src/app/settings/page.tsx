import { AppLink as Link } from "@/components/shared/layout/app-link";
import { requireOwnerSession } from "@/lib/auth/session";
import { securityOverview } from "@/lib/auth/service";
import { listCatalog } from "@/lib/repositories/catalogs";
import { folderGroups, folders } from "@/components/shared/layout/navigation";
import { PageHeader } from "@/components/shared/layout/page-header";
import { SettingsCategories } from "@/components/settings/settings-categories";
import { SettingsLinkStatus } from "@/components/settings/settings-link-status";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setelan" };

/** Dengan panel terbuka (>= 1280px) halaman ini menampilkan Kategori; selain itu daftar semua pilihan (folder-panel.css). */
export default async function SettingsPage() {
  const session = await requireOwnerSession();
  const [security, categories] = await Promise.all([securityOverview(session), listCatalog("transactionCategories", true)]);
  const notes: Record<string, string> = {
    "/settings/security/passkeys": `${security.credentials.length} aktif`,
    "/settings/security/recovery": `${security.recoveryRemaining} tersisa`,
  };
  return <div className="page settings-page"><PageReady />
    <PageHeader title={<><span className="panel-closed-only">Setelan</span><span className="panel-open-only">Kategori</span></>} />
    <nav className="settings-list panel-closed-only" aria-label="Semua setelan">
      {folderGroups(folders.settings!).map(({ title, views }) => <section key={title} aria-label={title}>
        <h2 className="folder-group-title">{title}</h2>
        <div className="settings-list-group">{views.map((item) => <Link key={item.href} href={item.href} className="settings-list-row">
          <span>{item.label}</span>{notes[item.href] && <small>{notes[item.href]}</small>}<SettingsLinkStatus />
        </Link>)}</div>
      </section>)}
    </nav>
    <div className="panel-open-only"><SettingsCategories items={categories} /></div>
  </div>;
}
