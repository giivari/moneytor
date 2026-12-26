"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SquaresFour } from "@phosphor-icons/react";
import type { CatalogRecord } from "@/lib/finance/types";
import { ICON_MD } from "../../shared/ui/icon-size";
import { CategoryCreate } from "./category-create";
import { CategoryIcon } from "./category-icons";
import { CategoryPage } from "./category-page";
import { frequentCategories, quickCategories } from "./category-search";
import type { CategoryUse } from "./last-used";
import { NO_CATEGORY, useCategoryChoices } from "./use-category-choices";
import { useFormMode } from "./use-form-mode";

export { NO_CATEGORY };
const CREATE = "create";

/** Bagian daftar. Kolom `main` dan `sub` berdampingan. */
type Zone = "often" | "main" | "sub" | "foot" | "found";
type Choice = { key: string; text: string; count?: number; hint?: string | null; usedFor?: string | null };

/**
 * Pemilih kategori: jelajahi kategori utama lalu isinya, atau ketik untuk mencari. `value` adalah id kategori,
 * NO_CATEGORY bila sengaja tanpa kategori, atau "" bila belum dipilih (form tidak bisa disimpan).
 * Di ponsel selalu membuka halaman sendiri (`CategoryPage`); selain itu mengikuti `layout`.
 */
export function CategoryCombobox({ kind, value, items, history, savedName, needed = false, layout = "below", onChange, onCreated, onPickedByKeyboard }: {
  kind: "expense" | "income";
  value: string;
  items: CatalogRecord[];
  /** Pemakaian kategori pada riwayat yang sudah dimuat, dari yang terbaru. */
  history: readonly CategoryUse[];
  /** Nama kategori tersimpan yang tidak lagi ada di daftar. */
  savedName?: string | null;
  needed?: boolean;
  /** `below` di bawah barisnya, `over` menutupi form, `pane` selalu terbuka, `tiles` kotak pilihan cepat (ponsel). */
  layout?: "below" | "over" | "pane" | "tiles";
  onChange: (value: string) => void;
  onCreated: () => void;
  onPickedByKeyboard?: () => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const choices = useCategoryChoices({ kind, value, items, history, savedName });
  const { all, tree, homeOf, label, parentName } = choices;
  const paged = useFormMode() === "phone";
  const pane = layout === "pane";
  const [opened, setOpened] = useState(false);
  const open = pane || (opened && !paged);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(() => homeOf(value)?.item.id ?? "");
  const [at, setAt] = useState<{ zone: Zone; index: number }>({ zone: "main", index: 0 });
  const [draftName, setDraftName] = useState<string | null>(null);

  const typed = query.trim();
  const mainIndex = Math.max(0, tree.findIndex(({ item }) => item.id === group));
  const branch = tree[mainIndex];
  const none: Choice = { key: NO_CATEGORY, text: "Tanpa kategori" };
  const create: Choice = { key: CREATE, text: typed ? `+ Tambah “${typed}”…` : "+ Tambah kategori baru…" };
  const often = frequentCategories(all, history);
  const found = typed ? choices.search(typed) : [];
  const zones: Record<Zone, Choice[]> = {
    often: typed ? [] : often.map((item) => ({ key: item.id, text: item.displayName })),
    main: typed ? [] : tree.map(({ item, children }) => ({ key: item.id, text: item.displayName, count: children.length })),
    sub: typed || !branch ? [] : [branch.item, ...branch.children].map((item) => ({ key: item.id, text: item === branch.item ? choices.nameToPick(item) : item.displayName })),
    foot: typed ? [] : [none, create],
    found: typed ? [
      ...found.map(({ item, parentName: under, usedFor }) => ({ key: item.id, text: choices.nameToPick(item), hint: under ?? "Kategori utama", usedFor })),
      ...("tanpa kategori".includes(typed.toLowerCase()) ? [none] : []),
      create,
    ] : [],
  };
  const zone: Zone = typed ? "found" : at.zone === "found" || !zones[at.zone].length ? "main" : at.zone;
  const index = zone === "main" ? mainIndex : Math.max(0, Math.min(at.index, zones[zone].length - 1));
  const activeId = `${id}-${zone}-${index}`;
  const creating = draftName !== null;

  useEffect(() => {
    // Panel yang selalu terbuka tidak punya baris kategori, jadi kotak carinya yang menahan form.
    (pane ? search : trigger).current?.setCustomValidity(value ? "" : "Pilih kategori dulu.");
  }, [pane, value, creating]);
  useEffect(() => {
    if (!open || pane) return;
    // Di layar sentuh, keyboard baru mengecilkan form setelah daftar terbuka.
    const reveal = () => root.current?.scrollIntoView({ block: "nearest" });
    reveal();
    window.visualViewport?.addEventListener("resize", reveal);
    return () => window.visualViewport?.removeEventListener("resize", reveal);
  }, [open, pane]);
  useEffect(() => {
    const row = open ? document.getElementById(activeId) : null, list = row?.closest("ul");
    if (!row || !list) return;
    if (!pane) {
      // Tanpa `return`: di Chrome baru scrollIntoView mengembalikan Promise, dan React akan memanggilnya sebagai pembersih.
      row.scrollIntoView({ block: "nearest" });
      return;
    }
    // Hanya daftarnya yang digulir; form di sebelahnya diam.
    list.scrollTop = Math.min(row.offsetTop - list.offsetTop, Math.max(list.scrollTop, row.offsetTop - list.offsetTop + row.offsetHeight - list.clientHeight));
  }, [open, pane, activeId, group]);

  function settle(current: string) {
    const home = homeOf(current);
    setGroup(home?.item.id ?? "");
    setAt(home?.children.length ? { zone: "sub", index: 1 + home.children.findIndex((child) => child.id === current) } : { zone: "main", index: 0 });
  }
  function show(seed = "") {
    settle(value);
    setQuery(seed);
    setOpened(true);
    // Dengan sentuhan, fokus tetap di baris ini (tanpa keyboard) sampai kotak cari diketuk.
    if (!paged && (seed || !touched.current)) requestAnimationFrame(() => search.current?.focus());
  }
  function hide(refocus = true) {
    if (refocus) trigger.current?.focus();
    setOpened(false);
    setQuery("");
    setDraftName(null);
  }
  function pick(key: string, byKeyboard = false) {
    onChange(key);
    hide();
    if (!pane) return;
    settle(key);
    if (byKeyboard) onPickedByKeyboard?.();
  }
  function goTo(next: Zone, position: number) {
    setAt({ zone: next, index: position });
    if (next === "main") setGroup(zones.main[position]?.key ?? "");
  }
  function choose(from: Zone, choice: Choice, byKeyboard = false) {
    if (from === "main" && choice.count) {
      setGroup(choice.key);
      setAt({ zone: "sub", index: 0 });
    } else if (choice.key === CREATE) setDraftName(typed);
    else pick(choice.key, byKeyboard);
  }

  /** Atas/bawah di dalam satu bagian lalu ke bagian sebelahnya; kiri/kanan antar kolom, atau antar tombol. */
  function move(key: string): boolean {
    const step = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
    const count = zones[zone].length;
    const vertical = key === "ArrowDown" || key === "ArrowUp";
    if (zone === "found") {
      if (vertical) setAt({ zone, index: (index + step + count) % count });
      return vertical;
    }
    const top = () => (zones.often.length ? goTo("often", 0) : goTo("main", mainIndex));
    if (!vertical) {
      if (zone === "main") { if (step > 0) goTo("sub", 0); } else if (zone === "sub") { if (step < 0) goTo("main", mainIndex); } else if (index + step >= 0 && index + step < count) goTo(zone, index + step);
    } else if (zone === "often") {
      if (step > 0) goTo("main", mainIndex); else goTo("foot", zones.foot.length - 1);
    } else if (index + step >= 0 && index + step < count) goTo(zone, index + step);
    else if (zone === "foot") { if (step > 0) top(); else goTo("main", mainIndex); }
    else if (step > 0) goTo("foot", 0);
    else if (zones.often.length) goTo("often", 0);
    else goTo("foot", zones.foot.length - 1);
    return true;
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const letter = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!open) {
      if (!letter && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      touched.current = false;
      show(letter ? event.key.trim() : "");
    } else if (event.key.startsWith("Arrow")) {
      if (move(event.key)) event.preventDefault();
    } else if (event.key === "Enter") {
      // Enter memilih selama daftar terbuka; setelah tertutup, Enter menyimpan form.
      event.preventDefault();
      choose(zone, zones[zone][index], true);
    } else if (event.key === "Escape") {
      // Panel yang selalu terbuka hanya mengosongkan pencarian; Esc berikutnya milik form.
      if (pane && !query) return;
      event.preventDefault();
      event.stopPropagation();
      hide();
    } else if (event.currentTarget === trigger.current && letter && event.key.trim()) {
      event.preventDefault();
      setQuery(event.key);
      setAt({ zone: "found", index: 0 });
      search.current?.focus();
    }
  }

  const list = (name: Zone, title: string) => zones[name].length > 0 && (
    <ul className="category-list" data-zone={name} id={`${id}-${name}`} role="listbox" aria-label={title}>
      {zones[name].map((choice, position) => (
        <li key={choice.key} id={`${id}-${name}-${position}`} role="option" className="entry-option"
          aria-selected={choice.count ? choice.key === branch?.item.id : choice.key === value} aria-label={choice.count ? `${choice.text}, ${choice.count} subkategori` : undefined}
          data-active={(zone === name && index === position) || undefined} onClick={() => choose(name, choice)}>
          <span>{choice.text}{choice.usedFor && <small className="category-used">{`pernah dipakai untuk ${choice.usedFor}`}</small>}</span>
          {choice.count ? <small className="category-count">{choice.count}</small> : choice.hint && <small>{choice.hint}</small>}
        </li>
      ))}
    </ul>
  );

  const panel = open && (
    <div className="category-panel" data-layout={layout}
      // Mengetuk isi panel tidak memindahkan fokus dari kotak yang sedang dipakai.
      onMouseDown={(event) => { if (!(event.target as Element).closest("input, select, button")) event.preventDefault(); }}>
      {pane && <p className="category-chosen" data-needed={needed || undefined} role="status"><span>Kategori</span><strong>{label || "Belum dipilih"}</strong>{parentName && <small>{parentName}</small>}</p>}
      {layout === "over" && <div className="category-over-heading"><strong>Pilih kategori</strong><button type="button" className="finance-secondary" onClick={() => hide()}>Tutup</button></div>}
      {creating ? <CategoryCreate kind={kind} choices={choices} startName={draftName} onCancel={() => { setDraftName(null); requestAnimationFrame(() => search.current?.focus()); }} onPick={(key) => pick(key, true)} onCreated={onCreated} /> : <>
        <input ref={search} className="category-search" type="text" role="combobox" aria-label="Cari kategori" placeholder="Cari kategori" enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-expanded="true" aria-autocomplete="list" aria-controls={`${id}-${zone}`} aria-activedescendant={activeId} value={query}
          onChange={(event) => {
            // Kata pencarian bukan isian transaksi: menutup form tidak perlu menanyakannya.
            event.stopPropagation();
            setQuery(event.target.value);
            if (event.target.value.trim()) setAt({ zone: "found", index: 0 }); else settle(value);
          }}
          onKeyDown={onKeyDown} />
        <span className="sr-only" role="status">{typed ? (found.length ? `${found.length} kategori ditemukan` : "Tidak ada kategori yang cocok") : ""}</span>
        {typed ? <>
          {!found.length && <p className="category-empty">Tidak ada kategori yang cocok.</p>}
          {list("found", "Hasil pencarian")}
        </> : <>
          {zones.often.length > 0 && <div className="category-often"><span aria-hidden="true">Sering dipakai</span>{list("often", "Sering dipakai")}</div>}
          <div className="category-columns">{list("main", "Kategori utama")}{list("sub", `Isi ${branch?.item.displayName ?? ""}`)}</div>
          {list("foot", "Pilihan lain")}
        </>}
      </>}
    </div>
  );
  if (pane) return <div className="entry-side" data-needed={needed || undefined}>{panel}</div>;

  const quick = layout === "tiles" ? quickCategories(all, history) : [];
  return (
    <div className="entry-category" ref={root} data-open={open || undefined} data-layout={layout}
      onBlur={(event) => { if (open && !creating && !event.currentTarget.contains(event.relatedTarget)) hide(false); }}>
      <div className="entry-row" data-arrow={layout === "tiles" ? undefined : "true"} data-needed={needed || undefined}>
        <label className="entry-label" htmlFor={`${id}-input`}>Kategori</label>
        {/* Tetap <input> supaya "Pilih kategori dulu." ditahan form; inputMode none: mengetuknya tidak memunculkan keyboard ponsel. */}
        <input id={`${id}-input`} ref={trigger} className="entry-text entry-text--strong category-trigger" type="text" role="combobox" inputMode="none" required autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-haspopup={paged ? "dialog" : "listbox"} aria-expanded={open || opened} aria-controls={open ? `${id}-${zone}` : undefined} aria-activedescendant={open ? activeId : undefined} aria-describedby={parentName ? `${id}-parent` : undefined}
          placeholder="Pilih kategori" value={label}
          onPointerDown={(event) => { touched.current = event.pointerType === "touch"; }}
          onClick={() => (opened ? hide() : show())}
          onChange={() => undefined}
          onKeyDown={onKeyDown} />
        {parentName && <small className="entry-parent" id={`${id}-parent`}>{parentName}</small>}
      </div>
      {layout === "tiles" && <div className="category-tiles">
        {quick.map((item) => (
          // Fokus tetap di nominal, jadi keyboard angka tidak naik-turun saat memilih.
          <button type="button" key={item.id} className="category-tile" aria-pressed={item.id === value} onMouseDown={(event) => event.preventDefault()} onClick={() => onChange(item.id)}>
            <CategoryIcon item={homeOf(item.id)?.item ?? item} /><span>{item.displayName}</span>
          </button>
        ))}
        <button type="button" className="category-tile" data-selected={(value && !quick.some((item) => item.id === value)) || undefined} aria-haspopup="dialog" onClick={() => show()}>
          <SquaresFour size={ICON_MD} aria-hidden="true" /><span>Semua kategori</span>
        </button>
      </div>}
      {panel}
      {paged && opened && <CategoryPage kind={kind} value={value} choices={choices} often={layout === "tiles" ? [] : often} onPick={(key) => { onChange(key); setOpened(false); }} onCreated={onCreated} onClose={() => setOpened(false)} />}
    </div>
  );
}
