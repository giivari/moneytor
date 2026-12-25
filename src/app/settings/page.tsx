import { AppLink as Link } from "@/components/shared/layout/app-link";
import { ChartLineUp, Buildings, ClockCounterClockwise, CreditCard, Database, Devices, EnvelopeSimple, Key, Lifebuoy, ListBullets, Receipt, SquaresFour, Wallet } from "@phosphor-icons/react/dist/ssr";
import { requireOwnerSession } from "@/lib/auth/session";
import { securityOverview } from "@/lib/auth/service";
import { catalogSections } from "@/lib/settings/catalog-sections";
import { FolderRow } from "@/components/shared/layout/folder-panel";
import { SettingsLinkStatus } from "@/components/settings/settings-link-status";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setelan" };
const catalogIcons = [ListBullets, Receipt, Wallet, SquaresFour, Buildings, CreditCard, ChartLineUp];
function SettingsRow({ href, title, detail, icon, tone }: { href: string; title: string; detail: string; icon: React.ReactNode; tone: string }) {
  return <Link href={href} className="settings-nav-row" data-tone={tone}>
    <span className="settings-nav-icon" aria-hidden="true">{icon}</span>
    <span className="settings-nav-copy"><strong>{title}</strong><small>{detail}</small></span>
    <SettingsLinkStatus />
  </Link>;
}

export default async function SettingsPage() {
  const session = await requireOwnerSession();
  const security = await securityOverview(session);
  return <div className="page settings-page settings-overview-page"><PageReady />
    <header className="page-heading settings-heading"><div><h1>Setelan</h1><p>Pilihan keuangan & keamanan.</p></div></header>
    <FolderRow />
    <div className="settings-overview-grid">
      <section className="settings-nav-section" aria-labelledby="settings-finance-title"><h2 id="settings-finance-title">Keuangan</h2>
        <div className="settings-nav-group">{catalogSections.map((item, index) => {
          const Icon = catalogIcons[index];
          return <SettingsRow key={item.slug} href={`/settings/catalogs/${item.slug}`} title={item.title} detail={item.summary} tone={item.tone} icon={<Icon size={20} />} />;
        })}
          <SettingsRow href="/settings/sync" title="Sumber email" detail="Email yang dibaca, pemetaan rekening & skrip Gmail" tone="cyan" icon={<EnvelopeSimple size={20} />} />
          <SettingsRow href="/settings/data" title="Ekspor data" detail="Unduh e-Statement PDF, Excel (.xlsx), CSV & snapshot JSON" tone="blue" icon={<Database size={20} />} />
        </div>
      </section>
      <section className="settings-nav-section" aria-labelledby="settings-security-title"><h2 id="settings-security-title">Keamanan</h2>
        <div className="settings-nav-group">
          <SettingsRow href="/settings/security/passkeys" title="Passkeys" detail={`${security.credentials.length} aktif`} tone="violet" icon={<Key size={20} />} />
          <SettingsRow href="/settings/security/recovery" title="Kode pemulihan" detail={`${security.recoveryRemaining} tersisa`} tone="amber" icon={<Lifebuoy size={20} />} />
          <SettingsRow href="/settings/security/sessions" title="Sesi" detail="Kelola akses browser" tone="cyan" icon={<Devices size={20} />} />
          <SettingsRow href="/settings/activity-log" title="Log Aktivitas" detail="Riwayat aksi transaksi, akun, sinkronisasi & keamanan" tone="teal" icon={<ClockCounterClockwise size={20} />} />
        </div>
      </section>
    </div>
  </div>;
}
