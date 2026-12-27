"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import {
  ArrowClockwise, ArrowDown, ArrowsClockwise, ArrowUp, CalendarCheck, CaretRight, CheckCircle, Copy, DownloadSimple, FileCsv, Lightning,
  ListBullets, MagnifyingGlass, Rows, ShieldCheck, TrendUp, UploadSimple, Wallet, XCircle, type IconProps,
} from "@phosphor-icons/react";
import { LOG_ACTORS, LOG_MODULES, plainSummary } from "@/lib/audit/plain-summary";
import { buildAuditLogsCsv } from "@/lib/audit/sanitizer";
import {
  AUDIT_ACTORS,
  AUDIT_DOMAINS,
  type AuditActor,
  type AuditDomain,
  type AuditLogCursor,
  type AuditLogEntry,
  type AuditLogPage,
} from "@/lib/audit/types";
import { requestJson } from "@/lib/finance/client";
import { dayKey, dayText, nearDay, timeText } from "@/lib/finance/day-label";
import { AppLink } from "../shared/layout/app-link";
import { PageHeader } from "../shared/layout/page-header";
import { FilterChoice, PhoneFilter } from "../shared/list/phone-filter";
import { ICON_MD, ICON_SM } from "../shared/ui/icon-size";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { Kpis } from "../shared/ui/kpis";
import { Mark } from "../shared/ui/category-mark";
import { Chip } from "../shared/ui/ui";

const MODULE_ICONS: Record<AuditDomain, ComponentType<IconProps>> = {
  transaction: Rows, asset: Wallet, catalog: ListBullets, investment: TrendUp, planning: CalendarCheck,
  automation: Lightning, sync: ArrowsClockwise, import: UploadSimple, export: DownloadSimple, security: ShieldCheck,
};

function metaText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Baris per tanggal WIB, dalam urutan yang sudah ada. */
function byDay(items: readonly AuditLogEntry[]) {
  const groups: { day: string; items: AuditLogEntry[] }[] = [];
  for (const item of items) {
    const day = dayKey(item.createdAt);
    if (groups.at(-1)?.day === day) groups.at(-1)!.items.push(item); else groups.push({ day, items: [item] });
  }
  return groups;
}

/** Bahasa biasa di atas; kode aksi, ID, dan metadata dilipat di "Rincian teknis" dan bisa disalin sekaligus. */
function EntryDetail({ entry }: { entry: AuditLogEntry }) {
  const [copied, setCopied] = useState("");
  const technical: [string, string][] = [
    ["Kode aksi", entry.action],
    ...(entry.entityType ? [["Jenis objek", entry.entityType] as [string, string]] : []),
    ...(entry.entityId ? [["ID objek", entry.entityId] as [string, string]] : []),
    ...Object.entries(entry.metadata ?? {}).map(([key, value]) => [key, metaText(value)] as [string, string]),
    ["Kalimat asli", entry.summary],
  ];
  async function copy() {
    try { await navigator.clipboard.writeText(technical.map(([label, value]) => `${label}: ${value}`).join("\n")); setCopied("Tersalin"); }
    catch { setCopied("Belum bisa disalin. Pilih teksnya lalu salin."); }
  }
  const failed = entry.status === "failure";
  return <div className="detail-panel">
    <p className="audit-detail-title">{plainSummary(entry)}</p>
    <dl className="detail-facts">
      <div><dt>Waktu</dt><dd>{dayText(dayKey(entry.createdAt), "", true)} · {timeText(entry.createdAt)} WIB</dd></div>
      <div><dt>Modul</dt><dd>{LOG_MODULES[entry.domain] ?? entry.domain}</dd></div>
      <div><dt>Pelaku</dt><dd>{LOG_ACTORS[entry.actor] ?? entry.actor}</dd></div>
      <div><dt>Hasil</dt><dd><Chip tone={failed ? "negative" : "positive"}>{failed ? <XCircle size={ICON_SM} weight="fill" aria-hidden="true" /> : <CheckCircle size={ICON_SM} weight="fill" aria-hidden="true" />}{failed ? "Gagal" : "Berhasil"}</Chip></dd></div>
    </dl>
    {entry.entityType === "financial_activity" && entry.entityId && <div className="detail-actions"><AppLink className="finance-secondary" href={`/transactions?detail=${entry.entityId}`}>Buka transaksi</AppLink></div>}
    <details className="detail-fold audit-technical">
      <summary>Rincian teknis<CaretRight size={ICON_SM} aria-hidden="true" /></summary>
      <InspectorFacts items={technical.map(([label, value]) => ({ label, value: <code>{value}</code> }))} />
      <button type="button" className="finance-secondary" onClick={() => void copy()}><Copy size={ICON_SM} aria-hidden="true" /><span>Salin rincian teknis</span></button>
      <span role="status">{copied}</span>
    </details>
  </div>;
}

function LogRow({ entry }: { entry: AuditLogEntry }) {
  const Icon = MODULE_ICONS[entry.domain] ?? Rows, text = plainSummary(entry);
  const at = timeText(entry.createdAt), area = LOG_MODULES[entry.domain] ?? entry.domain, actor = LOG_ACTORS[entry.actor] ?? entry.actor;
  const failed = entry.status === "failure" && <Chip tone="negative"><XCircle size={12} weight="fill" aria-hidden="true" />Gagal</Chip>;
  return <InspectorRow id={`audit:${entry.id}`} title="Rincian aktivitas" detail={<EntryDetail entry={entry} />} className="list-row audit-row">
    <time className="wide-only" dateTime={entry.createdAt}>{at}</time>
    <span className="audit-module wide-only"><Icon size={ICON_SM} aria-hidden="true" />{area}</span>
    <span className="phone-only"><Mark><Icon size={ICON_SM} /></Mark></span>
    <span className="list-copy">
      <span className="audit-text"><InspectorRowButton className="list-cut"><strong title={text}>{text}</strong></InspectorRowButton>{failed}</span>
      <small className="list-cut phone-only">{at} · {area} · {actor}</small>
    </span>
    <span className="audit-actor wide-only">{actor}</span>
  </InspectorRow>;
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

  const today = dayKey(new Date()), Arrow = direction === "desc" ? ArrowDown : ArrowUp, groups = byDay(page.items);
  const stats = page.stats, busiest = Object.entries(stats?.byDomain ?? {}).filter(([, count]) => count).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader title="Log aktivitas"
        summary={stats && <Kpis tour="audit-summary" sets={[{ id: "log", name: "Ringkasan log aktivitas", figures: [
          { label: "24 jam terakhir", value: `${stats.last24Hours.toLocaleString("id-ID")} aktivitas`, plain: true },
          { label: "Total tercatat", value: stats.total.toLocaleString("id-ID"), plain: true, about: "Catatan yang sudah tersimpan tidak bisa diubah atau dihapus." },
        ], about: busiest.length ? `Per modul: ${busiest.map(([name, count]) => `${LOG_MODULES[name as AuditDomain] ?? name} ${count.toLocaleString("id-ID")}`).join(", ")}.` : undefined }]} />}
        actions={[
          { label: "Segarkan", icon: <ArrowClockwise size={ICON_MD} aria-hidden="true" />, more: true, disabled: loading, onClick: () => setRefreshTick((value) => value + 1) },
          { label: "Ekspor halaman ini", icon: <FileCsv size={ICON_MD} aria-hidden="true" />, more: true, disabled: !page.items.length, onClick: handleDownloadCsv, detail: "CSV, hanya baris yang tampil di halaman ini.", laptop: true },
        ]}
        filter={<PhoneFilter count={Number(domain !== "all") + Number(actor !== "all")} onReset={() => resetToFirstPage(() => { setDomain("all"); setActor("all"); })}>
          <FilterChoice label="Modul" value={domain} options={[{ value: "all" as const, label: "Semua modul" }, ...AUDIT_DOMAINS.map((item) => ({ value: item, label: LOG_MODULES[item] }))]} onChange={(next) => resetToFirstPage(() => setDomain(next))} />
          <FilterChoice label="Pelaku" value={actor} options={[{ value: "all" as const, label: "Semua pelaku" }, ...AUDIT_ACTORS.map((item) => ({ value: item, label: LOG_ACTORS[item] }))]} onChange={(next) => resetToFirstPage(() => setActor(next))} />
          <FilterChoice label="Urutan" value={direction} options={[{ value: "desc", label: "Terbaru" }, { value: "asc", label: "Terlama" }]} onChange={(next) => resetToFirstPage(() => setDirection(next))} />
        </PhoneFilter>} />

      <div className="audit-workspace">
        {!page.ready && (
          <section className="settings-catalog-banner" role="status">
            <strong>Skema log aktivitas belum terpasang di database.</strong> Jalankan migrasi{" "}
            <code>028_activity_audit_log.sql</code> &amp; <code>029_backfill_activity_audit_log.sql</code> melalui{" "}
            <code>npm run db:migrate</code> atau deploy ulang agar seluruh jejak aktivitas terekam.
          </section>
        )}

        <form className="audit-toolbar" data-tour="audit-toolbar" onSubmit={handleSearchSubmit}>
          <div className="audit-search">
            <MagnifyingGlass size={ICON_SM} aria-hidden="true" />
            <input type="search" enterKeyHint="search" aria-label="Cari di log: catatan, kode aksi, atau ID" placeholder="Cari catatan atau ID" title="Tekan Enter untuk mencari"
              value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={120} />
          </div>
          <select className="wide-only" aria-label="Filter modul" value={domain} onChange={(event) => resetToFirstPage(() => setDomain(event.target.value as "all" | AuditDomain))}>
            <option value="all">Semua modul</option>
            {AUDIT_DOMAINS.map((item) => <option key={item} value={item}>{LOG_MODULES[item]}</option>)}
          </select>
          <select className="wide-only" aria-label="Filter pelaku" value={actor} onChange={(event) => resetToFirstPage(() => setActor(event.target.value as "all" | AuditActor))}>
            <option value="all">Semua pelaku</option>
            {AUDIT_ACTORS.map((item) => <option key={item} value={item}>{LOG_ACTORS[item]}</option>)}
          </select>
          <button type="button" className="finance-secondary wide-only" title="Ubah urutan waktu" onClick={() => resetToFirstPage(() => setDirection((prev) => (prev === "desc" ? "asc" : "desc")))}>
            <Arrow size={ICON_SM} aria-hidden="true" /><span>{direction === "desc" ? "Terbaru" : "Terlama"}</span>
          </button>
        </form>

        {error && (
          <div className="audit-error" role="alert">
            <span>{error}</span>
            <button type="button" className="finance-secondary" onClick={() => setRefreshTick((v) => v + 1)}>Coba lagi</button>
          </div>
        )}

        <section className="mutasi-list" data-tour="audit-timeline" aria-busy={loading} aria-label="Daftar aktivitas">
          {!groups.length && <p className="audit-empty">{loading ? "Memuat aktivitas…" : "Belum ada aktivitas yang cocok dengan filter ini."}</p>}
          {groups.map((group) => {
            const heading = nearDay(group.day, today) || dayText(group.day, today);
            return <Fragment key={`${group.day}:${group.items[0]!.id}`}>
              <h2 className="list-band">{heading}</h2>
              <ul className="list-rows" aria-label={`Aktivitas ${heading}`}>{group.items.map((entry) => <LogRow key={entry.id} entry={entry} />)}</ul>
            </Fragment>;
          })}
          {(trail.length > 1 || page.next) && (
            <div className="mutasi-pager">
              <span>Halaman {trail.length}</span>
              <button type="button" className="finance-secondary" disabled={loading || trail.length <= 1} onClick={() => setTrail((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}>Sebelumnya</button>
              <button type="button" className="finance-secondary" disabled={loading || !page.next} onClick={() => { if (page.next) setTrail((prev) => [...prev, page.next]); }}>Berikutnya</button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
