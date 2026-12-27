import { AutomationWorkspace } from "@/components/automation-workspace";
import { reconcileAllAutomation } from "@/lib/automation/reconcile";
import { readAutomation } from "@/lib/automation/service";
import { readIncomeEvents } from "@/lib/automation/income-events";
import { readGeneralAutomation } from "@/lib/automation/composable-service";
import { readAutomationBook } from "@/lib/automation/rule-runs";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const metadata = { title: "Otomatisasi" };
export default async function AutomationPage() {
  await reconcileAllAutomation();
  const [data,events,general] = await Promise.all([readAutomation([]),readIncomeEvents([]),readGeneralAutomation([])]);
  const book = await readAutomationBook({ schedule: data.ready, income: events.ready, general: general.ready });
  return <><PageReady /><AutomationWorkspace schedules={data} income={events} general={general} book={book} /></>;
}
