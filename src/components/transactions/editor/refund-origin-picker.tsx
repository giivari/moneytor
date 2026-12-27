"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { searchProblem } from "@/lib/finance/activity-search";
import { activityTitle } from "@/lib/finance/activity-title";
import { dayKey, dayText, nearDay } from "@/lib/finance/day-label";
import { formatMinor, minorToInput } from "@/lib/finance/format";
import type { FinanceActivity } from "@/lib/finance/types";
import { ActivityLine, groupByDay } from "../activity-table";
import { NON_ROUTINE_LABEL } from "../../shared/ui/switch-row";
import { FormSheet } from "../../shared/ui/form-sheet";
import { canCover, likelyOrigins, originProblem, refundableMinor, type OwnRefund } from "./refund-origin-rules";
import { useExpenseList } from "./use-expense-list";

const TITLE = "Pengeluaran asal", SEARCH_DELAY_MS = 300;
/** Bila banyak yang sisanya tidak cukup, halaman berikutnya dimuat sendiri sampai ada beberapa baris atau sekian banyak terbaca. */
const ENOUGH_ROWS = 8, READ_AHEAD = 250;

type Option = { item: FinanceActivity; /** Alasan tidak bisa dipilih. */ reason: string | null };
type Group = { key: string; title: string; options: Option[]; /** Tanggalnya sudah menjadi judul kelompok. */ byDay?: boolean };

export const originName = (item: FinanceActivity) => activityTitle(item, "Pengeluaran");

type Props = {
  /** Id tersimpan; boleh versi lama sebuah pengeluaran yang sudah dikoreksi. */
  value: string;
  /** Rinciannya; kosong selama belum dimuat. */
  origin: FinanceActivity | null;
  own: OwnRefund;
  currency: string;
  exponent: number;
  /** Nominal yang diketik, atau null bila belum diisi. */
  needMinor: bigint | null;
  accountId?: string;
  needed?: boolean;
  /** Pesan saat belum diisi (ponsel). */
  message?: string;
  /** `pane` panel kanan yang selalu terbuka, `over` menutupi form, `page` halaman sendiri di ponsel. */
  layout: "pane" | "over" | "page";
  onPick: (item: FinanceActivity) => void;
  /** Mengganti jenis menjadi Pemasukan; kosong bila jenis itu tidak boleh dipilih di sini. */
  onRecordAsIncome?: () => void;
  onPickedByKeyboard?: () => void;
};

/** Pemilih pengeluaran asal refund: yang paling mungkin, lalu semuanya per tanggal, atau dicari di seluruh riwayat. */
export function RefundOriginPicker(props: Props) {
  const { value, origin, own, currency, exponent, needMinor, needed = false, message, layout, onPick, onRecordAsIncome, onPickedByKeyboard } = props;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null), search = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(false);
  const money = (minor: string) => formatMinor(minor, currency, exponent);
  const problem = origin && originProblem(origin, currency, needMinor, own, money);
  const left = origin && refundableMinor(origin, own) > 0n ? `sisa ${formatMinor(refundableMinor(origin, own).toString(), origin.currency, origin.exponent)}` : "";
  const name = origin ? originName(origin) : value ? "Pengeluaran asal tersimpan" : "";
  const invalid = !value ? "Pilih pengeluaran asal dulu." : problem ?? "";
  useEffect(() => { if (layout === "pane") search.current?.setCustomValidity(invalid); }, [layout, invalid]);

  const close = () => { setOpened(false); trigger.current?.focus(); };
  const pick = (item: FinanceActivity, byKeyboard: boolean) => {
    onPick(item);
    if (layout !== "pane") close(); else if (byKeyboard) onPickedByKeyboard?.();
  };
  const list = <OriginList {...props} id={id} search={search} onPick={pick} onRecordAsIncome={onRecordAsIncome && (() => { setOpened(false); onRecordAsIncome(); })} onEscape={layout === "over" ? close : undefined} />;

  if (layout === "pane") return <div className="entry-side" data-needed={needed || undefined}>
    <div className="category-panel origin-panel" data-layout="pane">
      <div className="category-chosen origin-chosen" data-needed={needed || Boolean(problem) || undefined} role="status">
        <span>Refund dari</span><strong title={name}>{name || "Belum dipilih"}</strong>{left && <small>{left}</small>}
        {problem && <small className="entry-message">{problem}</small>}
      </div>
      {list}
    </div>
  </div>;

  const alert = message ?? problem;
  return <>
    <button ref={trigger} type="button" className="entry-row" data-arrow="true" data-needed={needed || Boolean(alert) || undefined} aria-haspopup="dialog" onClick={() => setOpened(true)}>
      <span className="entry-label">Refund dari</span>
      <span className="entry-value">{name ? <span className="entry-copy"><strong>{name}</strong>{left && <small className="entry-always">{left}</small>}</span> : <span className="entry-placeholder">Pilih pengeluaran asal</span>}</span>
      {alert && <small className="entry-message" role="alert">{alert}</small>}
    </button>
    {opened && layout === "over" && <div className="category-panel origin-panel" data-layout="over" role="dialog" aria-label={TITLE}>
      <div className="category-over-heading"><strong>{TITLE}</strong><button type="button" className="finance-secondary" onClick={close}>Tutup</button></div>
      {list}
    </div>}
    {opened && layout === "page" && <FormSheet full title={TITLE} onClose={() => setOpened(false)}>{list}</FormSheet>}
  </>;
}

function OriginList({ id, search, value, origin, own, currency, exponent, needMinor, accountId, layout, onPick, onRecordAsIncome, onEscape }: Omit<Props, "onPick" | "onPickedByKeyboard"> & {
  id: string; search: React.RefObject<HTMLInputElement | null>; onPick: (item: FinanceActivity, byKeyboard: boolean) => void; onEscape?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const typed = query.trim(), short = typed ? searchProblem(typed) : null;
  const recent = useExpenseList("");
  // Nominal yang sama persis dicari di seluruh riwayat, supaya "Kemungkinan besar" tidak bergantung pada halaman yang sudah dimuat.
  const amountText = needMinor !== null && needMinor > 9n ? minorToInput(needMinor.toString(), exponent) : null;
  const exact = useExpenseList(amountText, SEARCH_DELAY_MS);
  const found = useExpenseList(typed && !short ? typed : null, SEARCH_DELAY_MS);
  const shown = typed ? found : recent;
  const today = dayKey(new Date()), day = (at: string) => nearDay(dayKey(at), today) || dayText(dayKey(at), today);

  const fitting = recent.items.filter((item) => canCover(item, currency, needMinor, own));
  const readMore = !recent.loading && !recent.error && recent.hasMore && fitting.length < ENOUGH_ROWS && recent.items.length < READ_AHEAD ? recent.more : null;
  useEffect(() => { readMore?.(); });

  const usable = (item: FinanceActivity): Option => ({ item, reason: null });
  const whyNot = (item: FinanceActivity): string | null => {
    if (canCover(item, currency, needMinor, own)) return null;
    if (item.currency !== currency) return `memakai ${item.currency}`;
    const left = refundableMinor(item, own);
    return left > 0n ? `sisa hanya ${formatMinor(left.toString(), item.currency, item.exponent)}` : "sudah di-refund seluruhnya";
  };
  const likely = likelyOrigins([...exact.items, ...recent.items], { currency, needMinor, accountId, own });
  const groups: Group[] = typed ? [{ key: "found", title: "Hasil pencarian", options: found.items.map((item) => ({ item, reason: whyNot(item) })) }] : [
    { key: "likely", title: "Kemungkinan besar", options: likely.map(usable) },
    ...groupByDay(fitting).map((group) => ({ key: group.day, title: nearDay(group.day, today) || dayText(group.day, today), options: group.items.map(usable), byDay: true })),
  ].filter((group) => group.options.length);
  const options = groups.flatMap((group) => group.options), current = Math.min(active, options.length - 1);
  const starts = groups.map((_, index) => groups.slice(0, index).reduce((sum, group) => sum + group.options.length, 0));

  useEffect(() => { if (layout === "over") search.current?.focus(); }, [layout, search]);
  function goTo(index: number) {
    if (index >= options.length && shown.hasMore) return shown.more();
    const next = Math.max(0, Math.min(index, options.length - 1));
    setActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  function choose(option: Option | undefined, byKeyboard = false) {
    if (!option || option.reason) return;
    setQuery("");
    setActive(0);
    onPick(option.item, byKeyboard);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      goTo(current + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(options[current], true);
    } else if (event.key === "Escape" && (query || onEscape)) {
      event.preventDefault();
      event.stopPropagation();
      if (query) { setQuery(""); setActive(0); } else onEscape?.();
    }
  }

  const oldest = recent.items.at(-1);
  const enough = needMinor === null ? "" : ` dengan sisa minimal ${formatMinor(needMinor.toString(), currency, exponent)}`;
  const note: ReactNode = short ? short : shown.error ? `Pengeluaran belum bisa dimuat. ${shown.error}`
    : shown.loading ? "Memuat pengeluaran…"
      : typed ? !options.length && "Tidak ada pengeluaran yang cocok."
        : shown.hasMore && oldest ? `Dimuat sampai ${day(oldest.occurredAt)}${fitting.length ? "" : `, belum ada${enough}`}.`
          : !fitting.length && `Tidak ada pengeluaran${enough}.`;

  const field = <input ref={search} className="category-search" type="text" role="combobox" aria-label="Cari pengeluaran" placeholder="Cari catatan, kategori, akun, atau nominal" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
    aria-expanded="true" aria-autocomplete="list" aria-controls={`${id}-list`} aria-activedescendant={options.length ? `${id}-${current}` : undefined} value={query}
    onChange={(event) => { event.stopPropagation(); setQuery(event.target.value); setActive(0); }} onKeyDown={onKeyDown} />;
  return <>
    {layout !== "page" && field}
    <div className="origin-list" onMouseDown={(event) => { if (!(event.target as Element).closest("button")) event.preventDefault(); }}>
      <div id={`${id}-list`} role="listbox" aria-label={TITLE} aria-busy={shown.loading}>
        {groups.map((group, at) => <div key={group.key} role="group" aria-label={group.title}>
          <h3 className="list-band" role="presentation">{group.title}</h3>
          {group.options.map(({ item, reason }, index) => {
            const position = starts[at] + index, refunded = BigInt(item.refundedMinor ?? "0") > 0n;
            const context = [!group.byDay && day(item.occurredAt), item.nonRoutine && NON_ROUTINE_LABEL, item.categoryName?.trim() !== originName(item) && item.categoryName, item.sourceName].filter(Boolean).join(" · ");
            return <div key={item.id} id={`${id}-${position}`} role="option" className="list-row" title={`${originName(item)}\n${context}`} aria-selected={value === item.id || origin?.id === item.id} aria-disabled={Boolean(reason) || undefined}
              data-active={position === current || undefined} onClick={() => choose({ item, reason })}>
              <ActivityLine item={item} context={context} aside={reason ?? (refunded ? `sisa ${formatMinor(refundableMinor(item, own).toString(), item.currency, item.exponent)}` : "")} />
            </div>;
          })}
        </div>)}
      </div>
      <div className="origin-end">
        {note && <p role="status">{note}</p>}
        {shown.error && !short ? <button type="button" className="finance-secondary" onClick={shown.retry}>Coba lagi</button>
          : shown.hasMore && !shown.loading && !short && <button type="button" className="finance-secondary" onClick={shown.more}>Muat lagi</button>}
        {onRecordAsIncome && <p>Pengeluaran asalnya belum tercatat? <button type="button" className="text-link" onClick={onRecordAsIncome}>Catat sebagai Pemasukan</button></p>}
      </div>
    </div>
    {layout === "page" && <div className="category-page-foot">{field}</div>}
  </>;
}
