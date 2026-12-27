"use client";

import { AllocationReview } from "./allocation-review";
import { AutomationActivityDetails } from "./automation-activity-details";
import { sortTemporal, sortNamed } from "@/lib/list-order";
import { useListSort } from "../shared/list/use-list-sort";
import { ListSortControl } from "../shared/list/list-sort-control";

import { orderAutomationInstances } from "@/lib/automation/list-order";
import { activityClassification, financialStateLabel } from "@/lib/automation/review-domain";
import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowsLeftRight, CalendarBlank, Plus } from "@phosphor-icons/react";
import type { AutomationView } from "@/lib/automation/service";
import type { IncomeEventView } from "@/lib/automation/income-events";
import type { GeneralView } from "@/lib/automation/composable-service";
import { bpsToPercent } from "@/lib/automation/composable-domain";
import { instanceCommand, lifecycleCommand, unifyAutomation, type WorkspaceInstance } from "@/lib/automation/composable-facade";
import { formatMinor, inputToMinor } from "@/lib/finance/format";
import { automationMutation } from "./automation-builder";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { useMobileViewport } from "../shared/list/use-mobile-viewport";
import { useAutomationHistory } from "./use-automation-history";
import { useProgressiveList } from "../shared/list/use-progressive-list";
import { ListContent } from '../shared/list/list-content';
import { ListFilterControl } from "../shared/list/list-filter-control";
import { AutomationConfirmButton } from "./automation-confirm-button";
import { ResponsiveDisclosure } from "../shared/ui/responsive-disclosure";
import { FilterButton } from "../shared/ui/filter-button";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { FormSheet } from "../shared/ui/form-sheet";
import { ICON_SM } from "../shared/ui/icon-size";
import { Kpis } from "../shared/ui/kpis";
import { Mark } from "../shared/ui/category-mark";
import { AutomationRulesSection } from "./automation-rules-section";
import { BusyLabel } from "../shared/ui/busy-label";
import { AppLink } from "../shared/layout/app-link";
import { PageHeader } from "../shared/layout/page-header";
import { Chip } from "../shared/ui/ui";

const labels: Record<string, string> = { active: "Aktif", paused: "Dijeda", archived: "Diarsipkan", upcoming: "Akan datang", due: "Jatuh tempo",
  pending_confirmation: "Perlu konfirmasi", awaiting_confirmation: "Perlu konfirmasi", failed: "Perlu diperiksa", review_required: "Tinjau sumber",
  posted: "Tercatat", skipped: "Dilewati", voided: "Dibatalkan", superseded: "Diganti", income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer" };
function date(value: string) { return new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) + " WIB"; }
const doneStatus = ["active", "posted"], waitingStatus = ["pending_confirmation", "awaiting_confirmation", "due", "failed", "review_required"];
const statusTone = (status: string) => doneStatus.includes(status) ? "positive" as const : waitingStatus.includes(status) ? "warning" as const : "neutral" as const;
const TriggerMark = ({ source }: { source: "time" | "transaction_posted" }) => { const Icon = source === "time" ? CalendarBlank : ArrowsLeftRight; return <Mark><Icon size={ICON_SM} aria-hidden="true" /></Mark>; };
type Confirmation = { action: string; id: string; name: string };
export function AutomationWorkspace({ schedules, income, general }: { schedules: AutomationView; income: IncomeEventView; general: GeneralView }) {
  const { rules, instances } = unifyAutomation(schedules, income, general);
  const [view, setView] = useState<"attention" | "upcoming" | "history">("attention");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [allocationReview,setAllocationReview] = useState<WorkspaceInstance | null>(null);
  const [activityDetails,setActivityDetails] = useState<WorkspaceInstance | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [categoryNames, setCategoryNames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [errorId,setErrorId]=useState("");
  const [busy, setBusy] = useState("");
  const { refresh, notify, reportActivity, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const compact = useMobileViewport();
  const attentionSort = useListSort("automation.attention");
  const upcomingSort = useListSort("automation.upcoming", "upcoming");
  const historySort = useListSort("automation.history");
  const ruleSort = useListSort("automation.rules");
  const activitySort = view === "attention" ? attentionSort : view === "upcoming" ? upcomingSort : historySort;
  const matches = (item: { triggerSource: string; categoryId: string | null }) => (!source || source === item.triggerSource) && (!category || category === item.categoryId);
  const filtered = instances.filter(matches);
  const attention = orderAutomationInstances(filtered.filter((item) => activityClassification(item).tab==='attention'), "history", attentionSort.direction);
  const upcoming = orderAutomationInstances(filtered.filter((item) => activityClassification(item).tab==='upcoming'), "upcoming", upcomingSort.direction);
  const historyReveal=useAutomationHistory(view==="history",source,category,historySort.direction,compact,general);
  const history=historyReveal.items;
  const upcomingReveal = useProgressiveList(upcoming.length, compact ? 2 : 5, compact ? 5 : 10);
  const reveal = view === "history" ? historyReveal : upcomingReveal;
  const visible = view === "attention" ? attention : view === "upcoming" ? upcoming.slice(0, upcomingReveal.visibleCount) : history;
  const visibleRules = sortTemporal(rules.filter((item) => matches(item) && (archived ? item.status === "archived" : item.status !== "archived") && (!status || item.status === status)), ruleSort.direction, item => item.createdAt, item => item.key);
  async function run(action: string, id: string, body: Record<string, unknown> = {}, posted?: { title: string; amount: string }) {
    if (refreshing || !begin()) return;
    setBusy(`${action}:${id}`); setError("");setErrorId(id);
    try {
      const result = await automationMutation(action, { id, ...body });
      setConfirm(null); refresh();
      if (posted && result.id) reportActivity({ id: result.id, ...posted, result: "tercatat" }); else notify("Perubahan disimpan.");
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Tindakan gagal."); refresh(); }
    finally { finish(); setBusy(""); }
  }
  function post(item: WorkspaceInstance) {
    try { const amountMinor = item.needsAmount ? inputToMinor(amounts[item.key] ?? "", item.exponent) : undefined;
      void run(instanceCommand(item.storage, "post"), item.id, { amountMinor }, { title: item.title, amount: formatMinor(amountMinor ?? item.amount ?? "0", item.currency, item.exponent) });
    } catch (cause) { setErrorId(item.id);setError(cause instanceof Error ? cause.message : "Isi nominal yang valid."); }
  }
  const renderAmount=(item:WorkspaceInstance)=>item.canPost && item.needsAmount ? <label className="field"><span className="sr-only">Nominal ({item.currency})</span><input placeholder="Nominal" disabled={pending || refreshing} inputMode="decimal" aria-invalid={errorId===item.id&&!!error} aria-describedby={errorId===item.id&&error?`${item.id}-amount-error`:undefined} value={amounts[item.key] ?? ""} onChange={(event) => setAmounts({ ...amounts, [item.key]: event.target.value })} /></label> : undefined;
  const openAllocation=(item:WorkspaceInstance)=>setAllocationReview(item);
  const statusLabel=(item:WorkspaceInstance)=>financialStateLabel(activityClassification(item).financialState);
  const renderStatus=(item:WorkspaceInstance)=><Chip tone={activityClassification(item).financialState==="source_voided"?"negative":statusTone(item.status)}>{statusLabel(item)}</Chip>;
  const renderPrimary=(item:WorkspaceInstance)=>activityClassification(item).tab!=='attention'?undefined:item.allocation?.state==='additional' && !item.review?.assessmentStale ? <button type="button" className="finance-secondary" disabled={pending || refreshing} onClick={()=>openAllocation(item)}>Catat tambahan</button> : item.canPost ? <AutomationConfirmButton disabled={pending || refreshing} busy={busy === `${instanceCommand(item.storage, "post")}:${item.id}`} onClick={() => post(item)} /> : <button type="button" className="row-action" disabled={pending || refreshing} onClick={()=>openDetails(item)}>Tinjau</button>;
  const renderSecondary=(item:WorkspaceInstance)=>item.canSkip || (item.storage === "schedule" && item.status === "posted" && item.latestResultStatus !== "voided") ? <>{item.canSkip && <button type="button" className="row-action" disabled={pending || refreshing} onClick={() => setConfirm({ action: instanceCommand(item.storage, "skip"), id: item.id, name: item.title })}>Lewati</button>}
              {item.storage === "schedule" && item.status === "posted" && item.latestResultStatus !== "voided" && <button type="button" className="row-action" data-tone="danger" disabled={pending || refreshing} onClick={() => setConfirm({ action: "void", id: item.id, name: item.title })}>Batalkan transaksi</button>}</> : undefined;
  const contextText=(item:WorkspaceInstance)=>[date(item.at), item.context,
    item.sourceAmount && (item.review?.sourceStatus==='voided' ? 'Sumber dibatalkan' : `${labels[item.sourceKind ?? ""] ?? ""} ${formatMinor(item.review?.currentSourceMinor??item.sourceAmount,item.review?.sourceCurrency??item.sourceCurrency??item.currency,item.review?.sourceExponent??item.sourceExponent??item.exponent)}`.trim()),
    item.percentageBps !== undefined && `${bpsToPercent(item.percentageBps)}%`, item.actionMeaning !== item.context && item.actionMeaning].filter(Boolean).join(" · ");
  const openDetails=(item:WorkspaceInstance)=>{ if (!pending && !refreshing) setActivityDetails(item); };
  const selectedDetails=activityDetails && (instances.find(item=>item.key===activityDetails.key) ?? history.find(item=>item.key===activityDetails.key) ?? activityDetails);
  const activityValue=(item:WorkspaceInstance)=>item.allocation ? BigInt(item.allocation.differenceMinor)>0n?item.allocation.differenceMinor:BigInt(item.allocation.differenceMinor)<0n?(-BigInt(item.allocation.differenceMinor)).toString():item.allocation.recognizedMinor:item.amount;
  const valueLabel=(item:WorkspaceInstance)=>item.review?.assessmentStale?'Assessment terakhir':item.review?.decision==='declined_allocation'?'Belum dialokasikan':item.allocation?BigInt(item.allocation.differenceMinor)>0n?'Tambahan':BigInt(item.allocation.differenceMinor)<0n?'Kelebihan':'Tercatat':undefined;
  const renderRow=(item:WorkspaceInstance)=>{
    const primary=renderPrimary(item), secondary=renderSecondary(item), amount=activityValue(item), asks=item.canPost && item.needsAmount, context=contextText(item);
    const value=amount!==null ? <FinancialAmount value={formatMinor(amount,item.currency,item.exponent)} /> : <span className="automation-unset">{asks ? "" : view === "upcoming" ? "Diisi nanti" : "—"}</span>;
    return <article className="list-row automation-row" data-row key={item.key}>
      <TriggerMark source={item.triggerSource} />
      <span className="list-copy">
        <span className="list-line"><button type="button" className="automation-row-trigger list-cut" title={item.title} disabled={pending || refreshing} aria-haspopup="dialog" aria-label={`Buka rincian aktivitas: ${item.title}`} onClick={()=>openDetails(item)}>{item.title}</button><span className="phone-only">{value}</span></span>
        <span className="list-line"><small title={context}>{context}</small><small className="phone-only automation-state-text">{statusLabel(item)}</small></span>
      </span>
      <span className="wide-only">{renderStatus(item)}</span>
      <span className="automation-row-value wide-only">{valueLabel(item) && <small>{valueLabel(item)}</small>}{value}</span>
      {(primary || secondary) && <div className="automation-row-actions">{asks && renderAmount(item)}{primary}{secondary}</div>}
      {errorId===item.id&&error&&<p id={`${item.id}-amount-error`} className="finance-error" role="alert">{error}</p>}
    </article>;
  };
  const filters = <>
    <label className="field"><span>Sumber pemicu</span><select value={source} onChange={(event) => setSource(event.target.value)}><option value="">Semua pemicu</option><option value="time">Waktu tertentu</option><option value="transaction_posted">Transaksi terjadi</option></select></label>
    {general.categories.length > 0 && <label className="field"><span>Kategori otomatisasi</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Semua kategori</option>
      {sortNamed(general.categories, item => item.name, item => item.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
  </>;
  const waiting = instances.filter((item) => activityClassification(item).tab === "attention").length;
  return <div className="page automation-page">
      <PageHeader
        title="Otomatisasi"
        summary={<Kpis tour="automation-summary" sets={[{ id: "automation", name: "Ringkasan otomatisasi", figures: [
          { label: "Perlu perhatian", value: String(waiting), plain: true },
          { label: "Aturan aktif", value: String(rules.filter((item) => item.status === "active").length), plain: true },
          { label: "Mendatang", value: String(instances.filter((item) => activityClassification(item).tab === "upcoming").length), plain: true },
        ], about: "Aturan menghubungkan pemicu, kondisi, dan tindakan. Jadwal diproses ketika moneytor dibuka. Tindakan dari transaksi selalu memerlukan konfirmasi. Koreksi dan pembatalan tetap lewat Transaksi dan menyimpan riwayat." }]} />}
        actions={[{ label: "Tambah otomatisasi", icon: <Plus size={ICON_SM} aria-hidden="true" />, href: general.ready ? "/transactions/automation/new" : undefined, disabled: !general.ready || pending || refreshing, laptop: true }]}
        filter={<FilterButton count={Number(Boolean(source)) + Number(Boolean(category))} onClick={() => setFiltering(true)} />}
      />
    {!general.ready && <p className="finance-hint">Pembuatan aturan umum menunggu aktivasi lokal. Aturan yang sudah ada tetap dapat dikelola.</p>}
    {filtering && <FormSheet title="Filter" onClose={() => setFiltering(false)}><div className="automation-filter-sheet">{filters}
      <button type="button" className="button-primary" onClick={() => setFiltering(false)}>Tampilkan</button></div></FormSheet>}
    <div className="automation-content"><section id="perlu-konfirmasi" className="surface automation-occurrences" aria-label="Aktivitas otomatisasi">
      <div className="automation-head"><h2>Aktivitas</h2>
        <ListFilterControl value={view} onChange={setView} label="Tampilan aktivitas"
          options={[{value:"attention",label:"Perlu perhatian"},{value:"upcoming",label:"Mendatang"},{value:"history",label:"Riwayat"}]} />
        <div className="automation-filters wide-only">{filters}</div>
        <div className="automation-sort wide-only"><ListSortControl {...activitySort} mode={view === "upcoming" ? "upcoming" : "history"} /></div></div>
      <ListContent loading={view==='history'&&historyReveal.loading} error={view==='history'?historyReveal.error:''} hasItems={visible.length>0} onRetry={historyReveal.retry}
        empty={view==='history'?'Belum ada riwayat otomatisasi.':'Tidak ada aktivitas pada tampilan ini.'}>
      {visible.length>0 && <div id="automation-activity-list" className="list-rows">{visible.map(renderRow)}</div>}
      </ListContent>
      {view !== "attention" && (reveal.canShowMore || reveal.canCollapse) && <div className="list-reveal">
        {reveal.canShowMore && <div className="list-reveal-more"><button type="button" className="text-link list-disclosure" aria-controls="automation-activity-list" aria-expanded={reveal.canCollapse} disabled={view==="history"&&historyReveal.loading} onClick={reveal.showMore}><BusyLabel busy={view==='history'&&historyReveal.loading} busyText="Memuat lainnya…"><>Tampilkan {reveal.nextBatchCount} lagi <ArrowDown size={15} aria-hidden="true" /></></BusyLabel></button>
          <span className="list-reveal-remaining" aria-live="polite">{reveal.hiddenCount} tersisa</span></div>}
        {reveal.canCollapse && <button type="button" className="text-link list-disclosure list-disclosure--quiet" aria-controls="automation-activity-list" aria-expanded={true} onClick={reveal.collapse}>Tampilkan lebih sedikit <ArrowUp size={15} aria-hidden="true" /></button>}
      </div>}
    </section>
    <AutomationRulesSection archived={archived} onArchivedChange={(value) => { setArchived(value); setStatus(""); }} utilities={<>      {!archived && <div className="wide-only"><ListFilterControl value={status} onChange={setStatus} label="Status aturan" options={[{value:"",label:"Semua status"},{value:"active",label:"Aktif"},{value:"paused",label:"Dijeda"}]} /></div>}
<div className="automation-sort wide-only"><ListSortControl {...ruleSort} /></div></>}>
      {!visibleRules.length ? <p className="finance-empty-inline">Belum ada aturan pada filter ini.</p> : <div className="list-rows">{visibleRules.map((rule) => <article className="list-row automation-row automation-rule" data-row key={rule.key}>
        <TriggerMark source={rule.triggerSource} />
        <span className="list-copy"><strong className="list-cut" title={rule.title}>{rule.title}</strong>
          <span className="list-line"><small title={rule.context}>{rule.categoryName ? `${rule.categoryName} · ` : ""}{rule.context}</small><small className="phone-only automation-state-text">{labels[rule.status]}</small></span></span>
        <span className="wide-only"><Chip tone={statusTone(rule.status)}>{labels[rule.status]}</Chip></span>
        <div className="automation-row-actions wide-only">
          {rule.status !== "archived" && <button type="button" className="row-action" disabled={pending || refreshing} onClick={() => setConfirm({ action: lifecycleCommand(rule.storage, "archive"), id: rule.id, name: rule.title })}>Arsipkan</button>}
          <button type="button" className="finance-secondary" disabled={pending || refreshing} onClick={() => run(lifecycleCommand(rule.storage, rule.status === "active" ? "pause" : rule.status === "archived" ? "restore" : "resume"), rule.id)}>{rule.status === "active" ? "Jeda" : rule.status === "archived" ? "Pulihkan" : "Lanjutkan"}</button>
          <AppLink className="finance-secondary" aria-disabled={pending || refreshing} onClick={(event) => { if (pending || refreshing) event.preventDefault(); }} href={`/transactions/automation/${rule.id}/edit${rule.storage === "general" ? "" : `?source=${rule.storage}`}`}>Ubah</AppLink>
        </div>
      </article>)}</div>}
    </AutomationRulesSection>
    {general.ready && <ResponsiveDisclosure label="Kelola kategori otomatisasi" className="history-detail wide-only"><div className="compact-management-body">
      {!general.categories.length && <p className="finance-hint">Kategori dapat dibuat saat menambah otomatisasi.</p>}
      {sortNamed(general.categories, item => item.name, item => item.id).map((item) => <div className="automation-category-row" key={item.id}><div className="inline-field-action">
        <label className="field"><span>Nama kategori</span><input disabled={pending || refreshing} maxLength={80} value={categoryNames[item.id] ?? item.name} onChange={(event) => setCategoryNames({ ...categoryNames, [item.id]: event.target.value })} /></label>
        <button type="button" className="finance-secondary" disabled={pending || refreshing || (categoryNames[item.id] ?? item.name) === item.name} onClick={() => run("category-save", item.id, { name: categoryNames[item.id] })}>Simpan</button></div>
        <button type="button" className="row-action" disabled={pending || refreshing} onClick={() => run(item.status === "active" ? "category-archive" : "category-restore", item.id)}>{item.status === "active" ? "Arsipkan" : "Pulihkan"}</button>
      </div>)}
    </div></ResponsiveDisclosure>}
    </div>
    {error && !confirm && !visible.some(item=>item.id===errorId) && <p role="alert" className="finance-error">{error}</p>}
    {allocationReview && allocationReview.storage!=="schedule" && <AllocationReview storage={allocationReview.storage} id={allocationReview.id} title={allocationReview.title} onClose={()=>setAllocationReview(null)}/>}
    {selectedDetails && <AutomationActivityDetails item={selectedDetails} status={statusLabel(selectedDetails)} onClose={()=>setActivityDetails(null)}/>}
    {confirm && <AutomationConfirmation value={confirm} pending={pending} error={error} onClose={() => setConfirm(null)} onConfirm={() => run(confirm.action, confirm.id)} />}
  </div>;
}
function AutomationConfirmation({ value, pending, error, onClose, onConfirm }: { value: Confirmation; pending: boolean; error: string; onClose: () => void; onConfirm: () => void }) {
  const dialog = useFinanceDialog(onClose);
  const skipping = value.action.endsWith("skip"), voiding = value.action === "void";
  return <dialog ref={dialog} className="detail-dialog" aria-labelledby="workspace-confirm-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id="workspace-confirm-title">{skipping ? "Lewati aktivitas ini?" : voiding ? "Batalkan transaksi?" : "Arsipkan otomatisasi?"}</h2>
    <p>{skipping ? `“${value.name}” dilewati tanpa mencatat transaksi.` : voiding ? "Pergerakan transaksi dibalik; riwayat tetap tersimpan." : `“${value.name}” berhenti menjalankan aturan. Riwayat tetap tersimpan dan aturan dapat dipulihkan.`}</p>
    <div className="finance-actions"><button autoFocus type="button" className="finance-secondary" disabled={pending} onClick={onClose}>Kembali</button>
      <button type="button" className={voiding ? "finance-danger" : "finance-secondary"} disabled={pending} onClick={onConfirm}><BusyLabel busy={pending} busyText="Menyimpan…">Ya, lanjutkan</BusyLabel></button></div>
    {error && <p role="alert" className="finance-error">{error}</p>}
  </dialog>;
}
