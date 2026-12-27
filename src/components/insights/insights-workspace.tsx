"use client";

import { useEffect, useState } from "react";
import type { AnalyticsGranularity } from "@/lib/analytics/periods";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { insightsDraft, insightsQuery, periodText, type InsightsDraft } from "@/lib/analytics/presentation";
import { FilterChoice, PhoneFilter } from "../shared/list/phone-filter";
import { PageHeader } from "../shared/layout/page-header";
import { useInsightsReport } from "./use-insights-report";
import { InsightsReportView } from "./insights-report";
import type { InsightsLooks } from "./report/spending-details";
import { useInsightsMonth } from "./use-insights-month";

const MAIN_PERIODS = [
  { kind: "current_month", label: "Bulan ini" },
  { kind: "previous_month", label: "Bulan lalu" },
  { kind: "last_3_months", label: "3 bulan" },
  { kind: "last_1_year", label: "1 tahun" },
] as const;
const OTHER_PERIODS = [
  { kind: "last_7_days", label: "7 hari" },
  { kind: "last_30_days", label: "30 hari" },
  { kind: "last_6_months", label: "6 bulan" },
  { kind: "current_year", label: "Tahun ini" },
  { kind: "last_5_years", label: "5 tahun" },
  { kind: "custom", label: "Pilih tanggal" },
] as const;

const GRANULARITY_CHOICES: { value: AnalyticsGranularity; label: string }[] = [
  { value: "auto", label: "Grafik: otomatis" },
  { value: "day", label: "Grafik: per hari" },
  { value: "week", label: "Grafik: per minggu" },
  { value: "month", label: "Grafik: per bulan" },
  { value: "year", label: "Grafik: per tahun" },
];

export function InsightsLoadState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  if (loading) {
    return (
      <div className="surface insight-state" role="status">
        <span className="insight-loading" aria-hidden="true" />
        Memuat laporan…
      </div>
    );
  }
  if (error) {
    return (
      <div className="surface insight-state" role="alert">
        <p>{error}</p>
        <button className="finance-secondary" onClick={retry}>
          Coba lagi
        </button>
      </div>
    );
  }
  return null;
}

export function InsightsWorkspace({
  initial,
  trend,
  trendAll = trend,
  initialQuery,
  initialError,
  currencies,
  view: activeTab = "ringkasan",
  looks,
}: {
  initial: AnalyticsReport | null;
  /** Enam bulan terakhir, semua mata uang, hanya transaksi rutin. */ trend?: AnalyticsReport | null;
  /** Yang sama dengan transaksi tidak rutinnya. */ trendAll?: AnalyticsReport | null;
  initialQuery: string;
  initialError: string;
  currencies: { currency: string; exponent: number }[];
  /** Tampilan dari submenu; kosong berarti Ringkasan. */ view?: string;
  looks?: InsightsLooks;
}) {
  const state = useInsightsReport(initial, initialQuery, initialError);
  const [draft, setDraft] = useState(() => insightsDraft(initialQuery));
  const [inputError, setInputError] = useState("");
  /** Pilihan di lembar Filter ponsel; baru berlaku setelah lembarnya ditutup. */
  const [phoneDraft, setPhoneDraft] = useState<InsightsDraft | null>(null);

  const queryParams = new URLSearchParams(state.query);
  const selected = queryParams.get("currency") ?? state.report?.summary[0]?.currency ?? "";
  const activePeriod = queryParams.get("period") ?? "current_month";
  const activeGranularity: AnalyticsGranularity =
    (["day", "week", "month", "year"] as const).find(
      (item) => item === queryParams.get("granularity")
    ) ?? "auto";
  const monthSelection = useInsightsMonth(
    state.report?.monthly?.filter((row) => row.currency === selected) ?? [],
    state.report
  );
  const defaultCurrency =
    currencies.find((row) => row.currency === "IDR")?.currency ?? currencies[0]?.currency ?? "";
  const choices = [
    ...new Set(
      [
        ...currencies.map((row) => row.currency),
        ...(initial?.summary.map((row) => row.currency) ?? []),
        draft.currency,
      ].filter(Boolean)
    ),
  ];
  const apply = state.apply;

  function commitDraft(nextDraft: InsightsDraft) {
    const withCurrency: InsightsDraft = {
      ...nextDraft,
      currency: nextDraft.currency || selected || defaultCurrency,
    };
    setDraft(withCurrency);
    try {
      const query = insightsQuery(withCurrency);
      setInputError("");
      if (query !== state.query) {
        if (typeof window !== "undefined") {
          const view = new URLSearchParams(window.location.search).get("view");
          window.history.pushState(null, "", `${window.location.pathname}?${query}${view ? `&view=${encodeURIComponent(view)}` : ""}`);
        }
        apply(query);
      }
    } catch (cause) {
      setInputError(cause instanceof Error ? cause.message : "Rentang tanggal tidak valid.");
    }
  }

  useEffect(() => {
    const pop = () => {
      const params = new URLSearchParams(window.location.search);
      params.delete("view");
      if (!params.has("period")) params.set("period", "current_month");
      if (!params.has("currency") && defaultCurrency) params.set("currency", defaultCurrency);
      const query = params.toString();
      setDraft(insightsDraft(query));
      setInputError("");
      apply(query);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [apply, defaultCurrency]);

  const isCustom = draft.kind === "custom";
  const isTrendMonths = draft.kind === "monthly_trend";
  const picked = phoneDraft ?? draft, periods = [...MAIN_PERIODS, ...OTHER_PERIODS, ...(picked.kind === "monthly_trend" ? [{ kind: "monthly_trend", label: "Beberapa bulan terakhir" }] : [])];
  const other = !MAIN_PERIODS.some((item) => item.kind === draft.kind);

  return (
    <>
      <PageHeader title="Analitik" filter={<PhoneFilter count={draft.kind === "current_month" ? 0 : 1} onReset={() => setPhoneDraft({ ...picked, kind: "current_month" })}
        onClosed={() => { if (phoneDraft) { setPhoneDraft(null); commitDraft(phoneDraft); } }}>
        <FilterChoice label="Rentang waktu" value={picked.kind} options={periods.map(({ kind, label }) => ({ value: kind as string, label }))} onChange={(kind) => setPhoneDraft({ ...picked, kind })} />
        {picked.kind === "custom" && <div className="insight-filter-dates">
          <label className="field"><span>Dari</span><input type="date" value={picked.start} onChange={(event) => setPhoneDraft({ ...picked, start: event.target.value })} /></label>
          <label className="field"><span>Sampai</span><input type="date" value={picked.end} onChange={(event) => setPhoneDraft({ ...picked, end: event.target.value })} /></label>
        </div>}
        {choices.length > 1 && <FilterChoice label="Mata uang" value={picked.currency || selected} options={choices.map((code) => ({ value: code, label: code }))} onChange={(currency) => setPhoneDraft({ ...picked, currency })} />}
      </PhoneFilter>} />

      <div className="insight-workspace">
        <section className="insight-toolbar wide-only" aria-label="Filter periode dan tampilan grafik">
          <div className="segmented" role="group" aria-label="Rentang waktu">
            {MAIN_PERIODS.map((preset) => (
              <button key={preset.kind} type="button" aria-pressed={draft.kind === preset.kind} onClick={() => commitDraft({ ...draft, kind: preset.kind })}>
                {preset.label}
              </button>
            ))}
          </div>
          <select aria-label="Rentang lain" value={other ? draft.kind : ""} onChange={(e) => e.target.value && commitDraft({ ...draft, kind: e.target.value })}>
            <option value="">Rentang lain</option>
            {OTHER_PERIODS.map((preset) => <option key={preset.kind} value={preset.kind}>{preset.label}</option>)}
            {isTrendMonths && <option value="monthly_trend">Beberapa bulan terakhir</option>}
          </select>
          {isCustom && <>
            <label className="insight-date"><span>Dari</span><input type="date" value={draft.start} onChange={(e) => commitDraft({ ...draft, kind: "custom", start: e.target.value })} /></label>
            <label className="insight-date"><span>Sampai</span><input type="date" value={draft.end} onChange={(e) => commitDraft({ ...draft, kind: "custom", end: e.target.value })} /></label>
          </>}
          {isTrendMonths && <label className="insight-date"><span>Jumlah bulan (1–36)</span>
            <input type="number" min="1" max="36" step="1" value={draft.months} onChange={(e) => commitDraft({ ...draft, kind: "monthly_trend", months: e.target.value })} /></label>}
          {state.report && <span className="insight-period">{periodText(state.report.period)}{state.report.period.partial && " · berjalan"}</span>}
          <div className="insight-toolbar-end">
            {choices.length > 1 && (
              <select aria-label="Mata uang" value={draft.currency || selected} onChange={(e) => commitDraft({ ...draft, currency: e.target.value })}>
                {choices.map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            )}
            <select aria-label="Kelompok waktu grafik" value={draft.granularity ?? activeGranularity} onChange={(e) => commitDraft({ ...draft, granularity: e.target.value as AnalyticsGranularity })}>
              {GRANULARITY_CHOICES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        </section>
        {inputError && <p className="finance-error" role="alert">{inputError}</p>}
        {state.report && <p className="insight-period phone-only">{periodText(state.report.period)}{state.report.period.partial && " · berjalan"}</p>}

        <div aria-busy={state.loading}>
          <InsightsLoadState loading={state.loading} error={state.error} retry={state.retry} />
          {state.report && (
            <InsightsReportView
              key={state.query}
              report={state.report}
              trend={state.report.routineOnly ? trend : trendAll}
              currency={selected}
              granularity={activeGranularity}
              monthSelection={monthSelection}
              periodKind={activePeriod}
              view={activeTab}
              looks={looks}
              onIncludeNonRoutine={(includeNonRoutine) => commitDraft({ ...draft, includeNonRoutine })}
            />
          )}
        </div>
      </div>
    </>
  );
}
