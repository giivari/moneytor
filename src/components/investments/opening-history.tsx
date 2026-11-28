"use client";

import { useRef, useState } from "react";
import { sortTemporal } from "@/lib/list-order";
import { formatDateTimeWib } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { requestJson } from "@/lib/finance/client";
import { formatQuantity } from "@/lib/investments/display";
import type { OpeningCorrection, RecordedOpening } from "@/lib/investments/types";
import { useListSort } from "../shared/list/use-list-sort";
import { ListSortControl } from "../shared/list/list-sort-control";
import type { OpeningHistoryState } from "./investment-shared";

export function OpeningHistory({ opening, currency, exponent }: { opening: RecordedOpening; currency: string; exponent: number }) {
  const [history, setHistory] = useState<OpeningHistoryState>({ status: "idle" });
  const disclosure = useRef<HTMLDetailsElement>(null);
  const requestGeneration = useRef(0);
  const activeRequest = useRef<number | null>(null);
  const loadingTimer = useRef<{ generation: number; handle: ReturnType<typeof setTimeout> } | null>(null);
  function clearLoadingTimer(generation?: number) {
    const timer = loadingTimer.current;
    if (!timer || (generation !== undefined && timer.generation !== generation)) return;
    clearTimeout(timer.handle);
    loadingTimer.current = null;
  }
  function cancelPending() {
    requestGeneration.current += 1;
    activeRequest.current = null;
    clearLoadingTimer();
    setHistory((current) => current.status === "pending" ? { status: "idle" } : current);
  }
  async function load() {
    if (activeRequest.current !== null || history.status === "loaded") return;
    const generation = ++requestGeneration.current;
    activeRequest.current = generation;
    setHistory({ status: "pending", showLoader: false });
    const handle = setTimeout(() => {
      if (activeRequest.current === generation && disclosure.current?.open) {
        setHistory((current) => current.status === "pending" ? { ...current, showLoader: true } : current);
      }
    }, 120);
    loadingTimer.current = { generation, handle };
    try {
      const rows = (await requestJson<{ corrections: OpeningCorrection[] }>(`/api/investments/opening-history?id=${encodeURIComponent(opening.id)}`, { cache: "no-store" })).corrections;
      if (activeRequest.current === generation) {
        clearLoadingTimer(generation);
        setHistory({ status: "loaded", rows });
      }
    } catch {
      if (activeRequest.current === generation) {
        clearLoadingTimer(generation);
        setHistory({ status: "error", message: "Riwayat belum dapat dimuat." });
      }
    } finally {
      clearLoadingTimer(generation);
      if (activeRequest.current === generation) activeRequest.current = null;
    }
  }
  const correctionSort = useListSort(`investments.${opening.id}.opening-corrections`);
  const loadedRows = history.status === "loaded" ? history.rows : null;
  const showHistoryLoader = history.status === "pending" && history.showLoader && loadedRows === null;
  return <details ref={disclosure} className="investment-price-history" onToggle={(event) => {
    if (event.currentTarget.open) {
      if (history.status === "idle") void load();
    } else if (activeRequest.current !== null) cancelPending();
  }}>
    <summary>Posisi asli & riwayat koreksi</summary>
    {showHistoryLoader && <p className="inline-disclosure-loading" role="status" aria-live="polite">Memuat riwayat...</p>}
    {history.status === "error" && <p className="inline-disclosure-error" role="alert">{history.message} <button type="button" className="inline-disclosure-retry" onClick={() => void load()}>Coba lagi</button></p>}
    {history.status !== "pending" && <>
    <dl className="investment-opening-state">
      <div><dt>Posisi asli</dt><dd>{formatQuantity(opening.originalQuantity)} unit · {formatMinor(opening.originalCostBasisMinor, currency, exponent)}</dd></div>
      <div><dt>Posisi efektif saat ini</dt><dd>{formatQuantity(opening.quantity)} unit · {formatMinor(opening.costBasisMinor, currency, exponent)}</dd></div>
    </dl>
    {history.status === "loaded" && history.rows.length === 0 && <p>Belum ada koreksi.</p>}
    {history.status === "loaded" && history.rows.length > 0 ? <div className="investment-opening-history"><ListSortControl {...correctionSort} />{sortTemporal(history.rows, correctionSort.direction, item => item.createdAt, item => item.id).map((item) => <article className="investment-correction-entry" key={item.id}>
      <small>{formatDateTimeWib(item.createdAt)}</small>
      <p><strong>Kuantitas:</strong> {formatQuantity(item.previousQuantity)} → {formatQuantity(item.correctedQuantity)} unit</p>
      <p><strong>Nilai perolehan:</strong> {formatMinor(item.previousCostBasisMinor, currency, exponent)} → {formatMinor(item.correctedCostBasisMinor, currency, exponent)}</p>
      {item.note && <p className="investment-correction-note">Alasan: {item.note}</p>}
    </article>)}</div> : null}
    </>}
  </details>;
}
