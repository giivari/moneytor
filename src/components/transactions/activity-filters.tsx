"use client";

import { ArrowDown, ArrowUp } from "@phosphor-icons/react";
import type { FinanceActivity } from "@/lib/finance/types";
import type { SortDirection } from "@/lib/list-order";
import { FormSheet } from "../shared/ui/form-sheet";
import { NON_ROUTINE_LABEL, SwitchRow } from "../shared/ui/switch-row";
import { ICON_SM } from "../shared/ui/icon-size";
import { ACTIVITY_LABELS } from "./activity-meta";
import { SelectRow } from "../shared/ui/select-row";

/** "non_routine" disaring di browser, hanya untuk baris yang sudah dimuat; jenis lainnya disaring server. */
export type KindFilter = "all" | "non_routine" | FinanceActivity["kind"];
export type SortBy = "occurred" | "created" | "amount";
export const ALL_ACCOUNTS = "ALL";

const KINDS: readonly FinanceActivity["kind"][] = ["expense", "income", "transfer", "repay", "refund", "borrow", "adjustment"];
const SORTS: Record<SortBy, string> = { occurred: "Tanggal transaksi", created: "Waktu input", amount: "Nominal di halaman ini" };
const SHOW_CHANGED = "Tampilkan yang diubah dan dibatalkan";

export type ActivityFilterState = Readonly<{
  kind: KindFilter; onKind: (kind: KindFilter) => void;
  account: string; accountNames: readonly string[]; onAccount: (name: string) => void;
  showChanged: boolean; onShowChanged: (shown: boolean) => void;
  sortBy: SortBy; onSortBy: (sortBy: SortBy) => void;
  direction: SortDirection; onDirection: (direction: SortDirection) => void;
}>;

export const activeFilterCount = ({ kind, account, showChanged }: ActivityFilterState) =>
  Number(kind !== "all") + Number(account !== ALL_ACCOUNTS) + Number(showChanged);

const directionLabels = (sortBy: SortBy): Record<SortDirection, string> =>
  sortBy === "amount" ? { desc: "Terbesar", asc: "Terkecil" } : { desc: "Terbaru", asc: "Terlama" };

const kindOptions = <>
  <option value="all">Semua jenis</option>
  {KINDS.map((kind) => <option key={kind} value={kind}>{ACTIVITY_LABELS[kind]}</option>)}
  <option value="non_routine">{NON_ROUTINE_LABEL} (di halaman ini)</option>
</>;

/** Laptop dan tablet: semua filter dan urutan dalam satu baris di atas daftar. */
export function ActivityRibbon(filters: ActivityFilterState) {
  const { sortBy, direction } = filters;
  const Arrow = direction === "desc" ? ArrowDown : ArrowUp;
  return (
    <div className="mutasi-ribbon wide-only" data-tour="transactions-ribbon" role="region" aria-label="Filter dan urutan transaksi">
      <select className="mutasi-select" value={filters.account} onChange={(event) => filters.onAccount(event.target.value)}
        aria-label="Filter akun, hanya untuk baris di halaman ini" title="Hanya menyaring baris di halaman ini">
        <option value={ALL_ACCOUNTS}>Semua akun</option>
        {filters.accountNames.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <select className="mutasi-select" value={filters.kind} onChange={(event) => filters.onKind(event.target.value as KindFilter)} aria-label="Filter berdasarkan jenis transaksi">{kindOptions}</select>
      <label className="mutasi-toggle">
        <input type="checkbox" checked={filters.showChanged} onChange={(event) => filters.onShowChanged(event.target.checked)} />
        <span>{SHOW_CHANGED}</span>
      </label>
      <div className="mutasi-sort" data-tour="transactions-sort">
        <select className="mutasi-select" aria-label="Urutkan transaksi" value={sortBy} onChange={(event) => filters.onSortBy(event.target.value as SortBy)}>
          {(Object.keys(SORTS) as SortBy[]).map((key) => <option key={key} value={key}>{SORTS[key]}</option>)}
        </select>
        <button type="button" className="finance-secondary" title={sortBy === "amount" ? "Ubah arah urutan nominal" : "Ubah arah urutan waktu"} onClick={() => filters.onDirection(direction === "desc" ? "asc" : "desc")}>
          <Arrow size={ICON_SM} aria-hidden="true" /><span>{directionLabels(sortBy)[direction]}</span>
        </button>
      </div>
    </div>
  );
}

/** Ponsel: halaman Filter. Tiap pilihan langsung berlaku; "Tampilkan" kembali ke daftar. */
export function ActivityFilterSheet({ onClose, ...filters }: ActivityFilterState & { onClose: () => void }) {
  const { account, sortBy, direction } = filters;
  const directions = directionLabels(sortBy);
  return (
    <FormSheet title="Filter" full onClose={onClose}>
      <div className="mutasi-filter-page">
        <div className="entry-rows entry-list">
          <SelectRow label="Jenis" value={filters.kind} placeholder="Semua jenis" onChange={(value) => filters.onKind(value as KindFilter)}
            shown={<strong>{filters.kind === "all" ? "Semua" : filters.kind === "non_routine" ? NON_ROUTINE_LABEL : ACTIVITY_LABELS[filters.kind]}</strong>}>{kindOptions}</SelectRow>
          <SelectRow label="Akun di halaman ini" value={account} placeholder="Semua" onChange={filters.onAccount} shown={<strong>{account === ALL_ACCOUNTS ? "Semua" : account}</strong>}>
            <option value={ALL_ACCOUNTS}>Semua</option>
            {filters.accountNames.map((name) => <option key={name} value={name}>{name}</option>)}
          </SelectRow>
          <SwitchRow label={SHOW_CHANGED} checked={filters.showChanged} onChange={filters.onShowChanged} />
          <SelectRow label="Urut menurut" value={sortBy} placeholder="Tanggal transaksi" onChange={(value) => filters.onSortBy(value as SortBy)} shown={<strong>{SORTS[sortBy]}</strong>}>
            {(Object.keys(SORTS) as SortBy[]).map((key) => <option key={key} value={key}>{SORTS[key]}</option>)}
          </SelectRow>
          <SelectRow label="Urutan" value={direction} placeholder="Terbaru" onChange={(value) => filters.onDirection(value as SortDirection)} shown={<strong>{directions[direction]}</strong>}>
            <option value="desc">{directions.desc}</option>
            <option value="asc">{directions.asc}</option>
          </SelectRow>
        </div>
        {(account !== ALL_ACCOUNTS || filters.kind === "non_routine") && <p className="mutasi-scope">{account !== ALL_ACCOUNTS ? "Akun" : NON_ROUTINE_LABEL} hanya disaring di halaman ini.</p>}
      </div>
      <div className="form-sheet-foot mutasi-filter-foot">
        <button type="button" className="button-primary" onClick={onClose}>Tampilkan</button>
        <button type="button" className="finance-secondary" disabled={!activeFilterCount(filters)} onClick={() => { filters.onKind("all"); filters.onAccount(ALL_ACCOUNTS); filters.onShowChanged(false); }}>Hapus filter</button>
      </div>
    </FormSheet>
  );
}
