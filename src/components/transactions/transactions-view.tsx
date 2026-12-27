"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileCsv, Funnel } from "@phosphor-icons/react";
import type { ActivityTotals } from "@/lib/domain/activity-totals";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { formatMinor, minorToInput } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { useActivityPage } from "../activity-page";
import { useFinanceFeedback } from "../shared/ui/finance-feedback";
import { useInspector, useInspectorSync, type InspectorEntry } from "../shared/ui/inspector";
import { PageHeader } from "../shared/layout/page-header";
import { DropdownMenu } from "../shared/ui/dropdown-menu";
import { SettleReceivableDialog } from "../settle-receivable-dialog";
import { TransactionEditor } from "../transaction-editor";
import { forgetDetail, showSearch, useSearchLocation } from "../shared/list/use-search-location";
import { useListSort } from "../shared/list/use-list-sort";
import { afterBackLayer } from "../shared/ui/use-back-layer";
import { ICON_SM } from "../shared/ui/icon-size";
import { activeFilterCount, ActivityFilterSheet, ActivityRibbon, ALL_ACCOUNTS, type ActivityFilterState, type KindFilter, type SortBy } from "./activity-filters";
import { ActivityInspector } from "./activity-inspector";
import { ActivitySummaryBar, ActivitySummaryRow } from "./activity-summary";
import { ACTIVITY_LABELS, feeMinor, totalMinor } from "./activity-meta";
import { ActivityTable } from "./activity-table";

const VOIDED_ROW_MS = 2500;

export function TransactionsView(props: {
  activities: FinanceActivity[];
  /** Transaksi pada ?detail=; `item` versi terakhirnya, atau null bila tidak ada. */
  detail?: { id: string; item: FinanceActivity | null } | null;
  monthly: { currency: string; exponent: number; expenseMinor: string }[];
  /** Count and money totals over every posted activity, independent of the rows loaded in the list. */
  totals: ActivityTotals;
}) {
  const { activities, detail = null, monthly, totals } = props;
  const { refresh, refreshing, notify, reportActivity } = useFinanceFeedback();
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
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [accountFilter, setAccountFilter] = useState<string>(ALL_ACCOUNTS);
  const [showVoided, setShowVoided] = useState(false);
  const [sortBy, setSortBy] = useState<SortBy>("occurred");
  const [filtering, setFiltering] = useState(false);
  const [detailMissing, setDetailMissing] = useState(false);

  const [editing, setEditing] = useState<FinanceActivity | null>(null);
  const [refundPreset, setRefundPreset] = useState<TransactionPreset | null>(null);
  const [settlingReceivableId, setSettlingReceivableId] = useState<string | null>(null);
  const sort = useListSort("transactions");
  // Baris yang baru dibatalkan tetap di tempatnya selama disorot, lalu hilang.
  const [voided, setVoided] = useState<{ item: FinanceActivity; index: number } | null>(null);
  useEffect(() => {
    if (!voided) return;
    const timer = setTimeout(() => setVoided(null), VOIDED_ROW_MS);
    return () => clearTimeout(timer);
  }, [voided]);

  const orderBy = sortBy === "created" ? "created" : "occurred";
  const activityPage = useActivityPage(activities, kindFilter, showVoided, sort.direction, orderBy, search);
  const rawItems = activityPage.items;

  const accountNames = useMemo(() => {
    const set = new Set<string>();
    rawItems.forEach((a) => {
      if (a.sourceName) set.add(a.sourceName);
      if (a.destinationName) set.add(a.destinationName);
    });
    if (accountFilter !== ALL_ACCOUNTS) set.add(accountFilter);
    return Array.from(set).sort();
  }, [rawItems, accountFilter]);

  // Pencarian baru dimulai tanpa filter lama, supaya jumlahnya sama dengan "Lihat semua hasil".
  const [filteredSearch, setFilteredSearch] = useState(search);
  if (filteredSearch !== search) {
    setFilteredSearch(search);
    if (search) {
      setKindFilter("all");
      setAccountFilter(ALL_ACCOUNTS);
    }
  }

  const filteredItems = useMemo(() => {
    let list = rawItems;
    if (accountFilter !== ALL_ACCOUNTS) {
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
    if (voided) {
      list = list.filter((entry) => entry.id !== voided.item.id);
      list = [...list.slice(0, voided.index), voided.item, ...list.slice(voided.index)];
    }
    return list;
  }, [rawItems, accountFilter, sortBy, sort.direction, voided]);

  function showVoidedRow(item: FinanceActivity) {
    const index = latest.current.items.findIndex((entry) => entry.id === item.id);
    if (index >= 0) setVoided({ item: { ...item, status: "voided" }, index });
    refresh();
    reportActivity({ id: item.id, title: item.categoryName ?? ACTIVITY_LABELS[item.kind], amount: formatMinor(item.baseAmountMinor, item.currency, item.exponent), result: "dibatalkan", editable: false });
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
    notify(`${filteredItems.length} transaksi diunduh.`);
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
    emit(
      {
        id: `activity:${item.id}`,
        title: "Rincian transaksi",
        subtitle: ACTIVITY_LABELS[item.kind],
        body: (
          <ActivityInspector
            key={item.id}
            item={item}
            onEdit={setEditing}
            onRefund={openRefund}
            onSettle={setSettlingReceivableId}
            onVoided={showVoidedRow}
          />
        ),
      },
      trigger ?? (document.activeElement as HTMLElement | null)
    );
  }

  // Alamat dan panel rincian saling mengikuti: ?detail= membuka panel, Kembali menutupnya, dan menutup panel menghapus ?detail=.
  const openedDetail = useRef<string | null>(null);
  const shownDetail = useRef<string | null>(null);
  const latest = useRef({ entry, close, open, openDetails, items: filteredItems });
  useEffect(() => { latest.current = { entry, close, open, openDetails, items: filteredItems }; });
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
    // Di ponsel panel punya entri riwayat sendiri; alamatnya diganti setelah entri itu dibuang.
    else if (shownDetail.current === detailParam) afterBackLayer(() => { if (new URLSearchParams(window.location.search).get("detail") === detailParam) forgetDetail(); });
  }, [entry, detailParam]);

  // Total uang hanya untuk seluruh catatan, dihitung server. Saat disaring, menjumlahkan baris yang dimuat akan tampak seperti total semuanya.
  const pageOnly = accountFilter !== ALL_ACCOUNTS || showVoided;
  const filters: ActivityFilterState = {
    kind: kindFilter, onKind: setKindFilter,
    account: accountFilter, accountNames, onAccount: setAccountFilter,
    showChanged: showVoided, onShowChanged: setShowVoided,
    sortBy, onSortBy: setSortBy,
    direction: sort.direction, onDirection: sort.setDirection,
  };
  const filterCount = activeFilterCount(filters);
  const totalsProps = { totals, monthly, currency: filteredItems[0]?.currency ?? "IDR" };
  const counted = pageOnly
    ? activityPage.loading ? "Memuat…" : <><strong>{filteredItems.length} baris</strong> di halaman ini</>
    : kindFilter !== "all" && !search ? <><strong>{totals.counts[kindFilter] ?? 0}</strong> {ACTIVITY_LABELS[kindFilter].toLowerCase()}</> : null;
  const summary = <>
    {counted ? <span className="wide-only">{counted}</span> : !search && <ActivitySummaryRow {...totalsProps} />}
    <ActivitySummaryBar {...totalsProps}>
      <button type="button" className="finance-secondary mutasi-filter-button" data-tour="transactions-ribbon" aria-haspopup="dialog" aria-label={filterCount ? `Filter, ${filterCount} aktif` : "Filter"} onClick={() => setFiltering(true)}>
        <Funnel size={ICON_SM} aria-hidden="true" /><span>Filter</span>{filterCount > 0 && <span className="nav-count">{filterCount}</span>}
      </button>
    </ActivitySummaryBar>
  </>;

  const semuaPanel = (
    <div className="mutasi-workspace" data-tour="transactions-table">
      {detailMissing && (
        <div className="mutasi-notice" role="alert">
          <span>Transaksi itu tidak ditemukan.</span>
          <button type="button" className="finance-secondary" onClick={() => setDetailMissing(false)}>Tutup</button>
        </div>
      )}
      {search && (
        <div className="mutasi-notice">
          <span role="status">
            Hasil untuk &ldquo;{search}&rdquo;
            {activityPage.total !== undefined && ` · ${activityPage.total} transaksi`}
          </span>
          <button type="button" className="finance-secondary" onClick={() => showSearch("", () => {})}>Hapus pencarian</button>
        </div>
      )}
      <ActivityRibbon {...filters} />
      {counted && <p className="mutasi-scope phone-only">{counted}</p>}
      {activityPage.error && (
        <div className="mutasi-notice" role="alert">
          <span>Transaksi belum dapat dimuat. {activityPage.error}</span>
          <button type="button" className="finance-secondary" onClick={activityPage.retry}>Coba lagi</button>
        </div>
      )}
      <ActivityTable
        emptyText={activityPage.error ? "Daftar belum dimuat." : search ? "Tidak ada transaksi yang cocok." : undefined}
        items={filteredItems}
        loading={activityPage.loading}
        pageNumber={activityPage.pageNumber}
        hasNext={activityPage.hasNext}
        timeMode={orderBy}
        byDay={sortBy === "occurred"}
        onPrevious={activityPage.previous}
        onNext={activityPage.next}
        onOpenDetails={(item, trigger) => openDetails(item, trigger)}
      />
    </div>
  );

  const moreActions = (
    <DropdownMenu label="Aksi lain">
      {(close) => (
        <button type="button" className="export-dropdown-item" role="menuitem" onClick={() => { close(); downloadCsv(); }}>
          <span className="export-dropdown-badge" data-format="csv">
            <FileCsv size={16} weight="duotone" aria-hidden="true" />
            <span>CSV</span>
          </span>
          <span className="export-dropdown-copy">
            <strong>Ekspor halaman ini</strong>
            <small>Hanya baris yang tampil di halaman ini. Untuk semua transaksi, buka Setelan, Ekspor data.</small>
          </span>
        </button>
      )}
    </DropdownMenu>
  );

  return (
    <div className="page transactions-page">
      <PageHeader title="Transaksi" summary={summary} actions={moreActions} />
      {semuaPanel}
      {filtering && <ActivityFilterSheet {...filters} onClose={() => setFiltering(false)} />}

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
