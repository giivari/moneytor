"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowsDownUp,
  ClockCounterClockwise,
  DownloadSimple,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { buildAuditLogsCsv } from "@/lib/audit/sanitizer";
import {
  AUDIT_ACTORS,
  AUDIT_ACTOR_LABELS,
  AUDIT_DOMAINS,
  AUDIT_DOMAIN_LABELS,
  AUDIT_DOMAIN_TONES,
  type AuditActor,
  type AuditDomain,
  type AuditLogCursor,
  type AuditLogEntry,
  type AuditLogPage,
} from "@/lib/audit/types";
import { requestJson } from "@/lib/finance/client";

function formatAuditTimeParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }),
    time: `${d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "Asia/Jakarta",
    })} WIB`,
  };
}

function formatMetaValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function ActivityLogWorkspace({ initial }: { initial: AuditLogPage }) {
  const [domain, setDomain] = useState<"all" | AuditDomain>("all");
  const [actor, setActor] = useState<"all" | AuditActor>("all");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [direction, setDirection] = useState<"desc" | "asc">("desc");
  const [trail, setTrail] = useState<(AuditLogCursor | null)[]>([null]);
  const [refreshTick, setRefreshTick] = useState(0);

  const [page, setPage] = useState<AuditLogPage>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");

  const isDefaultFirstPage =
    domain === "all" &&
    actor === "all" &&
    appliedSearch === "" &&
    direction === "desc" &&
    trail.length === 1 &&
    trail[0] === null &&
    refreshTick === 0;

  const isMountedRef = useRef(false);

  const loadPage = useCallback(
    async (signal: AbortSignal) => {
      const params = new URLSearchParams({
        direction,
        limit: "50",
        stats: trail.length === 1 ? "true" : "false",
      });
      if (domain !== "all") params.set("domain", domain);
      if (actor !== "all") params.set("actor", actor);
      if (appliedSearch) params.set("q", appliedSearch);
      const after = trail.at(-1);
      if (after) params.set("after", JSON.stringify(after));

      setLoading(true);
      setError("");
      try {
        const result = await requestJson<AuditLogPage>(`/api/audit/logs?${params.toString()}`, {
          cache: "no-store",
          signal,
        });
        if (!signal.aborted) {
          setPage((prev) => ({
            ready: result.ready,
            items: result.items,
            next: result.next,
            stats: result.stats ?? prev.stats,
          }));
          setLoading(false);
        }
      } catch (cause) {
        if (signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Gagal memuat log aktivitas.");
        setLoading(false);
      }
    },
    [domain, actor, appliedSearch, direction, trail],
  );

  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      if (isDefaultFirstPage) return;
    }
    if (isDefaultFirstPage) {
      setPage(initial);
      setError("");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadPage(controller.signal);
    return () => controller.abort();
  }, [isDefaultFirstPage, initial, loadPage, refreshTick]);

  const activeModuleCount = useMemo(() => {
    const byDomain = page.stats?.byDomain ?? {};
    return Object.values(byDomain).filter((count) => typeof count === "number" && count > 0).length;
  }, [page.stats]);

  function resetToFirstPage(updater: () => void) {
    updater();
    setTrail([null]);
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) {
      setRefreshTick((v) => v + 1);
      return;
    }
    resetToFirstPage(() => setAppliedSearch(trimmed));
  }

  function handleDownloadCsv() {
    const csv = buildAuditLogsCsv(page.items);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `moneytor_log_aktivitas_${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="audit-workspace">
      {!page.ready && (
        <section className="settings-catalog-banner" role="status">
          <strong>Skema log aktivitas belum terpasang di database.</strong> Jalankan migrasi{" "}
          <code>028_activity_audit_log.sql</code> &amp; <code>029_backfill_activity_audit_log.sql</code> melalui{" "}
          <code>npm run db:migrate</code> atau deploy ulang agar seluruh jejak aktivitas terekam.
        </section>
      )}

      {page.stats && (
        <section className="surface audit-summary-card" data-tour="audit-summary" aria-label="Ringkasan log aktivitas">
          <div className="summary-strip audit-summary-strip">
            <div>
              <span>Total tercatat</span>
              <strong>{page.stats.total}</strong>
            </div>
            <div>
              <span>24 jam terakhir</span>
              <strong>{page.stats.last24Hours}</strong>
            </div>
            <div>
              <span>Modul aktif</span>
              <strong>{activeModuleCount}</strong>
            </div>
          </div>
        </section>
      )}

      <section className="surface audit-panel" data-tour="audit-timeline">
        <div className="audit-toolbar" data-tour="audit-toolbar">
          <form className="audit-search-form" onSubmit={handleSearchSubmit}>
            <div className="audit-search-input-wrap">
              <MagnifyingGlass size={16} aria-hidden="true" className="audit-search-icon" />
              <input
                type="search"
                className="audit-input"
                aria-label="Cari aktivitas"
                placeholder="Cari ringkasan, aksi, atau ID entitas…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                maxLength={120}
              />
            </div>
            <button type="submit" className="audit-btn audit-btn--primary">
              Cari
            </button>
          </form>

          <div className="audit-filter-controls">
            <select
              className="audit-select"
              aria-label="Filter modul"
              value={domain}
              onChange={(e) => resetToFirstPage(() => setDomain(e.target.value as "all" | AuditDomain))}
            >
              <option value="all">Semua modul</option>
              {AUDIT_DOMAINS.map((item) => (
                <option key={item} value={item}>
                  {AUDIT_DOMAIN_LABELS[item]}
                </option>
              ))}
            </select>

            <select
              className="audit-select"
              aria-label="Filter aktor"
              value={actor}
              onChange={(e) => resetToFirstPage(() => setActor(e.target.value as "all" | AuditActor))}
            >
              <option value="all">Semua aktor</option>
              {AUDIT_ACTORS.map((item) => (
                <option key={item} value={item}>
                  {AUDIT_ACTOR_LABELS[item]}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="audit-btn"
              onClick={() => resetToFirstPage(() => setDirection((prev) => (prev === "desc" ? "asc" : "desc")))}
              title="Ubah urutan kronologis log"
            >
              <ArrowsDownUp size={14} aria-hidden="true" />
              <span>{direction === "desc" ? "Terbaru" : "Terlama"}</span>
            </button>

            <button
              type="button"
              className="audit-btn"
              onClick={() => setRefreshTick((v) => v + 1)}
              disabled={loading}
              title="Muat ulang log"
            >
              <ArrowClockwise size={14} aria-hidden="true" />
              <span>Segarkan</span>
            </button>

            <button
              type="button"
              className="audit-btn"
              onClick={handleDownloadCsv}
              disabled={page.items.length === 0}
              title="Unduh halaman log saat ini ke CSV"
            >
              <DownloadSimple size={14} aria-hidden="true" />
              <span>Ekspor .CSV</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="audit-error" role="alert">
            <span>{error}</span>
            <button type="button" className="audit-btn" onClick={() => setRefreshTick((v) => v + 1)}>
              Coba lagi
            </button>
          </div>
        )}

        {loading && page.items.length === 0 ? (
          <div className="audit-empty">Memuat jejak aktivitas…</div>
        ) : page.items.length === 0 ? (
          <div className="audit-empty">
            <ClockCounterClockwise size={24} aria-hidden="true" />
            <p>Belum ada catatan aktivitas yang cocok dengan filter ini.</p>
          </div>
        ) : (
          <>
            <div className="audit-table-wrapper" aria-busy={loading}>
              <table className="audit-table">
                <thead>
                  <tr>
                    <th className="audit-col-time">Waktu (WIB)</th>
                    <th className="audit-col-domain">Modul</th>
                    <th className="audit-col-actor">Aktor</th>
                    <th className="audit-col-action">Aksi</th>
                    <th className="audit-col-summary">Ringkasan</th>
                    <th className="audit-col-meta">Metadata</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((entry: AuditLogEntry) => {
                    const metaEntries = Object.entries(entry.metadata ?? {});
                    const tone = AUDIT_DOMAIN_TONES[entry.domain] ?? "blue";
                    const parts = formatAuditTimeParts(entry.createdAt);
                    return (
                      <tr key={entry.id}>
                        <td className="audit-col-time">
                          <time className="audit-time-cell" dateTime={entry.createdAt}>
                            <strong>{parts.date}</strong>
                            <span>{parts.time}</span>
                          </time>
                        </td>
                        <td className="audit-col-domain">
                          <span className="audit-domain-badge" data-tone={tone}>
                            {AUDIT_DOMAIN_LABELS[entry.domain] ?? entry.domain}
                          </span>
                        </td>
                        <td className="audit-col-actor">
                          <span className="audit-actor-pill">
                            {AUDIT_ACTOR_LABELS[entry.actor] ?? entry.actor}
                          </span>
                        </td>
                        <td className="audit-col-action">
                          <code className="audit-action-code">{entry.action}</code>
                        </td>
                        <td className="audit-col-summary">
                          <div className="audit-summary-cell">
                            <p className="audit-summary-text">{entry.summary}</p>
                            {entry.entityId && (
                              <span className="audit-entity-ref">
                                {entry.entityType ? `${entry.entityType}: ` : "Ref: "}
                                <code>{entry.entityId}</code>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="audit-col-meta">
                          {metaEntries.length > 0 ? (
                            <details className="audit-meta-details">
                              <summary>Rincian ({metaEntries.length})</summary>
                              <dl className="audit-meta-list">
                                {metaEntries.map(([key, value]) => (
                                  <div key={key} className="audit-meta-pair">
                                    <dt>{key}</dt>
                                    <dd>{formatMetaValue(value)}</dd>
                                  </div>
                                ))}
                              </dl>
                            </details>
                          ) : (
                            <span className="audit-dash">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ol className="audit-mobile-list" aria-busy={loading} aria-label="Daftar log aktivitas">
              {page.items.map((entry: AuditLogEntry) => {
                const metaEntries = Object.entries(entry.metadata ?? {});
                const tone = AUDIT_DOMAIN_TONES[entry.domain] ?? "blue";
                const parts = formatAuditTimeParts(entry.createdAt);
                return (
                  <li key={entry.id} className="audit-entry">
                    <div className="audit-entry-head">
                      <div className="audit-entry-badges">
                        <span className="audit-domain-badge" data-tone={tone}>
                          {AUDIT_DOMAIN_LABELS[entry.domain] ?? entry.domain}
                        </span>
                        <span className="audit-actor-pill">
                          {AUDIT_ACTOR_LABELS[entry.actor] ?? entry.actor}
                        </span>
                        <code className="audit-action-code">{entry.action}</code>
                      </div>
                      <time className="audit-time" dateTime={entry.createdAt}>
                        {parts.date} · {parts.time}
                      </time>
                    </div>
                    <p className="audit-summary-text">{entry.summary}</p>
                    {(entry.entityId || metaEntries.length > 0) && (
                      <div className="audit-entry-foot">
                        {entry.entityId && (
                          <span className="audit-entity-ref">
                            {entry.entityType ? `${entry.entityType}: ` : "Ref: "}
                            <code>{entry.entityId}</code>
                          </span>
                        )}
                        {metaEntries.length > 0 && (
                          <details className="audit-meta-details">
                            <summary>Rincian metadata ({metaEntries.length})</summary>
                            <dl className="audit-meta-list">
                              {metaEntries.map(([key, value]) => (
                                <div key={key} className="audit-meta-pair">
                                  <dt>{key}</dt>
                                  <dd>{formatMetaValue(value)}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}

        {(trail.length > 1 || page.next) && (
          <div className="audit-pager">
            <button
              type="button"
              className="audit-btn"
              disabled={loading || trail.length <= 1}
              onClick={() => setTrail((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
            >
              Sebelumnya
            </button>
            <span className="audit-pager-label">Halaman {trail.length}</span>
            <button
              type="button"
              className="audit-btn"
              disabled={loading || !page.next}
              onClick={() => {
                if (page.next) setTrail((prev) => [...prev, page.next]);
              }}
            >
              Berikutnya
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
