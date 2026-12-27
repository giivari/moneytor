"use client";

import { useId, useState } from "react";
import type { CatalogRecord } from "@/lib/finance/types";
import { CategoryCreate } from "./category-create";
import { FormSheet } from "../../shared/ui/form-sheet";
import { NO_CATEGORY, type CategoryChoices } from "./use-category-choices";

const OFTEN = 5;

/** Halaman kategori di ponsel: satu daftar. Kategori utama diketuk untuk melihat isinya; kotak cari di dekat jempol. */
export function CategoryPage({ kind, value, choices, often, onPick, onCreated, onClose }: {
  kind: "expense" | "income"; value: string; choices: CategoryChoices; often: readonly CatalogRecord[];
  onPick: (id: string) => void; onCreated: () => void; onClose: () => void;
}) {
  const id = useId();
  const home = choices.homeOf(value)?.item.id;
  const [inside, setInside] = useState("");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const typed = query.trim();
  const branch = choices.tree.find(({ item }) => item.id === inside);
  const found = typed ? choices.search(typed) : [];
  const count = found.length + 1;
  const current = Math.min(active, count - 1);
  const pressFound = (index: number) => (index < found.length ? onPick(found[index].item.id) : setCreating(true));
  const pickRow = (key: string, text: string) => <button type="button" key={key} className="category-page-row" aria-pressed={key === value} onClick={() => onPick(key)}>{text}</button>;

  return (
    <FormSheet full title={creating ? "Kategori baru" : typed ? "Cari kategori" : branch?.item.displayName ?? "Semua kategori"}
      onUp={!creating && !typed && branch ? () => setInside("") : undefined} onClose={onClose}>
      <div className="category-page-body">
        {creating ? <CategoryCreate kind={kind} choices={choices} startName={typed} onCancel={() => setCreating(false)} onPick={onPick} onCreated={onCreated} />
          : typed ? <>
            {!found.length && <p className="category-empty">Tidak ada kategori yang cocok.</p>}
            <ul className="category-page-list" id={`${id}-list`} role="listbox" aria-label="Hasil pencarian">
              {[...found, null].map((entry, index) => (
                <li key={entry?.item.id ?? "create"} id={`${id}-${index}`} role="option" className="entry-option" aria-selected={entry?.item.id === value} data-active={index === current || undefined}
                  onClick={() => pressFound(index)}>
                  {entry ? <><span>{choices.nameToPick(entry.item)}{entry.usedFor && <small className="category-used">{`pernah dipakai untuk ${entry.usedFor}`}</small>}</span>
                    <small>{entry.parentName ?? "Kategori utama"}</small></> : <span>{`+ Tambah “${typed}”…`}</span>}
                </li>
              ))}
            </ul>
          </> : branch ? <div className="category-page-list">
            {[branch.item, ...branch.children].map((item) => pickRow(item.id, item === branch.item ? choices.nameToPick(item) : item.displayName))}
          </div> : <>
            {often.length > 0 && <section aria-labelledby={`${id}-often`}>
              <h3 className="category-page-title" id={`${id}-often`}>Sering dipakai</h3>
              {often.slice(0, OFTEN).map((item) => pickRow(item.id, item.displayName))}
            </section>}
            <section aria-labelledby={`${id}-all`}>
              <h3 className="category-page-title" id={`${id}-all`}>Semua</h3>
              {choices.tree.map(({ item, children }) => (children.length
                ? <button type="button" key={item.id} className="category-page-row" data-more="true" data-selected={home === item.id || undefined} onClick={() => setInside(item.id)}>{item.displayName}</button>
                : pickRow(item.id, item.displayName)))}
              {pickRow(NO_CATEGORY, "Tanpa kategori")}
              <button type="button" className="category-page-row" onClick={() => setCreating(true)}>+ Tambah kategori baru…</button>
            </section>
          </>}
      </div>
      {!creating && <div className="category-page-foot">
        <input className="category-search" type="text" role="combobox" aria-label="Cari kategori" placeholder="Cari kategori" enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-expanded={Boolean(typed)} aria-autocomplete="list" aria-controls={typed ? `${id}-list` : undefined} aria-activedescendant={typed ? `${id}-${current}` : undefined} value={query}
          onChange={(event) => { event.stopPropagation(); setQuery(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); if (typed) pressFound(current); }
            else if (typed && (event.key === "ArrowDown" || event.key === "ArrowUp")) { event.preventDefault(); setActive((current + (event.key === "ArrowDown" ? 1 : -1) + count) % count); }
          }} />
      </div>}
    </FormSheet>
  );
}
