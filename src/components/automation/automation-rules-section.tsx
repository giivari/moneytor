"use client";

import { useState } from "react";
import { CaretRight } from "@phosphor-icons/react";
import type { WorkspaceInstance, WorkspaceRule } from "@/lib/automation/composable-facade";
import { describeRule, type AutomationBook } from "@/lib/automation/rule-text";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { ListFilterControl } from "../shared/list/list-filter-control";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { Chip } from "../shared/ui/ui";
import { AutomationRulePanel, type RuleActions } from "./automation-rule-panel";
import { RuleMark, ruleStatusNames } from "./automation-shared";

export type RuleView = "all" | "active" | "paused" | "archived";
const VIEWS = [{ value: "all", label: "Semua" }, { value: "active", label: "Aktif" }, { value: "paused", label: "Dijeda" }, { value: "archived", label: "Diarsipkan" }] as const;

/** Yang paling dekat jadwalnya di atas; yang tidak berjalan di bawah, menurut nama. */
function byNextRun(rules: readonly WorkspaceRule[], nextOf: Record<string, WorkspaceInstance>) {
  const rank = (rule: WorkspaceRule) => nextOf[rule.key]?.at ?? (rule.status === "active" ? "8" : "9");
  return [...rules].sort((a, b) => rank(a).localeCompare(rank(b)) || a.title.localeCompare(b.title, "id") || a.key.localeCompare(b.key));
}

/** Semua aturan. Ketuk barisnya untuk rincian; di ponsel tiap baris punya satu sakelar jalan atau jeda. */
export function AutomationRulesSection({ rules, book, nextOf, view, onView, today, pending, errorOf, onStatus, onSkip }: RuleActions & {
  rules: readonly WorkspaceRule[]; book: AutomationBook; nextOf: Record<string, WorkspaceInstance>; view: RuleView; onView: (view: RuleView) => void;
  today: string; pending: boolean; errorOf: (id: string) => string;
}) {
  const shown = byNextRun(rules.filter((rule) => view === "all" ? rule.status !== "archived" : rule.status === view), nextOf);
  return <section className="surface automation-rules" aria-label="Aturan otomatisasi">
    <div className="card-head"><h2>{view === "archived" ? <><span className="wide-only">Aturan</span><span className="phone-only">Aturan yang diarsipkan</span></> : "Aturan"}</h2>
      <div className="wide-only"><ListFilterControl value={view} onChange={onView} label="Status aturan" options={VIEWS} /></div></div>
    {!shown.length ? <p className="finance-empty-inline">{rules.length ? "Tidak ada aturan pada pilihan ini." : "Belum ada aturan. Buat aturan untuk transaksi yang berulang, misalnya gaji atau langganan."}</p> : <>
      <div className="list-head automation-rule wide-only" aria-hidden="true"><span>Nama</span><span>Berjalan</span><span>Nominal</span><span>Status</span></div>
      <div className="list-rows">{shown.map((rule) => {
        const about = describeRule(rule, book), next = nextOf[rule.key], error = errorOf(rule.id);
        const context = [rule.categoryName, about?.kind, about?.route, about?.asks && "minta konfirmasi"].filter(Boolean).join(" · ");
        const soon = next ? `Berikutnya ${dayText(dayKey(next.at), today)}` : rule.status === "active" ? about?.time ? "Belum ada jadwal" : "Saat transaksinya dicatat" : "Tidak berjalan";
        const line = [rule.status === "active" ? about?.runs : ruleStatusNames[rule.status], about?.fixed ?? (about?.asks && about.amount === "Diisi saat konfirmasi" ? "nominal diisi nanti" : about?.amount)].filter(Boolean).join(" · ");
        return <InspectorRow as="div" key={rule.key} id={`rule:${rule.key}`} title={rule.title} subtitle={`${about?.kind ?? "Transaksi"} otomatis · ${ruleStatusNames[rule.status]}`} className="list-row automation-rule"
          detail={<AutomationRulePanel rule={rule} book={book} next={next} today={today} pending={pending} error={error} onStatus={onStatus} onSkip={onSkip} />}>
          <RuleMark rule={rule} book={book} />
          <span className="list-copy">
            <InspectorRowButton className="list-cut"><strong title={rule.title}>{rule.title}</strong></InspectorRowButton>
            <small className="list-cut wide-only" title={context}>{context}</small>
            <small className="list-cut phone-only">{line}</small>
          </span>
          <span className="list-copy wide-only"><span className="list-cut">{about?.runs ?? "—"}</span><small className="list-cut">{soon}</small></span>
          <span className="automation-amount wide-only">{about?.fixed ? <FinancialAmount value={about.fixed} /> : <small>{about?.amount}</small>}</span>
          <span className="wide-only"><Chip tone={rule.status === "active" ? "positive" : "neutral"}>{ruleStatusNames[rule.status]}</Chip></span>
          <CaretRight className="wide-only" size={ICON_SM} aria-hidden="true" />
          {rule.status !== "archived" && <RuleSwitch rule={rule} disabled={pending} onStatus={onStatus} />}
          {error && <p className="finance-error phone-only" role="alert">{error}</p>}
        </InspectorRow>;
      })}</div></>}
  </section>;
}

/** Sakelar ponsel: langsung berpindah, dan kembali ke posisi semula bila gagal disimpan. */
function RuleSwitch({ rule, disabled, onStatus }: { rule: WorkspaceRule; disabled: boolean; onStatus: RuleActions["onStatus"] }) {
  const active = rule.status === "active";
  // Posisi yang baru dipilih berlaku sampai data aturannya sendiri berubah.
  const [chosen, setChosen] = useState<boolean | null>(null), [seen, setSeen] = useState(active);
  if (seen !== active) { setSeen(active); setChosen(null); }
  return <span className="row-switch phone-only"><input type="checkbox" role="switch" aria-label={`Jalankan ${rule.title}`} checked={chosen ?? active} disabled={disabled} onChange={(event) => {
    const to = event.target.checked;
    setChosen(to);
    void onStatus(rule, to ? "resume" : "pause").then((saved) => { if (!saved) setChosen(null); });
  }} /></span>;
}
