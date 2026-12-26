"use client";

import { useEffect, useId, useRef, useState } from "react";
import { financeRequest } from "@/lib/finance/client";
import type { CatalogRecord } from "@/lib/finance/types";
import { useFinanceFeedback } from "../../shared/ui/finance-feedback";
import { BusyLabel } from "../../shared/ui/busy-label";
import { categoryOptions } from "./category-options";

export const NO_CATEGORY = "none";
const CREATE = "create";

/**
 * Pilihan kategori yang dicari dengan mengetik. `value` adalah id kategori, NO_CATEGORY bila sengaja tanpa kategori,
 * atau "" bila belum dipilih (form tidak bisa disimpan).
 */
export function CategoryCombobox({ kind, value, items, recentIds, savedName, needed = false, onChange, onCreated }: {
  kind: "expense" | "income";
  value: string;
  items: CatalogRecord[];
  recentIds: readonly string[];
  /** Nama kategori tersimpan yang tidak lagi ada di daftar. */
  savedName?: string | null;
  needed?: boolean;
  onChange: (value: string) => void;
  onCreated: () => void;
}) {
  const { notify, refresh } = useFinanceFeedback();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [created, setCreated] = useState<CatalogRecord[]>([]);
  const [draft, setDraft] = useState<{ name: string; parentId: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const all = [...items, ...created.filter((item) => item.appliesTo === kind && !items.some((known) => known.id === item.id))];
  const selected = all.find((item) => item.id === value);
  const parent = selected?.parentId ? all.find((item) => item.id === selected.parentId) : undefined;
  const label = value === NO_CATEGORY ? "Tanpa kategori" : selected?.displayName ?? (value ? savedName ?? "Kategori tersimpan" : "");
  const found = categoryOptions(all, recentIds, query ?? "");
  const hasRecent = !query && found.some((option) => option.recent);
  const choices = [
    ...found.map((option, index) => ({
      key: option.id, text: option.name, hint: option.parentName,
      heading: hasRecent && index === 0 ? "Terakhir dipakai" : hasRecent && !option.recent && found[index - 1]?.recent ? "Semua kategori" : null,
    })),
    ...(!query || "tanpa kategori".includes(query.trim().toLowerCase()) ? [{ key: NO_CATEGORY, text: "Tanpa kategori", hint: null, heading: null }] : []),
    { key: CREATE, text: query?.trim() ? `+ Tambah “${query.trim()}”…` : "+ Tambah kategori baru…", hint: null, heading: null },
  ];
  const activeIndex = Math.min(active, choices.length - 1);

  const creating = draft !== null;
  useEffect(() => {
    input.current?.setCustomValidity(creating ? "Selesaikan atau batalkan kategori baru dulu." : value ? "" : "Pilih kategori dulu.");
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
    if (open) document.getElementById(`${id}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, id]);

  function show() {
    if (open) return;
    setActive(Math.max(0, choices.findIndex((choice) => choice.key === value)));
    setOpen(true);
  }
  function hide() { setOpen(false); setQuery(null); }
  function choose(key: string) {
    if (key === CREATE) {
      setDraft({ name: query?.trim() ?? "", parentId: "" });
      setError("");
    } else {
      onChange(key);
    }
    hide();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + choices.length) % choices.length);
    } else if (open && event.key === "Enter") {
      // Enter memilih selama daftar terbuka; setelah tertutup, Enter menyimpan form.
      event.preventDefault();
      choose(choices[activeIndex].key);
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      hide();
    }
  }

  async function create() {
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
      input.current?.focus();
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
    if (event.key === "Enter") void create();
    else if (!saving) { setDraft(null); input.current?.focus(); }
  }

  return (
    <div className="entry-category" ref={root} data-open={open || undefined}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) hide(); }}>
      <div className="entry-row" data-arrow="true" data-needed={needed || undefined}>
        <label className="entry-label" htmlFor={`${id}-input`}>Kategori</label>
        <input id={`${id}-input`} ref={input} className="entry-text entry-text--strong" type="text" role="combobox" required autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open ? `${id}-${activeIndex}` : undefined}
          aria-describedby={parent ? `${id}-parent` : undefined}
          placeholder={open ? "Ketik untuk mencari" : "Pilih kategori"}
          value={query ?? label}
          onFocus={(event) => event.currentTarget.select()}
          onClick={show}
          onChange={(event) => { setQuery(event.target.value); setActive(0); setOpen(true); }}
          onKeyDown={onKeyDown} />
        {parent && !open && <small className="entry-parent" id={`${id}-parent`}>{parent.displayName}</small>}
      </div>
      {open && (
        <ul className="entry-options" id={`${id}-list`} role="listbox" aria-label="Kategori">
          {choices.map((choice, index) => (
            <li key={choice.key} role="presentation">
              {choice.heading && <span className="entry-options-heading" aria-hidden="true">{choice.heading}</span>}
              <div id={`${id}-${index}`} role="option" aria-selected={choice.key === value} className="entry-option" data-active={index === activeIndex || undefined}
                onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(choice.key)}>
                <span>{choice.text}</span>{choice.hint && <small>{choice.hint}</small>}
              </div>
            </li>
          ))}
        </ul>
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
          <div className="entry-create-actions">
            <button type="button" className="finance-secondary" disabled={saving} onClick={() => { setDraft(null); input.current?.focus(); }}>Batal</button>
            <button type="button" className="finance-secondary" disabled={saving || !draft.name.trim()} onClick={() => void create()}><BusyLabel busy={saving} busyText="Menambah…">Tambah</BusyLabel></button>
          </div>
          {error && <p className="finance-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
