import { requireOwnerSession } from "@/lib/auth/session";
import { listAuditLogs } from "@/lib/audit/service";
import { ActivityLogWorkspace } from "@/components/settings/activity-log-workspace";
import { SettingsDetailHeader } from "@/components/settings/settings-detail-header";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log aktivitas" };

export default async function SettingsActivityLogPage() {
  await requireOwnerSession();
  const initial = await listAuditLogs({ limit: 50, direction: "desc" }, { includeStats: true });

  return (
    <div className="page settings-page settings-audit-page">
      <PageReady />
      <SettingsDetailHeader
        title="Log Aktivitas"
        description="Jejak kronologis seluruh aksi transaksi, rekening, katalog, investasi, sinkronisasi email, impor/ekspor, dan keamanan akun."
      />
      <ActivityLogWorkspace initial={initial} />
    </div>
  );
}
