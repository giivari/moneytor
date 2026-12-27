"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowsDownUp,
  FileCsv,
  Funnel,
} from "@phosphor-icons/react";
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
import { ActivityInspector } from "./activity-inspector";
import { ACTIVITY_LABELS, feeMinor, totalMinor } from "./activity-meta";
import { ActivityTable } from "./activity-table";

const VOIDED_ROW_MS = 2500;

export function TransactionsView(props: {
  activities: FinanceActivity[];
  /** Transaksi pada ?detail=; `item` null bila sudah tidak aktif atau tidak ada. */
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
  const [kindFilter, setKindFilter] = useState<"all" | FinanceActivity["kind"]>("all");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");
  const [showVoided, setShowVoided] = useState(false);
  const [sortBy, setSortBy] = useState<"occurred" | "created" | "amount">("occurred");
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
    else if (shownDetail.current === detailParam) forgetDetail();
  }, [entry, detailParam]);

  const primary = filteredItems[0];
  const pCurr = primary?.currency ?? "IDR";

  // Total uang hanya untuk seluruh catatan, dihitung server. Saat disaring, menjumlahkan baris yang dimuat akan tampak seperti total semuanya.
  const pageOnly = accountFilter !== "ALL" || showVoided;
  const overall = totals.currencies.find((entry) => entry.currency === pCurr) ?? totals.currencies[0];
  const others = totals.total - (totals.counts.expense ?? 0) - (totals.counts.income ?? 0) - (totals.counts.transfer ?? 0);

  const month = monthly.find((m) => m.currency === pCurr) ?? monthly[0];
  const monthExpense = month ? formatMinor(BigInt(month.expenseMinor) < 0n ? "0" : month.expenseMinor, month.currency, month.exponent) : "Rp0";
  // Beberapa mata uang tidak dijumlahkan: sebutkan yang dihitung.
  const several = new Set([...totals.currencies, ...monthly].map((entry) => entry.currency)).size > 1;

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
      </div>
    </div>
  );

  const money = (value: string | bigint) => (overall ? formatMinor(value.toString(), overall.currency, overall.exponent) : "");
  const net = overall ? BigInt(overall.inMinor) - BigInt(overall.outMinor) : 0n;
  const summary = pageOnly ? (
    <span>{activityPage.loading ? "Memuat…" : <><strong>{filteredItems.length} baris</strong> di halaman ini</>}</span>
  ) : search ? undefined : kindFilter !== "all" ? (
    <span><strong>{totals.counts[kindFilter] ?? 0}</strong> {ACTIVITY_LABELS[kindFilter].toLowerCase()}</span>
  ) : (
    <div className="mutasi-summary" role="group" aria-label="Ringkasan transaksi">
      <section aria-label="Belanja bulan ini">
        <p>Belanja bulan ini{several && month && <>, hanya {month.currency}</>}</p>
        <strong className="mutasi-summary-value">{monthExpense}</strong>
      </section>
      <section aria-label="Sepanjang waktu">
        <p>
          Sepanjang waktu{several && overall && <>, hanya {overall.currency}</>} · {totals.total} transaksi
          <span className="mutasi-summary-counts">
            : {totals.counts.expense ?? 0} pengeluaran, {totals.counts.income ?? 0} pemasukan, {totals.counts.transfer ?? 0} transfer{others > 0 && <>, {others} lainnya</>}
          </span>
        </p>
        {overall && <dl>
          <div><dt>Masuk</dt><dd className="pnl-positive">+{money(overall.inMinor)}</dd></div>
          <div><dt>Keluar</dt><dd className="pnl-negative">−{money(overall.outMinor)}</dd>
            {BigInt(overall.feeMinor) > 0n && <dd className="mutasi-summary-note">termasuk biaya tambahan {money(overall.feeMinor)}</dd>}</div>
          <div><dt>Selisih</dt><dd className={net < 0n ? "pnl-negative" : "pnl-positive"}>{net < 0n ? "−" : "+"}{money(net < 0n ? -net : net)}</dd>
            <dd className="mutasi-summary-note">pemasukan dikurangi pengeluaran, bukan perubahan saldo</dd></div>
        </dl>}
      </section>
    </div>
  );

  const semuaPanel = (
    <div className="mutasi-workspace" data-tour="transactions-table">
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
