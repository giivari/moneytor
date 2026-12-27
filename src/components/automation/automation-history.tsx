"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp } from "@phosphor-icons/react";
import type { GeneralView } from "@/lib/automation/composable-service";
import type { WorkspaceInstance } from "@/lib/automation/composable-facade";
import { dayKey, dayText } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { sortNamed } from "@/lib/list-order";
import { ListContent } from "../shared/list/list-content";
import { ListSortControl } from "../shared/list/list-sort-control";
import { useListSort } from "../shared/list/use-list-sort";
import { BusyLabel } from "../shared/ui/busy-label";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { Chip } from "../shared/ui/ui";
import { AutomationActivityPanel } from "./automation-activity-details";
import { activityValue, RunMark, statusLabel, statusTone } from "./automation-shared";
import { PanelQuestion } from "./automation-rule-panel";
import { useAutomationHistory } from "./use-automation-history";

const BRIEF = 3;

/** Laptop: tiga kejadian terakhir. "Lihat semua" membuka seluruh riwayat dengan filter pemicu, kategori, dan urutannya. */
export function AutomationHistory({ general, today, pending, onVoid }: { general: GeneralView; today: string; pending: boolean; onVoid: (item: WorkspaceInstance) => Promise<boolean> }) {
  const [all, setAll] = useState(false), [source, setSource] = useState(""), [category, setCategory] = useState("");
  const sort = useListSort("automation.history");
  const history = useAutomationHistory(true, all ? source : "", all ? category : "", all ? sort.direction : "desc", false, general);
  const shown = all ? history.items : history.items.slice(0, BRIEF);
  const toggle = () => { setAll(!all); setSource(""); setCategory(""); };
  return <section className="surface automation-history wide-only" aria-label="Riwayat otomatisasi">
    <div className="card-head"><h2>Riwayat</h2>
      {all && <div className="automation-filters">
        <label className="field"><span>Sumber pemicu</span><select value={source} onChange={(event) => setSource(event.target.value)}><option value="">Semua pemicu</option><option value="time">Waktu tertentu</option><option value="transaction_posted">Transaksi terjadi</option></select></label>
        {general.categories.length > 0 && <label className="field"><span>Kategori otomatisasi</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Semua kategori</option>
          {sortNamed(general.categories, (item) => item.name, (item) => item.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        <ListSortControl {...sort} mode="history" />
      </div>}
      {(all || history.items.length > BRIEF || history.canShowMore) && <button type="button" className="text-link" aria-expanded={all} aria-controls="automation-history-list" onClick={toggle}>{all ? "Ringkas" : "Lihat semua"}</button>}
    </div>
    <ListContent loading={history.loading} error={history.error} hasItems={shown.length > 0} onRetry={history.retry} empty={source || category ? "Tidak ada riwayat pada filter ini." : "Belum ada riwayat otomatisasi."}>
      {shown.length > 0 && <div id="automation-history-list" className="list-rows">{shown.map((item) => {
        const value = activityValue(item), context = `${dayText(dayKey(item.at), today, true)} · ${item.actionMeaning}`;
        return <InspectorRow as="div" key={item.key} id={`run:${item.key}`} title={item.title} subtitle={statusLabel(item)} className="list-row automation-run"
          detail={<HistoryPanel item={item} pending={pending} onVoid={onVoid} />}>
          <RunMark status={item.status} />
          <span className="list-copy"><InspectorRowButton className="list-cut"><strong title={item.title}>{item.title}</strong></InspectorRowButton><small className="list-cut" title={context}>{context}</small></span>
          <span><Chip tone={statusTone(item)}>{statusLabel(item)}</Chip></span>
          <span className="automation-amount">{value.label && <small>{value.label}</small>}{value.minor !== null && item.status !== "skipped" && <FinancialAmount value={formatMinor(value.minor, item.currency, item.exponent)} />}</span>
        </InspectorRow>;
      })}</div>}
    </ListContent>
    {all && (history.canShowMore || history.canCollapse) && <div className="list-reveal">
      {history.canShowMore && <div className="list-reveal-more"><button type="button" className="text-link list-disclosure" aria-controls="automation-history-list" aria-expanded={history.canCollapse} disabled={history.loading} onClick={history.showMore}><BusyLabel busy={history.loading} busyText="Memuat lainnya…"><>Tampilkan {history.nextBatchCount} lagi <ArrowDown size={15} aria-hidden="true" /></></BusyLabel></button>
        <span className="list-reveal-remaining" aria-live="polite">{history.hiddenCount} tersisa</span></div>}
      {history.canCollapse && <button type="button" className="text-link list-disclosure list-disclosure--quiet" aria-controls="automation-history-list" aria-expanded={true} onClick={history.collapse}>Tampilkan lebih sedikit <ArrowUp size={15} aria-hidden="true" /></button>}
    </div>}
  </section>;
}

function HistoryPanel({ item, pending, onVoid }: { item: WorkspaceInstance; pending: boolean; onVoid: (item: WorkspaceInstance) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  const canVoid = item.storage === "schedule" && item.status === "posted" && item.latestResultStatus !== "voided";
  return <AutomationActivityPanel item={item} status={statusLabel(item)}>
    {canVoid && (asking
      ? <PanelQuestion label="Batalkan transaksi" text="Batalkan transaksi ini? Pergerakannya dibalik dan riwayatnya tetap tersimpan." yes="Ya, batalkan" busyText="Membatalkan…" danger pending={pending} onNo={() => setAsking(false)} onYes={() => void onVoid(item).then((done) => { if (done) setAsking(false); })} />
      : <button type="button" className="text-link detail-quiet" data-tone="danger" disabled={pending} onClick={() => setAsking(true)}>Batalkan transaksi</button>)}
  </AutomationActivityPanel>;
}
