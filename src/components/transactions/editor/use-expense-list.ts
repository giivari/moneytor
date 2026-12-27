"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/lib/finance/client";
import type { FinanceActivity } from "@/lib/finance/types";

type Boundary = { at: string; id: string };
type Page = { items: FinanceActivity[]; next: Boundary | null };
type Loaded = Page & { query: string | null; settled: string; error: string };
type Ask = { query: string | null; after: Boundary | null; attempt: number };

const NOTHING: Loaded = { query: null, items: [], next: null, settled: "", error: "" };

function readPage(query: string, after: Boundary | null, signal: AbortSignal): Promise<Page> {
  // Kata pencarian dikirim di isi permintaan, bukan di alamat, supaya tidak masuk log server.
  if (query) return requestJson<Page>("/api/finance/search", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal,
    body: JSON.stringify({ query, kind: "expense", ...(after && { after }) }) });
  const params = new URLSearchParams({ kind: "expense", ...(after && { after: JSON.stringify(after) }) });
  return requestJson<Page>(`/api/finance/activities?${params}`, { cache: "no-store", signal });
}

/**
 * Pengeluaran dari yang terbaru; `more` menyambung halaman berikutnya sampai yang terlama. `query` kosong berarti semua,
 * null berarti belum perlu dimuat. Kata pencarian yang berganti memulai daftar dari awal.
 */
export function useExpenseList(query: string | null, delay = 0) {
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const [wanted, setWanted] = useState<Ask>({ query: null, after: null, attempt: 0 });
  const mine = loaded.query === query ? loaded : NOTHING;
  const { after, attempt } = wanted.query === query ? wanted : { after: null, attempt: 0 };
  const ask = `${after?.id ?? ""}:${attempt}`;
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      readPage(query, after, controller.signal).then(
        (page) => { if (!controller.signal.aborted) setLoaded((before) => ({ query, items: after && before.query === query ? [...before.items, ...page.items] : page.items, next: page.next, settled: ask, error: "" })); },
        (cause) => { if (!controller.signal.aborted) setLoaded((before) => ({ ...(before.query === query ? before : NOTHING), query, settled: ask, error: cause instanceof Error ? cause.message : "Coba lagi." })); });
    }, after ? 0 : delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, after, ask, delay]);
  const loading = query !== null && mine.settled !== ask;
  return {
    items: mine.items, loading, error: loading ? "" : mine.error, hasMore: mine.next !== null,
    more: () => { if (!loading && mine.next) setWanted({ query, after: mine.next, attempt: 0 }); },
    retry: () => setWanted({ query, after, attempt: attempt + 1 }),
  };
}
