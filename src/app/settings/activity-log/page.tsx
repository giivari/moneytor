import { requireOwnerSession } from "@/lib/auth/session";
import { listAuditLogs } from "@/lib/audit/service";
import { ActivityLogWorkspace } from "@/components/settings/activity-log-workspace";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log aktivitas" };

export default async function SettingsActivityLogPage() {
  await requireOwnerSession();
  const initial = await listAuditLogs({ limit: 50, direction: "desc" }, { includeStats: true });

  return (
    <div className="page settings-page settings-audit-page">
      <PageReady />
      <ActivityLogWorkspace initial={initial} />
    </div>
  );
}
