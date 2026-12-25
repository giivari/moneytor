"use client";

import { useEffect, useState } from "react";
import { searchProblem } from "@/lib/finance/activity-search";
import { requestJson } from "@/lib/finance/client";
import type { FinanceActivity } from "@/lib/finance/types";

export const SEARCH_DELAY_MS = 300;
const PREVIEW_ROWS = 6;

type Result = { query: string; items: FinanceActivity[]; total: number; error: string };
export type ActivitySearchState = { status: "idle" | "short" | "loading" | "ready" | "error"; items: FinanceActivity[]; total: number; message: string };

/** Pencarian untuk kotak di bar atas: menunggu jeda ketik, membatalkan permintaan lama, dan tidak pernah menampilkan hasil kata sebelumnya. */
export function useActivitySearch(query: string, enabled: boolean) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const problem = query ? searchProblem(query) : null;
  const active = enabled && query !== "" && !problem;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const settle = (next: Omit<Result, "query">) => { if (!controller.signal.aborted) setResult({ query, ...next }); };
    const timer = setTimeout(() => {
      requestJson<{ items: FinanceActivity[]; total: number }>("/api/finance/search", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, limit: PREVIEW_ROWS }),
        cache: "no-store", signal: controller.signal,
      }).then(({ items, total }) => settle({ items, total, error: "" }),
        (cause) => settle({ items: [], total: 0, error: cause instanceof Error ? cause.message : "Coba lagi." }));
    }, SEARCH_DELAY_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [active, query, attempt]);
  const current = result?.query === query ? result : null;
  const state: ActivitySearchState = !query ? { status: "idle", items: [], total: 0, message: "" }
    : problem ? { status: "short", items: [], total: 0, message: problem }
      : !current ? { status: "loading", items: [], total: 0, message: "" }
        : { status: current.error ? "error" : "ready", items: current.items, total: current.total, message: current.error };
  return { ...state, retry: () => { setResult(null); setAttempt((value) => value + 1); } };
}
