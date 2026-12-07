"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsDownUp,
  CheckCircle,
  DownloadSimple,
  Funnel,
} from "@phosphor-icons/react";
import type { GeneralView } from "@/lib/automation/composable-service";
import type { IncomeEventView } from "@/lib/automation/income-events";
import type { AutomationView } from "@/lib/automation/service";
import type { ActivityTotals } from "@/lib/domain/activity-totals";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { formatMinor, minorToInput } from "@/lib/finance/format";
import type { CatalogRecord, FinanceActivity, FinanceAsset } from "@/lib/finance/types";
import type { ImportBatchSummary } from "@/lib/imports/types";
import type { SyncWorkspaceData } from "@/lib/sync/types";
import { useActivityPage } from "../activity-page";
import { AutomationWorkspace } from "../automation-workspace";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { ImportWorkspace } from "../import-workspace";
import { SyncWorkspace } from "../sync-workspace";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { PageTabs } from "../shared/layout/page-tabs";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { TransactionEditor } from "../transaction-editor";
import { PageHeading } from "../shared/ui/ui";
import { useListSort } from "../shared/list/use-list-sort";
import { ActivityInspector } from "./activity-inspector";
import { ACTIVITY_LABELS, feeMinor, isFlowKind, totalMinor } from "./activity-meta";
import { ActivityTable } from "./activity-table";

export function TransactionsView(props: {
  activities: FinanceActivity[];
  monthly: { currency: string; exponent: number; expenseMinor: string }[];
  /** Count and money totals over every posted activity, independent of the rows loaded in the list. */
  totals: ActivityTotals;
  automation?: {
    schedules: AutomationView;
    income: IncomeEventView;
    general: GeneralView;
  };
  imports?: {
    assets: FinanceAsset[];
    categories: CatalogRecord[];
    initialBatches: ImportBatchSummary[];
  };
  sync?: {
    workspace: SyncWorkspaceData;
    assets: FinanceAsset[];
    categories: CatalogRecord[];
  };
}) {
  const { activities, monthly, totals, automation, imports, sync } = props;
  const { refreshing } = useFinanceFeedback();
  const { open } = useInspector();
  useInspectorSync(
    "activity:",
    activities,
    (id) => activities.find((item) => `activity:${item.id}` === id),
    (item, update) => openDetails(item, null, update),
    true,
  );
  const [kindFilter, setKindFilter] = useState<"all" | FinanceActivity["kind"]>("all");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");
  const [showVoided, setShowVoided] = useState(false);
  const [sortBy, setSortBy] = useState<"occurred" | "created" | "amount">("occurred");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState<FinanceActivity | null>(null);
  const [refundPreset, setRefundPreset] = useState<TransactionPreset | null>(null);
  const [settlingReceivableId, setSettlingReceivableId] = useState<string | null>(null);
  const sort = useListSort("transactions");

  const orderBy = sortBy === "created" ? "created" : "occurred";
  const activityPage = useActivityPage(activities, kindFilter, showVoided, sort.direction, orderBy);
  const rawItems = activityPage.items;

  const accountNames = useMemo(() => {
    const set = new Set<string>();
    activities.forEach((a) => {
      if (a.sourceName) set.add(a.sourceName);
      if (a.destinationName) set.add(a.destinationName);
    });
    return Array.from(set).sort();
  }, [activities]);

  const filteredItems = useMemo(() => {
    let list = rawItems;
    if (accountFilter !== "ALL") {
      const q = accountFilter.toLowerCase();
      list = list.filter(
        (t) =>
          t.sourceName?.toLowerCase().includes(q) || t.destinationName?.toLowerCase().includes(q)
      );
    }
    if (sortBy === "amount") {
      const sign = sort.direction === "asc" ? 1 : -1;
      list = [...list].sort((a, b) => {
        const amtA = BigInt(totalMinor(a));
        const amtB = BigInt(totalMinor(b));
        return amtA > amtB ? sign : amtA < amtB ? -sign : 0;
      });
    }
    return list;
  }, [rawItems, accountFilter, sortBy, sort.direction]);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  function triggerToast(msg: string) {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3500);
  }

  function downloadCsv() {
    const headers =
      "Tanggal,Waktu,Waktu Input,Jenis,Akun Sumber,Akun Tujuan,Kategori,Keterangan,Nominal Pokok,Biaya,Total\n";
    const rows = filteredItems
      .map((t) => {
        const d = new Date(t.occurredAt);
        const date = d.toISOString().slice(0, 10);
        const time = d.toTimeString().slice(0, 8);
        const createdIso = t.createdAt ?? "";
        const fee = feeMinor(t);
        const tot = totalMinor(t);
        const noteEscaped = (t.note || "").replace(/"/g, '""');
        return `${date},${time},${createdIso},${t.kind},"${t.sourceName || ""}","${t.destinationName || ""}","${
          t.categoryName || ""
        }","${noteEscaped}",${t.baseAmountMinor},${fee},${tot}`;
      })
      .join("\n");

    const blob = new Blob([headers + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `moneytor_buku_mutasi_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    triggerToast("Berkas CSV Buku Mutasi berhasil diunduh.");
  }

  function openRefund(item: FinanceActivity) {
    setRefundPreset({
      kind: "refund",
      refundOfActivityId: item.id,
      accountId: item.sourceAssetId ?? undefined,
      amount: minorToInput(item.netMinor ?? item.baseAmountMinor, item.exponent),
      note: item.note ? `Refund ${item.note}` : "Refund pengeluaran",
    });
  }

  function openDetails(
    item: FinanceActivity,
    trigger?: HTMLElement | null,
    emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void = open,
  ) {
    if (refreshing && emit === open) return;
    const when = new Date(item.occurredAt).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });
    emit(
      {
        id: `activity:${item.id}`,
        title: "Rincian Transaksi",
        subtitle: `${ACTIVITY_LABELS[item.kind]} · ${when}`,
        body: (
          <ActivityInspector
            key={item.id}
            item={item}
            onEdit={setEditing}
            onRefund={openRefund}
            onSettle={setSettlingReceivableId}
          />
        ),
      },
      trigger ?? (document.activeElement as HTMLElement | null)
    );
  }

  const totalInMinor = filteredItems
    .filter((t) => t.kind === "income" && t.status === "posted")
    .reduce((sum, t) => sum + BigInt(t.baseAmountMinor), 0n);

  const totalOutMinor = filteredItems
    .filter((t) => (t.kind === "expense" || isFlowKind(t.kind)) && t.status === "posted")
    .reduce((sum, t) => {
      if (t.kind === "expense") return sum + BigInt(totalMinor(t));
      return sum + BigInt(feeMinor(t));
    }, 0n);

  const totalFeeMinor = filteredItems
    .filter((t) => t.status === "posted")
    .reduce((sum, t) => sum + BigInt(feeMinor(t)), 0n);

  const primary = filteredItems[0];
  const pCurr = primary?.currency ?? "IDR";
  const pExp = primary?.exponent ?? 0;

  // Unfiltered, the header and status bar speak for the whole ledger; with a filter the status bar describes the rows on screen.
  const unfiltered = kindFilter === "all" && accountFilter === "ALL" && !showVoided;
  const overall = totals.currencies.find((entry) => entry.currency === pCurr) ?? totals.currencies[0];
  const useOverall = unfiltered && overall !== undefined;
  const barCurrency = useOverall ? overall.currency : pCurr;
  const barExponent = useOverall ? overall.exponent : pExp;
  const barIn = useOverall ? BigInt(overall.inMinor) : totalInMinor;
  const barOut = useOverall ? BigInt(overall.outMinor) : totalOutMinor;
  const barFee = useOverall ? BigInt(overall.feeMinor) : totalFeeMinor;
  const barNet = barIn - barOut;
  const others = totals.total - (totals.counts.expense ?? 0) - (totals.counts.income ?? 0) - (totals.counts.transfer ?? 0);

  const currentMonthExpense = useMemo(() => {
    const item = monthly.find((m) => m.currency === pCurr) ?? monthly[0];
    if (!item) return null;
    const val = BigInt(item.expenseMinor) < 0n ? "0" : item.expenseMinor;
    return formatMinor(val, item.currency, item.exponent);
  }, [monthly, pCurr]);

  const commandRibbon = (
    <div className="mutasi-ribbon" data-tour="transactions-ribbon" role="region" aria-label="Filter dan kontrol mutasi">
      <div className="mutasi-ribbon-group mutasi-ribbon-filters">
        <span className="mutasi-ribbon-label">
          <Funnel size={14} aria-hidden="true" />
          <span>Filter:</span>
        </span>
        <select
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="mutasi-select"
          aria-label="Filter berdasarkan akun"
        >
          <option value="ALL">Semua Akun</option>
          {accountNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as "all" | FinanceActivity["kind"])}
          className="mutasi-select"
          aria-label="Filter berdasarkan jenis transaksi"
        >
          <option value="all">Semua Jenis</option>
          <option value="expense">Pengeluaran</option>
          <option value="income">Pemasukan</option>
          <option value="transfer">Transfer / Top-Up</option>
          <option value="repay">Bayar Kredit</option>
          <option value="refund">Refund</option>
          <option value="borrow">Pinjam</option>
          <option value="adjustment">Koreksi</option>
        </select>
        <label className="mutasi-void-toggle">
          <input
            type="checkbox"
            checked={showVoided}
            onChange={(e) => setShowVoided(e.target.checked)}
          />
          <span>Termasuk koreksi/void</span>
        </label>
      </div>

      <div className="mutasi-ribbon-group mutasi-ribbon-actions" data-tour="transactions-sort">
        <button
          type="button"
          onClick={() => sort.setDirection(sort.direction === "desc" ? "asc" : "desc")}
          className="mutasi-btn"
          title={sortBy === "amount" ? "Ubah arah urutan nominal" : "Ubah arah urutan waktu"}
        >
          <ArrowsDownUp size={14} aria-hidden="true" />
          <span>
            {sortBy === "amount"
              ? sort.direction === "desc"
                ? "Terbesar"
                : "Terkecil"
              : sort.direction === "desc"
                ? "Terbaru"
                : "Terlama"}
          </span>
        </button>

        <select
          className="mutasi-select"
          aria-label="Urutkan transaksi"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "occurred" | "created" | "amount")}
          title="Pilih dasar pengurutan transaksi"
        >
          <option value="occurred">Urut: Tanggal transaksi</option>
          <option value="created">Urut: Waktu input</option>
          <option value="amount">Urut: Nominal</option>
        </select>

        <button
          type="button"
          onClick={downloadCsv}
          className="mutasi-btn"
          title="Unduh data mutasi format CSV"
        >
          <DownloadSimple size={14} weight="bold" aria-hidden="true" />
          <span>Ekspor .CSV</span>
        </button>
      </div>
    </div>
  );

  const semuaPanel = (
    <div className="mutasi-workspace" data-tour="transactions-table">
      {commandRibbon}
      <ActivityTable
        items={filteredItems}
        loading={activityPage.loading}
        pageNumber={activityPage.pageNumber}
        hasNext={activityPage.hasNext}
        timeMode={orderBy}
        onPrevious={activityPage.previous}
        onNext={activityPage.next}
        onOpenDetails={(item, trigger) => openDetails(item, trigger)}
      />
    </div>
  );

  const summaryNode = (
    <>
      <span>
        Belanja Bulan Ini: <strong>{currentMonthExpense ?? "Rp0"}</strong>
      </span>
      <span aria-hidden="true">|</span>
      <span>
        Total: <strong>{totals.total} transaksi</strong>
      </span>
      <span className="mutasi-summary-counts" aria-hidden="true">|</span>
      <span className="mutasi-summary-counts">
        <strong>{totals.counts.expense ?? 0}</strong> pengeluaran · <strong>{totals.counts.income ?? 0}</strong> pemasukan ·{" "}
        <strong>{totals.counts.transfer ?? 0}</strong> transfer{others > 0 && <> · <strong>{others}</strong> lainnya</>}
      </span>
    </>
  );

  const heading = (
    <PageHeading
      title="Buku Mutasi"
      summary={summaryNode}
      actions={
        toastMsg ? (
          <div className="mutasi-toast" role="status">
            <CheckCircle size={14} weight="bold" aria-hidden="true" />
            <span>{toastMsg}</span>
          </div>
        ) : undefined
      }
    />
  );

  const otomatisasiPanel = automation ? (
    <AutomationWorkspace
      schedules={automation.schedules}
      income={automation.income}
      general={automation.general}
      embedded
    />
  ) : null;

  const imporPanel = imports ? (
    <ImportWorkspace
      assets={imports.assets}
      categories={imports.categories}
      initialBatches={imports.initialBatches}
      embedded
    />
  ) : null;

  const sinkronisasiPanel = sync ? (
    <SyncWorkspace
      workspace={sync.workspace}
      assets={sync.assets}
      categories={sync.categories}
      embedded
    />
  ) : null;

  const syncTabLabel =
    sync && sync.workspace.pendingCount > 0 ? `Sinkronisasi (${sync.workspace.pendingCount})` : "Sinkronisasi";

  return (
    <div className="page transactions-page">
      <PageTabs
        label="Lembar Kerja Buku Mutasi"
        heading={heading}
        tabs={[
          { id: "semua", label: "Semua Mutasi", panel: semuaPanel },
          { id: "sinkronisasi", label: syncTabLabel, panel: sinkronisasiPanel },
          { id: "otomatisasi", label: "Otomatisasi & Jadwal", panel: otomatisasiPanel },
          { id: "impor", label: "Impor Mutasi (CSV)", panel: imporPanel },
        ]}
      />

      <ExcelStatusBar
        rowCount={useOverall ? totals.total : filteredItems.length}
        rowPrefix={useOverall ? "Total" : undefined}
        ofTotal={useOverall || showVoided || accountFilter !== "ALL" ? undefined : kindFilter === "all" ? totals.total : totals.counts[kindFilter] ?? 0}
        totalIn={formatMinor(barIn.toString(), barCurrency, barExponent)}
        totalOut={formatMinor(barOut.toString(), barCurrency, barExponent)}
        customNetLabel="Selisih Bersih"
        customNetValue={`${barNet >= 0n ? "+" : "−"}${formatMinor(
          (barNet < 0n ? -barNet : barNet).toString(),
          barCurrency,
          barExponent
        )}`}
        isNetNegative={barNet < 0n}
        extraLabel={
          barFee > 0n
            ? `Total Biaya Admin: ${formatMinor(barFee.toString(), barCurrency, barExponent)}`
            : undefined
        }
      />

      {editing && (
        <TransactionEditor
          key={editing.id}
          initial={editing}
          onClose={() => setEditing(null)}
        />
      )}

      {refundPreset && (
        <TransactionEditor
          key={`refund:${refundPreset.refundOfActivityId}`}
          preset={refundPreset}
          onClose={() => setRefundPreset(null)}
        />
      )}

      {settlingReceivableId && (
        <SettleReceivableDialog
          key={`settle:${settlingReceivableId}`}
          receivableAssetId={settlingReceivableId}
          onClose={() => setSettlingReceivableId(null)}
        />
      )}
    </div>
  );
}
