import { AppLink as Link } from "@/components/shared/layout/app-link";
import { requireOwnerSession } from "@/lib/auth/session";
import { securityOverview } from "@/lib/auth/service";
import { readScreenLock } from "@/lib/auth/screen-lock";
import { listCatalog } from "@/lib/repositories/catalogs";
import { folderGroups, folders } from "@/components/shared/layout/navigation";
import { SettingsCategories } from "@/components/settings/settings-categories";
import { SettingsLinkStatus } from "@/components/settings/settings-link-status";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setelan" };

/** Mulai 768px halaman ini menampilkan Kategori; di ponsel daftar semua pilihan (folder-panel.css). */
export default async function SettingsPage() {
  const session = await requireOwnerSession();
  const [security, categories, screenLock] = await Promise.all([securityOverview(session), listCatalog("transactionCategories", true), readScreenLock()]);
  const notes: Record<string, string> = {
    "/settings/security/passkeys": `${security.credentials.length} aktif`,
    "/settings/security/pin": screenLock.hasPin ? "Aktif" : "Belum dibuat",
    "/settings/security/sessions": `${security.sessions.length} perangkat`,
    "/settings/security/recovery": `${security.recoveryRemaining} tersisa`,
  };
  return <div className="page settings-page"><PageReady />
    <SettingsCategories items={categories} title={<><span className="phone-only">Setelan</span><span className="wide-only">Kategori</span></>}>
    <nav className="settings-list phone-only" aria-label="Semua setelan">
      {folderGroups(folders.settings!).map(({ title, views }) => <section key={title} className={views.every((item) => item.laptop) ? "wide-only" : undefined} aria-label={title}>
        <h2 className="folder-group-title">{title}</h2>
        <div className="settings-list-group">{views.map((item) => <Link key={item.href} href={item.href} className={item.laptop ? "settings-list-row wide-only" : "settings-list-row"}>
          <span>{item.label}</span>{notes[item.href] && <small>{notes[item.href]}</small>}<SettingsLinkStatus />
        </Link>)}</div>
      </section>)}
    </nav>
    </SettingsCategories>
  </div>;
}
