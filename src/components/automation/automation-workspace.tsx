"use client";

import { useState } from "react";
import { Archive, Plus } from "@phosphor-icons/react";
import type { AutomationView } from "@/lib/automation/service";
import type { IncomeEventView } from "@/lib/automation/income-events";
import type { GeneralView } from "@/lib/automation/composable-service";
import { instanceCommand, lifecycleCommand, unifyAutomation, type WorkspaceInstance } from "@/lib/automation/composable-facade";
import { orderAutomationInstances } from "@/lib/automation/list-order";
import { activityClassification } from "@/lib/automation/review-domain";
import { describeRule, ruleOfInstances, type AutomationBook } from "@/lib/automation/rule-text";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { formatMinor, inputToMinor } from "@/lib/finance/format";
import { sortNamed } from "@/lib/list-order";
import { PageHeader } from "../shared/layout/page-header";
import { useMobileViewport } from "../shared/list/use-mobile-viewport";
import { BusyLabel } from "../shared/ui/busy-label";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_MD, ICON_SM } from "../shared/ui/icon-size";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { Kpis } from "../shared/ui/kpis";
import { ResponsiveDisclosure } from "../shared/ui/responsive-disclosure";
import { Chip } from "../shared/ui/ui";
import { AllocationReview } from "./allocation-review";
import { AutomationActivityPanel } from "./automation-activity-details";
import { automationMutation } from "./automation-builder";
import { AutomationConfirmButton } from "./automation-confirm-button";
import { AutomationConfirmSheet } from "./automation-confirm-sheet";
import { AutomationHistory } from "./automation-history";
import { AutomationRulesSection, type RuleView } from "./automation-rules-section";
import type { RuleActions } from "./automation-rule-panel";
import { activityValue, RuleMark, statusLabel, statusTone } from "./automation-shared";

const dayFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "short", year: "numeric" });

export function AutomationWorkspace({ schedules, income, general, book }: { schedules: AutomationView; income: IncomeEventView; general: GeneralView; book: AutomationBook }) {
  const { rules, instances } = unifyAutomation(schedules, income, general);
  const ruleOf = ruleOfInstances(schedules, income, general), ruleByKey = new Map(rules.map((rule) => [rule.key, rule]));
  const [view, setView] = useState<RuleView>("all");
  const [allocationReview, setAllocationReview] = useState<WorkspaceInstance | null>(null);
  const [skipping, setSkipping] = useState<WorkspaceInstance | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [categoryNames, setCategoryNames] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const { refresh, notify, reportActivity, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const phone = useMobileViewport(), locked = pending || refreshing;
  const today = dayKey(new Date());

  const attention = orderAutomationInstances(instances.filter((item) => activityClassification(item).tab === "attention"), "history", "desc");
  const upcoming = orderAutomationInstances(instances.filter((item) => activityClassification(item).tab === "upcoming" && ruleByKey.get(ruleOf[item.key] ?? "")?.status === "active"), "upcoming");
  const nextOf: Record<string, WorkspaceInstance> = {};
  for (const item of upcoming) nextOf[ruleOf[item.key]!] ??= item;
  const soonest = upcoming[0], active = rules.filter((rule) => rule.status === "active").length, archived = rules.filter((rule) => rule.status === "archived").length;
  const errorOf = (id: string) => (failure?.id === id ? failure.text : "");
  // Tanpa aturan diarsipkan yang tersisa, tampilan arsip di ponsel tidak punya jalan kembali.
  const shownView = view === "archived" && !archived ? "all" : view;

  async function run(action: string, id: string, body: Record<string, unknown> = {}, posted?: { title: string; amount: string }): Promise<boolean> {
    if (refreshing || !begin()) return false;
    setBusy(`${action}:${id}`); setFailure(null);
    try {
      const result = await automationMutation(action, { id, ...body });
      refresh();
      if (posted && result.id) reportActivity({ id: result.id, ...posted, result: "tercatat" }); else notify("Perubahan disimpan.");
      return true;
    }
    catch (cause) { setFailure({ id, text: cause instanceof Error ? cause.message : "Tindakan gagal. Coba lagi." }); refresh(); return false; }
    finally { finish(); setBusy(""); }
  }
  async function post(item: WorkspaceInstance): Promise<boolean> {
    let amountMinor: string | undefined;
    if (item.needsAmount) {
      const typed = amounts[item.key]?.trim() ?? "";
      try {
        if (!typed) throw new Error("Isi nominalnya dulu.");
        amountMinor = inputToMinor(typed, item.exponent);
        if (BigInt(amountMinor) <= 0n) throw new Error("Nominal harus lebih dari nol.");
      } catch (cause) { setFailure({ id: item.id, text: cause instanceof Error ? cause.message : "Isi nominal yang valid." }); return false; }
    }
    return run(instanceCommand(item.storage, "post"), item.id, { amountMinor }, { title: item.title, amount: formatMinor(amountMinor ?? item.amount ?? "0", item.currency, item.exponent) });
  }
  const skip = (item: WorkspaceInstance) => run(instanceCommand(item.storage, "skip"), item.id);
  const actions: RuleActions = { onStatus: (rule, command) => run(lifecycleCommand(rule.storage, command), rule.id), onSkip: skip };

  const amountField = (item: WorkspaceInstance) => item.canPost && item.needsAmount
    ? <label className="field"><span className={phone ? undefined : "sr-only"}>Nominal ({item.currency})</span><input placeholder={phone ? "0" : "Nominal"} disabled={locked} inputMode="decimal" autoComplete="off" aria-invalid={Boolean(errorOf(item.id))} aria-describedby={errorOf(item.id) ? `${item.id}-amount-error` : undefined}
      value={amounts[item.key] ?? ""} onChange={(event) => setAmounts({ ...amounts, [item.key]: event.target.value })}
      onKeyDown={phone ? undefined : (event) => { if (event.key === "Enter") void post(item); }} /></label> : null;
  const aboutItem = (item: WorkspaceInstance, brief = false) => {
    const rule = ruleByKey.get(ruleOf[item.key] ?? ""), about = rule && describeRule(rule, book);
    if (brief) return [dayText(dayKey(item.at), today), about?.route ?? item.actionMeaning].join(" · ");
    return [dayFormat.format(new Date(item.at)), about?.kind ?? item.actionMeaning, about?.route,
      item.sourceAmount && (item.review?.sourceStatus === "voided" ? "sumber dibatalkan" : `dari ${formatMinor(item.review?.currentSourceMinor ?? item.sourceAmount, item.review?.sourceCurrency ?? item.sourceCurrency ?? item.currency, item.review?.sourceExponent ?? item.sourceExponent ?? item.exponent)}`)].filter(Boolean).join(" · ");
  };
  const renderAttention = (item: WorkspaceInstance) => {
    const value = activityValue(item), context = aboutItem(item, phone), error = confirming === item.key ? "" : errorOf(item.id), extra = item.allocation?.state === "additional" && !item.review?.assessmentStale;
    const plain = ["pending_confirmation", "awaiting_confirmation", "due"].includes(item.status) && !item.allocation;
    return <InspectorRow as="div" key={item.key} id={`run:${item.key}`} title={item.title} subtitle={statusLabel(item)} className="list-row automation-attention" detail={<AutomationActivityPanel item={item} status={statusLabel(item)} />}>
      <RuleMark rule={ruleByKey.get(ruleOf[item.key] ?? "")} book={book} />
      <span className="list-copy">
        <InspectorRowButton className="list-cut"><strong title={item.title}>{item.title}</strong></InspectorRowButton>
        <small className="list-cut" title={context}>{context}</small>
      </span>
      <span className="automation-amount wide-only">{!plain && <Chip tone={statusTone(item)}>{statusLabel(item)}</Chip>}{value.label && <small>{value.label}</small>}{value.minor !== null && <FinancialAmount value={formatMinor(value.minor, item.currency, item.exponent)} />}</span>
      <div className="automation-row-actions">{extra
        ? <button type="button" className="finance-secondary" disabled={locked} onClick={() => setAllocationReview(item)}>Catat tambahan</button>
        : item.canPost ? phone
          ? <button type="button" className="finance-secondary" aria-haspopup="dialog" disabled={locked} onClick={() => { setFailure(null); setConfirming(item.key); }}>Konfirmasi</button>
          : <>{amountField(item)}<AutomationConfirmButton disabled={locked} busy={busy === `${instanceCommand(item.storage, "post")}:${item.id}`} onClick={() => void post(item)} /></>
        : <InspectorRowButton className="finance-secondary">Tinjau</InspectorRowButton>}
        {item.canSkip && !phone && <button type="button" className="row-action" disabled={locked} onClick={() => setSkipping(item)}>Lewati</button>}</div>
      {error && <p id={`${item.id}-amount-error`} className="finance-error" role="alert">{error}</p>}
    </InspectorRow>;
  };

  const confirmed = confirming ? instances.find((item) => item.key === confirming && item.canPost) : undefined;
  const placed = failure && (attention.some((item) => item.id === failure.id) || rules.some((rule) => rule.id === failure.id));
  return <div className="page automation-page">
    <PageHeader
      title="Otomatisasi"
      summary={<Kpis laptop tour="automation-summary" sets={[{ id: "automation", name: "Ringkasan otomatisasi", figures: [
        { label: "Perlu konfirmasi", value: String(attention.length), plain: true },
        { label: "Aturan aktif", value: String(active), plain: true },
        { label: "Jadwal berikutnya", value: soonest ? dayText(dayKey(soonest.at), today) : "—", plain: true, note: soonest?.title },
      ], about: "Jadwal diproses ketika moneytor dibuka. Aturan yang dipicu transaksi lain selalu minta konfirmasi. Koreksi dan pembatalan tetap lewat Transaksi." }]} />}
      actions={[
        { label: "Tambah otomatisasi", icon: <Plus size={ICON_SM} aria-hidden="true" />, href: general.ready ? "/transactions/automation/new" : undefined, disabled: !general.ready || locked, laptop: true },
        ...(archived ? [{ label: shownView === "archived" ? "Tampilkan aturan berjalan" : "Aturan yang diarsipkan", icon: <Archive size={ICON_MD} aria-hidden="true" />, onClick: () => setView(shownView === "archived" ? "all" : "archived"), phone: true }] : []),
      ]}
    />
    {!general.ready && <p className="finance-hint">Pembuatan aturan umum menunggu aktivasi lokal. Aturan yang sudah ada tetap dapat dikelola.</p>}
    {failure && !placed && <p role="alert" className="finance-error">{failure.text}</p>}
    <div className="automation-content">
      {attention.length > 0 && <section id="perlu-konfirmasi" className="surface automation-waiting" aria-label="Perlu konfirmasi">
        <div className="card-head"><h2>Perlu konfirmasi</h2><span className="phone-only">{attention.length}</span></div>
        <div className="list-rows">{attention.map(renderAttention)}</div>
      </section>}
      <AutomationRulesSection rules={rules} book={book} nextOf={nextOf} view={phone && shownView !== "archived" ? "all" : shownView} onView={setView} today={today} pending={locked} errorOf={errorOf} {...actions} />
      {!phone && <AutomationHistory general={general} today={today} pending={locked} onVoid={(item) => run("void", item.id)} />}
      {general.ready && <ResponsiveDisclosure label="Kelola kategori otomatisasi" className="history-detail wide-only"><div className="compact-management-body">
        {!general.categories.length && <p className="finance-hint">Kategori dapat dibuat saat menambah otomatisasi.</p>}
        {sortNamed(general.categories, (item) => item.name, (item) => item.id).map((item) => <div className="automation-category-row" key={item.id}><div className="inline-field-action">
          <label className="field"><span>Nama kategori</span><input disabled={locked} maxLength={80} value={categoryNames[item.id] ?? item.name} onChange={(event) => setCategoryNames({ ...categoryNames, [item.id]: event.target.value })} /></label>
          <button type="button" className="finance-secondary" disabled={locked || (categoryNames[item.id] ?? item.name) === item.name} onClick={() => void run("category-save", item.id, { name: categoryNames[item.id] })}>Simpan</button></div>
          <button type="button" className="row-action" disabled={locked} onClick={() => void run(item.status === "active" ? "category-archive" : "category-restore", item.id)}>{item.status === "active" ? "Arsipkan" : "Pulihkan"}</button>
        </div>)}
      </div></ResponsiveDisclosure>}
    </div>
    {phone && confirmed && <AutomationConfirmSheet item={confirmed} about={aboutItem(confirmed)} amountField={amountField(confirmed)} pending={locked} error={errorOf(confirmed.id)} onClose={() => setConfirming(null)}
      onPost={() => void post(confirmed).then((done) => { if (done) setConfirming(null); })} onSkip={() => void skip(confirmed).then((done) => { if (done) setConfirming(null); })} />}
    {allocationReview && allocationReview.storage !== "schedule" && <AllocationReview storage={allocationReview.storage} id={allocationReview.id} title={allocationReview.title} onClose={() => setAllocationReview(null)} />}
    {skipping && <SkipDialog item={skipping} pending={pending} error={errorOf(skipping.id)} onClose={() => setSkipping(null)} onConfirm={() => void skip(skipping).then((done) => { if (done) setSkipping(null); })} />}
  </div>;
}

function SkipDialog({ item, pending, error, onClose, onConfirm }: { item: WorkspaceInstance; pending: boolean; error: string; onClose: () => void; onConfirm: () => void }) {
  const dialog = useFinanceDialog(onClose);
  return <dialog ref={dialog} className="detail-dialog" aria-labelledby="workspace-confirm-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id="workspace-confirm-title">Lewati aktivitas ini?</h2>
    <p>{`“${item.title}” dilewati tanpa mencatat transaksi.`}</p>
    <div className="finance-actions"><button autoFocus type="button" className="finance-secondary" disabled={pending} onClick={onClose}>Kembali</button>
      <button type="button" className="finance-secondary" disabled={pending} onClick={onConfirm}><BusyLabel busy={pending} busyText="Menyimpan…">Ya, lewati</BusyLabel></button></div>
    {error && <p role="alert" className="finance-error">{error}</p>}
  </dialog>;
}
