"use client";

import { useEffect, useId, useRef, useState } from "react";
import { financeRequest } from "@/lib/finance/client";
import type { CatalogRecord } from "@/lib/finance/types";
import { useFinanceFeedback } from "../../shared/ui/finance-feedback";
import { BusyLabel } from "../../shared/ui/busy-label";
import { categoryTree, frequentCategories, searchCategories, similarCategory } from "./category-search";
import type { CategoryUse } from "./last-used";

export const NO_CATEGORY = "none";
const CREATE = "create";

/** Bagian daftar. Kolom `main` dan `sub` berdampingan bila panelnya lebar; bila sempit hanya satu yang terlihat (CSS). */
type Zone = "often" | "main" | "sub" | "foot" | "found";
type Choice = { key: string; text: string; count?: number; hint?: string | null; usedFor?: string | null };

/**
 * Pemilih kategori: jelajahi kategori utama lalu isinya, atau ketik untuk mencari. `value` adalah id kategori,
 * NO_CATEGORY bila sengaja tanpa kategori, atau "" bila belum dipilih (form tidak bisa disimpan).
 */
export function CategoryCombobox({ kind, value, items, history, savedName, needed = false, onChange, onCreated }: {
  kind: "expense" | "income";
  value: string;
  items: CatalogRecord[];
  /** Pemakaian kategori pada riwayat yang sudah dimuat, dari yang terbaru. */
  history: readonly CategoryUse[];
  /** Nama kategori tersimpan yang tidak lagi ada di daftar. */
  savedName?: string | null;
  needed?: boolean;
  onChange: (value: string) => void;
  onCreated: () => void;
}) {
  const { notify, refresh } = useFinanceFeedback();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [at, setAt] = useState<{ zone: Zone; index: number }>({ zone: "main", index: 0 });
  const [created, setCreated] = useState<CatalogRecord[]>([]);
  const [draft, setDraft] = useState<{ name: string; parentId: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const all = [...items, ...created.filter((item) => item.appliesTo === kind && !items.some((known) => known.id === item.id))];
  const selected = all.find((item) => item.id === value);
  const parent = selected?.parentId ? all.find((item) => item.id === selected.parentId) : undefined;
  const label = value === NO_CATEGORY ? "Tanpa kategori" : selected?.displayName ?? (value ? savedName ?? "Kategori tersimpan" : "");

  const typed = query.trim();
  const tree = categoryTree(all);
  const branch = tree.find(({ item }) => item.id === group) ?? tree[0];
  const none: Choice = { key: NO_CATEGORY, text: "Tanpa kategori" };
  const create: Choice = { key: CREATE, text: typed ? `+ Tambah “${typed}”…` : "+ Tambah kategori baru…" };
  const general = (item: CatalogRecord) => (tree.some((entry) => entry.item.id === item.id && entry.children.length) ? `${item.displayName} (umum)` : item.displayName);
  const found = typed ? searchCategories(all, history, typed) : [];
  const zones: Record<Zone, Choice[]> = {
    often: typed ? [] : frequentCategories(all, history).map((item) => ({ key: item.id, text: item.displayName })),
    main: typed ? [] : tree.map(({ item, children }) => ({ key: item.id, text: item.displayName, count: children.length })),
    sub: typed || !branch ? [] : [branch.item, ...branch.children].map((item) => ({ key: item.id, text: item === branch.item ? general(item) : item.displayName })),
    foot: typed ? [] : [none, create],
    found: typed ? [
      ...found.map(({ item, parentName, usedFor }) => ({ key: item.id, text: general(item), hint: parentName ?? "Kategori utama", usedFor })),
      ...("tanpa kategori".includes(typed.toLowerCase()) ? [none] : []),
      create,
    ] : [],
  };
  const zone: Zone = typed ? "found" : at.zone === "found" || !zones[at.zone].length ? "main" : at.zone;
  const index = Math.max(0, Math.min(at.index, zones[zone].length - 1));
  const activeId = `${id}-${zone}-${index}`;

  const creating = draft !== null;
  const similar = draft ? similarCategory(all, draft.name) : null;
  useEffect(() => {
    trigger.current?.setCustomValidity(creating ? "Selesaikan atau batalkan kategori baru dulu." : value ? "" : "Pilih kategori dulu.");
  }, [creating, value]);
  useEffect(() => {
    if (!open) return;
    // Di ponsel, keyboard baru mengecilkan form setelah daftar terbuka.
    const reveal = () => root.current?.scrollIntoView({ block: "nearest" });
    reveal();
    window.visualViewport?.addEventListener("resize", reveal);
    return () => window.visualViewport?.removeEventListener("resize", reveal);
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [open, activeId, group]);

  function show(seed = "") {
    const home = tree.find(({ item, children }) => item.id === value || children.some((child) => child.id === value));
    setGroup(home?.item.id ?? "");
    setAt(home?.children.length ? { zone: "sub", index: 1 + home.children.findIndex((child) => child.id === value) } : { zone: "main", index: home ? tree.indexOf(home) : 0 });
    setQuery(seed);
    setOpen(true);
    // Di ponsel fokus tetap di baris ini (tanpa keyboard) sampai kotak cari diketuk.
    if (seed || !(touched.current || window.matchMedia("(max-width: 767px)").matches)) requestAnimationFrame(() => search.current?.focus());
  }
  function hide(refocus = true) {
    if (refocus) trigger.current?.focus();
    setOpen(false);
    setQuery("");
  }
  function goTo(next: Zone, position: number) {
    setAt({ zone: next, index: position });
    if (next === "main") setGroup(zones.main[position]?.key ?? "");
  }
  function choose(from: Zone, choice: Choice) {
    if (from === "main" && choice.count) {
      setGroup(choice.key);
      setAt({ zone: "sub", index: 0 });
    } else if (choice.key === CREATE) {
      setDraft({ name: typed, parentId: "" });
      setError("");
      hide(false);
    } else {
      onChange(choice.key);
      hide();
    }
  }
  function takeSimilar(item: CatalogRecord) {
    onChange(item.id);
    setDraft(null);
    trigger.current?.focus();
  }

  /** Atas/bawah di dalam satu bagian lalu ke bagian sebelahnya; kiri/kanan antar kolom, atau antar tombol. */
  function move(key: string): boolean {
    const step = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
    const count = zones[zone].length, home = Math.max(0, tree.findIndex(({ item }) => item === branch?.item));
    const vertical = key === "ArrowDown" || key === "ArrowUp";
    if (zone === "found") {
      if (vertical) setAt({ zone, index: (index + step + count) % count });
      return vertical;
    }
    const top = () => (zones.often.length ? goTo("often", 0) : goTo("main", home));
    if (!vertical) {
      if (zone === "main") { if (step > 0) goTo("sub", 0); } else if (zone === "sub") { if (step < 0) goTo("main", home); } else if (index + step >= 0 && index + step < count) goTo(zone, index + step);
    } else if (zone === "often") {
      if (step > 0) goTo("main", home); else goTo("foot", zones.foot.length - 1);
    } else if (index + step >= 0 && index + step < count) goTo(zone, index + step);
    else if (zone === "foot") { if (step > 0) top(); else goTo("main", home); }
    else if (step > 0) goTo("foot", 0);
    else if (zones.often.length) goTo("often", 0);
    else goTo("foot", zones.foot.length - 1);
    return true;
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (!open) {
      const letter = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (!letter && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      touched.current = false;
      show(event.key.trim() && letter ? event.key : "");
    } else if (event.key.startsWith("Arrow")) {
      if (move(event.key)) event.preventDefault();
    } else if (event.key === "Enter") {
      // Enter memilih selama daftar terbuka; setelah tertutup, Enter menyimpan form.
      event.preventDefault();
      choose(zone, zones[zone][index]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      hide();
    } else if (event.currentTarget === trigger.current && event.key.length === 1 && event.key.trim() && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setQuery(event.key);
      setAt({ zone: "found", index: 0 });
      search.current?.focus();
    }
  }

  async function save() {
    const name = draft?.name.trim();
    if (!draft || !name || saving) return;
    setSaving(true);
    setError("");
    try {
      const { item } = await financeRequest<{ item: CatalogRecord }>("catalog-create", {
        catalog: "transactionCategories", displayName: name, appliesTo: kind, ...(draft.parentId ? { parentId: draft.parentId } : {}),
      });
      setCreated((previous) => [...previous, { ...item, appliesTo: kind, parentId: item.parentId ?? (draft.parentId || null) }]);
      onChange(item.id);
      onCreated();
      setDraft(null);
      notify(`${item.displayName} berhasil ditambahkan.`);
      refresh();
      trigger.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kategori gagal ditambahkan.");
    } finally {
      setSaving(false);
    }
  }

  function onDraftKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    if (event.key === "Enter" && !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Enter") void save();
    else if (!saving) { setDraft(null); trigger.current?.focus(); }
  }

  const list = (name: Zone, title: string) => zones[name].length > 0 && (
    <ul className="category-list" data-zone={name} id={`${id}-${name}`} role="listbox" aria-label={title}>
      {zones[name].map((choice, position) => (
        <li key={choice.key} id={`${id}-${name}-${position}`} role="option" className="entry-option"
          aria-selected={choice.count ? choice.key === branch?.item.id : choice.key === value} aria-label={choice.count ? `${choice.text}, ${choice.count} subkategori` : undefined}
          data-active={(zone === name && index === position) || undefined}
          onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(name, choice)}>
          <span>{choice.text}{choice.usedFor && <small className="category-used">{`pernah dipakai untuk ${choice.usedFor}`}</small>}</span>
          {choice.count ? <small className="category-count">{choice.count}</small> : choice.hint && <small>{choice.hint}</small>}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="entry-category" ref={root} data-open={open || undefined}
      onBlur={(event) => { if (open && !event.currentTarget.contains(event.relatedTarget)) hide(false); }}>
      <div className="entry-row" data-arrow="true" data-needed={needed || undefined}>
        <label className="entry-label" htmlFor={`${id}-input`}>Kategori</label>
        {/* Tetap <input> supaya "Pilih kategori dulu." ditahan form; inputMode none: mengetuknya tidak memunculkan keyboard ponsel. */}
        <input id={`${id}-input`} ref={trigger} className="entry-text entry-text--strong category-trigger" type="text" role="combobox" inputMode="none" required autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${id}-${zone}` : undefined} aria-activedescendant={open ? activeId : undefined} aria-describedby={parent ? `${id}-parent` : undefined}
          placeholder="Pilih kategori" value={label}
          onPointerDown={(event) => { touched.current = event.pointerType === "touch"; }}
          onClick={() => (open ? hide() : show())}
          onChange={() => undefined}
          onKeyDown={onKeyDown} />
        {parent && <small className="entry-parent" id={`${id}-parent`}>{parent.displayName}</small>}
      </div>
      {open && (
        <div className="category-panel" data-level={zone === "sub" ? "sub" : "main"}>
          <input ref={search} className="category-search" type="text" role="combobox" aria-label="Cari kategori" placeholder="Cari kategori" enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false}
            aria-expanded="true" aria-autocomplete="list" aria-controls={`${id}-${zone}`} aria-activedescendant={activeId} value={query}
            onChange={(event) => { setQuery(event.target.value); setAt(event.target.value.trim() ? { zone: "found", index: 0 } : { zone: "main", index: 0 }); if (!event.target.value.trim()) setGroup(""); }}
            onKeyDown={onKeyDown} />
          <span className="sr-only" role="status">{typed ? (found.length ? `${found.length} kategori ditemukan` : "Tidak ada kategori yang cocok") : ""}</span>
          {typed ? <>
            {!found.length && <p className="category-empty">Tidak ada kategori yang cocok.</p>}
            {list("found", "Hasil pencarian")}
          </> : <>
            {zones.often.length > 0 && <div className="category-often"><span aria-hidden="true">Sering dipakai</span>{list("often", "Sering dipakai")}</div>}
            <div className="category-columns">
              {list("main", "Kategori utama")}
              <div className="category-inside">
                <button type="button" className="category-back" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => goTo("main", Math.max(0, tree.findIndex(({ item }) => item === branch?.item)))}>
                  <span aria-hidden="true">‹</span> Semua kategori
                </button>
                {list("sub", `Isi ${branch?.item.displayName ?? ""}`)}
              </div>
            </div>
            {list("foot", "Pilihan lain")}
          </>}
        </div>
      )}
      {draft && (
        <div className="entry-create" role="group" aria-label="Tambah kategori baru" onKeyDown={onDraftKeyDown}>
          <label className="field"><span>Nama kategori baru</span>
            <input autoFocus maxLength={120} disabled={saving} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label className="field"><span>Letakkan di bawah</span>
            <select disabled={saving} value={draft.parentId} onChange={(event) => setDraft({ ...draft, parentId: event.target.value })}>
              <option value="">Tidak ada (kategori utama)</option>
              {all.filter((item) => !item.parentId).map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}
            </select>
          </label>
          <div className="category-similar" role="status">
            {similar && <><span>Mungkin maksud Anda: <strong>{similar.displayName}</strong></span>
              <button type="button" className="finance-secondary" disabled={saving} aria-label={`Pakai ${similar.displayName}`} onClick={() => takeSimilar(similar)}>Pakai</button></>}
          </div>
          <div className="entry-create-actions">
            <button type="button" className="finance-secondary" disabled={saving} onClick={() => { setDraft(null); trigger.current?.focus(); }}>Batal</button>
            <button type="button" className="finance-secondary" disabled={saving || !draft.name.trim()} onClick={() => void save()}><BusyLabel busy={saving} busyText="Menambah…">Tambah</BusyLabel></button>
          </div>
          {error && <p className="finance-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
