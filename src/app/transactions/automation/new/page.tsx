import { AutomationBuilder } from "@/components/automation/automation-builder";
import { readGeneralAutomation } from "@/lib/automation/composable-service";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Buat otomatisasi" };

export default async function NewAutomationPage() {
  // Builder routes only read configuration; reconciliation belongs to the workspace.
  const data = await readGeneralAutomation();
  return <><PageReady /><AutomationBuilder categories={data.categories} /></>;
}
