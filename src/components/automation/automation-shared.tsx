import { ArrowsLeftRight, ArrowUUpLeft, CalendarBlank, CheckCircle, SkipForward } from "@phosphor-icons/react";
import type { WorkspaceInstance, WorkspaceRule } from "@/lib/automation/composable-facade";
import { activityClassification, financialStateLabel } from "@/lib/automation/review-domain";
import { describeRule, type AutomationBook } from "@/lib/automation/rule-text";
import { CategoryMark, Mark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";

export const ruleStatusNames: Record<string, string> = { active: "Aktif", paused: "Dijeda", archived: "Diarsipkan" };
export const runStatusNames: Record<string, string> = { posted: "Tercatat", skipped: "Dilewati", voided: "Dibatalkan" };
export const statusLabel = (item: WorkspaceInstance) => financialStateLabel(activityClassification(item).financialState);
export const statusTone = (item: WorkspaceInstance) => activityClassification(item).financialState === "source_voided" ? "negative" as const
  : item.status === "posted" ? "positive" as const : ["failed", "review_required"].includes(item.status) ? "warning" as const : "neutral" as const;

/** Nominal yang ditampilkan: selisih alokasi bila ada, selain itu nominal kejadiannya. */
export function activityValue(item: WorkspaceInstance): { minor: string | null; label: string } {
  if (!item.allocation) return { minor: item.amount, label: item.review?.decision === "declined_allocation" ? "Belum dialokasikan" : "" };
  const difference = BigInt(item.allocation.differenceMinor);
  const minor = difference > 0n ? difference.toString() : difference < 0n ? (-difference).toString() : item.allocation.recognizedMinor;
  return { minor, label: item.review?.assessmentStale ? "Hitungan terakhir" : difference > 0n ? "Tambahan" : difference < 0n ? "Kelebihan" : "" };
}

/** Ikon aturan: kategorinya, atau pemicunya bila tidak berkategori. */
export function RuleMark({ rule, book }: { rule: WorkspaceRule | undefined; book: AutomationBook }) {
  const about = rule && describeRule(rule, book);
  if (about?.categoryRoot) return <CategoryMark rootId={about.categoryRoot} />;
  const Icon = about?.actionKind === "transfer" || rule?.triggerSource === "transaction_posted" ? ArrowsLeftRight : CalendarBlank;
  return <Mark tint="transactions"><Icon size={ICON_SM} /></Mark>;
}

export function RunMark({ status }: { status: string }) {
  const Icon = status === "posted" ? CheckCircle : status === "skipped" ? SkipForward : ArrowUUpLeft;
  return <Mark><Icon size={ICON_SM} /></Mark>;
}
