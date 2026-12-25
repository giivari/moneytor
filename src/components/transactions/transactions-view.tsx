"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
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
import { useActivityPage } from "../activity-page";
import { AutomationWorkspace } from "../automation-workspace";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { ImportWorkspace } from "../import-workspace";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { PageTabOnSignal, PageTabs } from "../shared/layout/page-tabs";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { TransactionEditor } from "../transaction-editor";
import { PageHeading } from "../shared/ui/ui";
import { forgetDetail, showSearch, useSearchLocation } from "../shared/list/use-search-location";
import { useListSort } from "../shared/list/use-list-sort";
import { ActivityInspector } from "./activity-inspector";
import { ACTIVITY_LABELS, feeMinor, isFlowKind, totalMinor } from "./activity-meta";
import { ActivityTable } from "./activity-table";

export function TransactionsView(props: {
  activities: FinanceActivity[];
  /** Transaksi pada ?detail=; `item` null bila sudah tidak aktif atau tidak ada. */
  detail?: { id: string; item: FinanceActivity | null } | null;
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
}) {
  const { activities, detail = null, monthly, totals, automation, imports } = props;
  const { refreshing } = useFinanceFeedback();
  const { entry, open, close } = useInspector();
  const search = useSearchLocation();
  const detailParam = useSearchParams().get("detail");
  useInspectorSync(
    "activity:",
    activities,
    (id) => activities.find((item) => `activity:${item.id}` === id) ?? (detail?.item && `activity:${detail.id}` === id ? detail.item : undefined),
    (item, update) => openDetails(item, null, update),
    true,
  );
  const [kindFilter, setKindFilter] = useState<"all" | FinanceActivity["kind"]>("all");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");
  const [showVoided, setShowVoided] = useState(false);
  const [sortBy, setSortBy] = useState<"occurred" | "created" | "amount">("occurred");
  const [detailMissing, setDetailMissing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState<FinanceActivity | null>(null);
  const [refundPreset, setRefundPreset] = useState<TransactionPreset | null>(null);
  const [settlingReceivableId, setSettlingReceivableId] = useState<string | null>(null);
  const sort = useListSort("transactions");

  const orderBy = sortBy === "created" ? "created" : "occurred";
  const activityPage = useActivityPage(activities, kindFilter, showVoided, sort.direction, orderBy, search);
  const rawItems = activityPage.items;

  const accountNames = useMemo(() => {
    const set = new Set<string>();
    rawItems.forEach((a) => {
      if (a.sourceName) set.add(a.sourceName);
      if (a.destinationName) set.add(a.destinationName);
    });
    if (accountFilter !== "ALL") set.add(accountFilter);
    return Array.from(set).sort();
  }, [rawItems, accountFilter]);

  // Pencarian baru dimulai tanpa filter lama, supaya jumlahnya sama dengan "Lihat semua hasil".
  const [filteredSearch, setFilteredSearch] = useState(search);
  if (filteredSearch !== search) {
    setFilteredSearch(search);
    if (search) {
      setKindFilter("all");
      setAccountFilter("ALL");
    }
  }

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
    triggerToast(`${filteredItems.length} transaksi di halaman ini diunduh.`);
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

  // Alamat dan panel rincian saling mengikuti: ?detail= membuka panel, Kembali menutupnya, dan menutup panel menghapus ?detail=.
  const openedDetail = useRef<string | null>(null);
  const shownDetail = useRef<string | null>(null);
  const latest = useRef({ entry, close, open, openDetails });
  useEffect(() => { latest.current = { entry, close, open, openDetails }; });
  useEffect(() => {
    const current = latest.current;
    if (!detailParam) {
      if (openedDetail.current && current.entry?.id === `activity:${openedDetail.current}`) current.close();
      openedDetail.current = shownDetail.current = null;
      return;
    }
    if (openedDetail.current === detailParam || detail?.id !== detailParam) return;
    setDetailMissing(!detail.item);
    if (!detail.item) { forgetDetail(); return; }
    openedDetail.current = detailParam;
    shownDetail.current = null;
    const searchBox = [...document.querySelectorAll<HTMLElement>(".header-search input, .mobile-search-btn")].find((element) => element.offsetParent);
    current.openDetails(detail.item, searchBox, (next, trigger) => current.open(next, trigger));
  }, [detailParam, detail]);
  useEffect(() => {
    if (!detailParam) return;
    if (entry?.id === `activity:${detailParam}`) shownDetail.current = detailParam;
    else if (shownDetail.current === detailParam) forgetDetail();
  }, [entry, detailParam]);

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
  const unfiltered = kindFilter === "all" && accountFilter === "ALL" && !showVoided && !search;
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
    <div className="mutasi-ribbon" data-tour="transactions-ribbon" role="region" aria-label="Filter dan urutan transaksi">
      <div className="mutasi-ribbon-group mutasi-ribbon-filters">
        <span className="mutasi-ribbon-label">
          <Funnel size={14} aria-hidden="true" />
          <span>Filter:</span>
        </span>
        <select
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="mutasi-select"
          aria-label="Filter akun, hanya untuk baris di halaman ini"
          title="Hanya menyaring baris di halaman ini"
        >
          <option value="ALL">Akun di halaman ini</option>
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
        {accountFilter !== "ALL" && <span className="mutasi-page-scope">Akun hanya disaring di halaman ini</span>}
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
          <option value="amount">Urut: Nominal di halaman ini</option>
        </select>

        <button
          type="button"
          onClick={downloadCsv}
          className="mutasi-btn"
          title="Mengunduh hanya baris yang tampil di halaman ini. Untuk semua transaksi, buka Setelan, Ekspor data."
        >
          <DownloadSimple size={14} weight="bold" aria-hidden="true" />
          <span>Ekspor halaman ini</span>
        </button>
      </div>
    </div>
  );

  const semuaPanel = (
    <div className="mutasi-workspace" data-tour="transactions-table">
      <PageTabOnSignal tab="semua" signal={search} />
      {detailMissing && (
        <div className="mutasi-notice" role="alert">
          <span>Transaksi itu tidak ditemukan. Mungkin sudah dikoreksi atau dibatalkan.</span>
          <button type="button" className="mutasi-btn" onClick={() => setDetailMissing(false)}>Tutup</button>
        </div>
      )}
      {search && (
        <div className="mutasi-notice">
          <span role="status">
            Hasil untuk &ldquo;{search}&rdquo;
            {activityPage.total !== undefined && ` · ${activityPage.total} transaksi`}
          </span>
          <button type="button" className="mutasi-btn" onClick={() => showSearch("", () => {})}>Hapus pencarian</button>
        </div>
      )}
      {commandRibbon}
      {activityPage.error && (
        <div className="mutasi-notice" role="alert">
          <span>Transaksi belum dapat dimuat. {activityPage.error}</span>
          <button type="button" className="mutasi-btn" onClick={activityPage.retry}>Coba lagi</button>
        </div>
      )}
      <ActivityTable
        emptyText={activityPage.error ? "Daftar belum dimuat." : search ? "Tidak ada transaksi yang cocok." : undefined}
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
      title="Transaksi"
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

  return (
    <div className="page transactions-page">
      <PageTabs
        label="Bagian Transaksi"
        heading={heading}
        tabs={[
          { id: "semua", label: "Semua", panel: semuaPanel },
          { id: "otomatisasi", label: "Otomatisasi", panel: otomatisasiPanel },
          { id: "impor", label: "Impor", panel: imporPanel },
        ]}
      />

      <ExcelStatusBar
        rowCount={useOverall ? totals.total : filteredItems.length}
        rowPrefix={useOverall ? "Total" : undefined}
        ofTotal={search ? activityPage.total : useOverall || showVoided || accountFilter !== "ALL" ? undefined : kindFilter === "all" ? totals.total : totals.counts[kindFilter] ?? 0}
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
