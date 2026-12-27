"use client";

import { Fragment } from "react";
import { activityTitle } from "@/lib/finance/activity-title";
import { dayKey, dayText, nearDay, timeText } from "@/lib/finance/day-label";
import type { FinanceActivity } from "@/lib/finance/types";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ActivityMark } from "../shared/ui/category-mark";
import { NON_ROUTINE_LABEL } from "../shared/ui/switch-row";
import { Chip } from "../shared/ui/ui";
import { ACTIVITY_KIND_TONES, ACTIVITY_LABELS, ACTIVITY_STATUS_LABELS, activityAmount, activityFeeText, activityRoute } from "./activity-meta";

type ActivityTableProps = {
  items: FinanceActivity[];
  loading?: boolean;
  pageNumber?: number;
  hasNext?: boolean;
  /** Teks saat tidak ada baris dan tidak sedang memuat. */
  emptyText?: string;
  timeMode?: "occurred" | "created";
  /** Dikelompokkan per tanggal transaksi; hanya masuk akal bila urutannya menurut tanggal itu. */
  byDay?: boolean;
  /** Tanpa kolom kategori, untuk kolom sempit. */
  compact?: boolean;
  /** Jumlah baris paling banyak di ponsel. */
  phoneCount?: number;
  onPrevious?: () => void;
  onNext?: () => void;
  onOpenDetails: (item: FinanceActivity, trigger: HTMLElement) => void;
};

/** Isi satu `list-row` transaksi: ikon, judul dan nominal, lalu keterangan. Dipakai daftar ponsel dan pemilih pengeluaran asal refund. */
export function ActivityLine({ item, context, aside }: { item: FinanceActivity; context: string; /** Teks kecil di bawah nominal. */ aside?: string }) {
  const amount = activityAmount(item);
  return <>
    <ActivityMark item={item} />
    <span className="list-copy">
      <span className="list-line"><strong>{activityTitle(item, ACTIVITY_LABELS[item.kind])}</strong><FinancialAmount value={amount.text} className={amount.tone} /></span>
      <span className="list-line"><small>{context}</small>{aside && <small>{aside}</small>}</span>
    </span>
  </>;
}

export function groupByDay(items: readonly FinanceActivity[]): { day: string; items: FinanceActivity[] }[] {
  const groups: { day: string; items: FinanceActivity[] }[] = [];
  for (const item of items) {
    const day = dayKey(item.occurredAt);
    if (groups.at(-1)?.day === day) groups.at(-1)!.items.push(item); else groups.push({ day, items: [item] });
  }
  return groups;
}

export function ActivityTable({
  items,
  loading = false,
  pageNumber = 1,
  hasNext = false,
  emptyText = "Tidak ada transaksi pada filter ini.",
  timeMode = "occurred",
  byDay = false,
  compact = false,
  phoneCount,
  onPrevious,
  onNext,
  onOpenDetails,
}: ActivityTableProps) {
  const today = dayKey(new Date());
  const group = (list: FinanceActivity[]) => (byDay ? groupByDay(list) : [{ day: "", items: list }]);
  const groups = group(items);
  const columns = ["time", "note", ...(compact ? [] : ["category"]), "route", "total"];
  const heading = (day: string) => nearDay(day, today) || dayText(day, today);
  const full = (at: string) => `${dayText(dayKey(at), today, true)}, ${timeText(at)}`;
  const shownAt = (item: FinanceActivity) => (timeMode === "created" ? item.createdAt ?? item.occurredAt : item.occurredAt);
  /** Semua yang ditampilkan satu baris, sama untuk tabel dan daftar ponsel. */
  const read = (item: FinanceActivity) => ({
    title: activityTitle(item, ACTIVITY_LABELS[item.kind]),
    kind: item.kind === "expense" ? null : ACTIVITY_LABELS[item.kind],
    status: item.status === "voided" || item.status === "superseded" ? ACTIVITY_STATUS_LABELS[item.status] : null,
    route: activityRoute(item),
    amount: activityAmount(item),
    fee: activityFeeText(item),
    otherTime: timeMode === "created" ? `Waktu transaksi: ${full(item.occurredAt)}` : item.createdAt ? `Dicatat pada: ${full(item.createdAt)}` : undefined,
  });
  const empty = <p className="mutasi-empty-state">{loading ? "Memuat transaksi…" : emptyText}</p>;

  return (
    <div className="mutasi-list">
      <div className="mutasi-table-desktop" data-activity-list aria-busy={loading}>
        {!items.length ? empty : (
          <table className="mutasi-table" data-by-day={byDay || undefined} data-compact={compact || undefined}>
            <colgroup>{columns.map((name) => <col key={name} className={`mutasi-col-${name}`} />)}</colgroup>
            <thead className="sr-only">
              <tr>
                <th scope="col">{byDay ? "Jam" : timeMode === "created" ? "Waktu input" : "Waktu"}</th>
                <th scope="col">Catatan</th>
                {!compact && <th scope="col">Kategori</th>}
                <th scope="col">Akun</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            {groups.map((group, index) => (
              <tbody key={group.day || index}>
                {byDay && <tr className="mutasi-day"><th colSpan={columns.length} scope="rowgroup">{heading(group.day)}</th></tr>}
                {group.items.map((item) => {
                  const { title, kind, status, route, amount, fee, otherTime } = read(item);
                  return (
                    <tr key={item.id} className="mutasi-row" data-activity-id={item.id} data-voided={item.status === "voided"}
                      onClick={(event) => onOpenDetails(item, event.currentTarget.querySelector("button") ?? event.currentTarget)}>
                      <td className="mutasi-col-time" title={otherTime}>{byDay ? timeText(item.occurredAt) : full(shownAt(item))}</td>
                      <td className="mutasi-col-note">
                        <span className="mutasi-note">
                          <ActivityMark item={item} />
                          <button type="button" className="mutasi-open" aria-haspopup="dialog" title={title}>{title}</button>
                          {kind && item.kind !== "expense" && <Chip tone={ACTIVITY_KIND_TONES[item.kind]}>{kind}</Chip>}
                          {item.nonRoutine && <Chip tone="neutral">{NON_ROUTINE_LABEL}</Chip>}
                          {status && <Chip tone="warning">{status}</Chip>}
                        </span>
                      </td>
                      {!compact && <td className="mutasi-col-category" title={item.categoryName ?? undefined}>{item.categoryName || "—"}</td>}
                      <td className="mutasi-col-route" title={route}>{route}</td>
                      <td className="mutasi-col-total">
                        <FinancialAmount value={amount.text} className={amount.tone} />
                        {fee && <small>termasuk {fee}</small>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        )}
      </div>

      <div className="mutasi-list-mobile" data-activity-list aria-busy={loading}>
        {!items.length ? empty : group(items.slice(0, phoneCount)).map((group, index) => (
          <Fragment key={group.day || index}>
            {byDay && <h2 className="mutasi-day">{heading(group.day)}</h2>}
            <ul className="list-rows" aria-label={byDay ? `Transaksi ${heading(group.day)}` : "Daftar transaksi"}>
              {group.items.map((item) => {
                const { title, kind, status, route, fee } = read(item);
                const at = shownAt(item);
                return (
                  <li key={item.id} data-activity-id={item.id} data-voided={item.status === "voided"}>
                    <button type="button" className="list-row" aria-haspopup="dialog" onClick={(event) => onOpenDetails(item, event.currentTarget)}>
                      <ActivityLine item={item} aside={fee} context={[status, !byDay && `${timeMode === "created" ? "Input " : ""}${dayText(dayKey(at), today)}`, item.nonRoutine && NON_ROUTINE_LABEL, kind, item.categoryName?.trim() !== title && item.categoryName, route].filter(Boolean).join(" · ")} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Fragment>
        ))}
      </div>

      {(pageNumber > 1 || hasNext) && (
        <div className="mutasi-pager">
          <span>Halaman {pageNumber}</span>
          {pageNumber > 1 && <button type="button" className="finance-secondary" disabled={loading} onClick={onPrevious}>Sebelumnya</button>}
          <button type="button" className="finance-secondary" disabled={loading || !hasNext} onClick={onNext}>Berikutnya</button>
        </div>
      )}
    </div>
  );
}
