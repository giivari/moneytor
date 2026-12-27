"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { WorkspaceInstance, WorkspaceRule } from "@/lib/automation/composable-facade";
import { describeRule, type AutomationBook } from "@/lib/automation/rule-text";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { BusyLabel } from "../shared/ui/busy-label";
import { DetailPanel, type DetailAction } from "../shared/ui/detail-panel";
import { useInspector } from "../shared/ui/inspector";
import { afterBackLayer, usesBackLayer } from "../shared/ui/use-back-layer";
import { runStatusNames } from "./automation-shared";

export type RuleActions = {
  /** Menghasilkan true bila tersimpan. */ onStatus: (rule: WorkspaceRule, command: "pause" | "resume" | "archive" | "restore") => Promise<boolean>;
  onSkip: (item: WorkspaceInstance) => Promise<boolean>;
};

/** Pertanyaan di dalam panel, menggantikan tombolnya. */
export function PanelQuestion({ label, text, yes, busyText, danger = false, pending, onYes, onNo }: {
  label: string; text: string; yes: string; busyText: string; danger?: boolean; pending: boolean; onYes: () => void; onNo: () => void;
}) {
  return <div className="finance-confirm" role="alertdialog" aria-label={label}>
    <p>{text}</p>
    <div className="detail-actions">
      <button type="button" className={danger ? "finance-danger" : "finance-secondary"} disabled={pending} aria-busy={pending} onClick={onYes}><BusyLabel busy={pending} busyText={busyText}>{yes}</BusyLabel></button>
      <button type="button" className="finance-secondary" autoFocus disabled={pending} onClick={onNo}>Kembali</button>
    </div>
  </div>;
}

/** Isi panel rincian satu aturan: fakta, Ubah, Jeda, kejadian terakhir, dan Arsipkan. */
export function AutomationRulePanel({ rule, book, next, today, pending, error, onStatus, onSkip }: RuleActions & {
  rule: WorkspaceRule; book: AutomationBook; /** Kejadian berikutnya yang sudah terjadwal. */ next?: WorkspaceInstance; today: string; pending: boolean; error?: string;
}) {
  const { close } = useInspector();
  const router = useRouter();
  const [asking, setAsking] = useState<"archive" | "skip" | null>(null);
  const about = describeRule(rule, book), runs = book.runs[rule.key] ?? [], day = (at: string) => dayText(dayKey(at), today, true);
  const edit: DetailAction = { label: "Ubah", onClick: () => {
    const href = `/transactions/automation/${rule.id}/edit${rule.storage === "general" ? "" : `?source=${rule.storage}`}`;
    if (!usesBackLayer()) return router.push(href);
    close();
    afterBackLayer(() => router.push(href));
  } };
  const change = (command: "pause" | "resume" | "archive" | "restore") => () => void onStatus(rule, command);
  const archived = rule.status === "archived";
  const switchStatus: DetailAction = archived ? { label: "Pulihkan", onClick: change("restore") } : rule.status === "active" ? { label: "Jeda", onClick: change("pause") } : { label: "Lanjutkan", onClick: change("resume") };
  const fact = (label: string, value: string | null | undefined) => value ? [{ label, value }] : [];
  return <DetailPanel
    caption="Nominal"
    amount={about?.fixed ?? about?.amount ?? "—"}
    facts={[
      ...fact("Berjalan", about && [about.runs, about.time].filter(Boolean).join(", ")),
      ...(about?.conditions ? fact("Syarat", `${about.conditions} syarat`) : []),
      ...fact("Berikutnya", next ? day(next.at) : rule.status === "active" ? null : "Tidak berjalan"),
      ...fact("Berakhir", about?.endsOn && dayText(about.endsOn, today, true)),
      ...fact("Dari akun", about?.from),
      ...fact("Ke akun", about?.to),
      ...fact("Kategori", about?.category),
      ...fact("Cara mencatat", about && (about.asks ? "Minta konfirmasi" : "Langsung dicatat")),
      ...fact("Kategori otomatisasi", rule.categoryName),
      ...fact("Catatan", about?.note),
    ]}
    primary={archived ? switchStatus : edit}
    secondary={[archived ? edit : switchStatus]}
    quiet={archived ? [] : [
      ...(next?.canSkip ? [{ label: "Lewati jadwal berikutnya", onClick: () => setAsking("skip") }] : []),
      { label: "Arsipkan aturan", tone: "danger" as const, onClick: () => setAsking("archive") },
    ]}
    fold={runs.length ? { label: "Terakhir berjalan", open: true, content: <dl className="detail-facts automation-runs">{runs.map((run) => <div key={run.at}><dt>{day(run.at)}</dt><dd>{runStatusNames[run.status] ?? run.status}</dd></div>)}</dl> } : undefined}
    disabled={pending}
    error={error}
    confirm={asking === "archive" ? <PanelQuestion label="Arsipkan aturan" text={`“${rule.title}” berhenti berjalan. Riwayatnya tetap tersimpan dan aturannya bisa dipulihkan.`} yes="Arsipkan" busyText="Menyimpan…" pending={pending} onNo={() => setAsking(null)} onYes={change("archive")} />
      : asking === "skip" && next ? <PanelQuestion label="Lewati jadwal berikutnya" text={`Jadwal ${day(next.at)} dilewati tanpa mencatat transaksi. Jadwal sesudahnya tetap berjalan.`} yes="Lewati" busyText="Menyimpan…" pending={pending} onNo={() => setAsking(null)}
        onYes={() => void onSkip(next).then((done) => { if (done) setAsking(null); })} /> : undefined}
  />;
}
