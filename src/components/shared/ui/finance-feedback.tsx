"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { invalidateFinanceOptions } from "./finance-form-hooks";
import { NoticeCard, type NoticeContent } from "./notice";
import { noticeHeading, useNoticeHeading } from "./notice-outlet";
import { afterBackLayer, restoreBackLayer, usesBackLayer } from "./use-back-layer";
import { highlightActivity, highlightRows } from "./row-highlight";

/** Transaksi yang baru dicatat, diubah, atau dibatalkan. */
export type ActivityReport = Readonly<{ id: string; title: string; amount: string; result: string; detail?: string; editable?: boolean }>;

const FeedbackContext = createContext<{
  /** Pesan kecil, hanya untuk hasil yang tidak terlihat di layar. Pesan gagal tetap di tempat kesalahannya. */
  notify: (text: string, options?: { warning?: boolean }) => void;
  /** Hasil sebuah transaksi: barisnya disorot bila terlihat, selain itu pesan kecil. `formOpen` bila form-nya masih terbuka. */
  reportActivity: (report: ActivityReport, options?: { formOpen?: boolean }) => void;
  /** Hasil yang terlihat di barisnya sendiri: baris (id elemen) disorot dan `spoken` dibacakan pembaca layar. */
  highlight: (rowIds: readonly string[], spoken: string) => void;
  /** Transaksi yang sedang dibuka lewat tombol "Ubah" di luar daftar Transaksi. */
  editing: string | null;
  editActivity: (id: string | null) => void;
  refresh: () => void;
  refreshing: boolean;
  navigating: boolean;
  routeSkeleton: boolean;
  loading: boolean;
  reportNavigation: (id: string, pending: boolean) => void;
  reportRouteSkeleton: (id: string, active: boolean) => void;
  reportMutation: (id: string, active: boolean) => void;
  navigate: (href: string, mode?: "push" | "replace") => void;
} | null>(null);

export function FinanceFeedbackProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [routerNavigating, startNavTransition] = useTransition();
  const [notice, setNotice] = useState<{ key: number; content: NoticeContent; home: Element | null } | null>(null);
  const [spoken, setSpoken] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const heading = useNoticeHeading();
  const [navigation, setNavigation] = useState<Set<string>>(() => new Set());
  const [skeletons, setSkeletons] = useState<Set<string>>(() => new Set());
  const [mutations, setMutations] = useState<Set<string>>(() => new Set());

  const reportNavigation = useCallback((id: string, pending: boolean) => {
    setNavigation((previous) => {
      if (previous.has(id) === pending) return previous;
      const next = new Set(previous);
      if (pending) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  const reportRouteSkeleton = useCallback((id: string, active: boolean) => {
    setSkeletons((previous) => {
      if (previous.has(id) === active) return previous;
      const next = new Set(previous);
      if (active) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  const reportMutation = useCallback((id: string, active: boolean) => {
    setMutations((previous) => {
      if (previous.has(id) === active) return previous;
      const next = new Set(previous);
      if (active) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  const navigate = useCallback((href: string, mode: "push" | "replace" = "push") => {
    startNavTransition(() => {
      if (mode === "replace") router.replace(href);
      else router.push(href);
    });
  }, [router]);

  const navigating = navigation.size > 0 || routerNavigating;
  const routeSkeleton = skeletons.size > 0;
  const mutating = mutations.size > 0;
  const loading = navigating || refreshing || mutating;

  const busy = useRef(false);
  useEffect(() => { busy.current = refreshing || navigating; });
  // Satu pesan saja: yang baru menggantikan yang lama, termasuk yang hasilnya ditunjukkan di barisnya.
  const latest = useRef(0);
  const show = useCallback((content: NoticeContent) => { setSpoken(""); setNotice({ key: ++latest.current, content, home: noticeHeading() }); }, []);
  const say = useCallback((text: string) => { setNotice(null); setSpoken(text); return ++latest.current; }, []);
  const notify = useCallback((text: string, options?: { warning?: boolean }) => show({ text, warning: options?.warning }), [show]);
  const highlight = useCallback((rowIds: readonly string[], text: string) => { say(text); void highlightRows(rowIds, () => busy.current); }, [say]);
  const reportActivity = useCallback((report: ActivityReport, options?: { formOpen?: boolean }) => {
    const content: NoticeContent = {
      title: report.title, text: `${report.amount} ${report.result}`, detail: report.detail,
      action: report.editable === false ? undefined : { label: "Ubah", run: () => setEditing(report.id) },
    };
    if (options?.formOpen) return show(content);
    const turn = say("");
    void highlightActivity(report.id, () => busy.current).then((seen) => {
      if (turn !== latest.current) return;
      if (seen) say([content.title, content.text, content.detail].filter(Boolean).join(" ")); else show(content);
    });
  }, [show, say]);
  useEffect(() => { if (!refreshing) restoreBackLayer(); }, [refreshing]);
  const refresh = useCallback(() => {
    invalidateFinanceOptions();
    const run = () => startTransition(() => router.refresh());
    // Penyegaran yang bersamaan dengan penutupan lapisan bisa dibatalkan router.
    if (usesBackLayer()) afterBackLayer(run); else run();
  }, [router]);
  // Stable identities: consumers re-render only when the feedback state itself changes.
  const value = useMemo(() => ({
    notify, reportActivity, highlight, editing, editActivity: setEditing, refresh, refreshing, navigating, routeSkeleton, loading,
    reportNavigation, reportRouteSkeleton, reportMutation, navigate,
  }), [notify, reportActivity, highlight, editing, refresh, refreshing, navigating, routeSkeleton, loading, reportNavigation, reportRouteSkeleton, reportMutation, navigate]);

  const card = notice && <NoticeCard key={notice.key} notice={notice.content} onClose={() => setNotice(null)} />;
  return <FeedbackContext.Provider value={value}>
    {loading && (
      <div className="navigation-progress" role="status" aria-label={refreshing || mutating ? "Memproses data" : "Menyiapkan halaman"}>
        <span className="navigation-progress-track" aria-hidden="true" />
      </div>
    )}
    {children}
    {/* Di dalam dialog hanya pesan milik dialog itu; dialog yang baru dibuka tidak mewarisi pesan lama. */}
    {heading && createPortal(<div className="notice-slot" role="status">{notice?.home === heading && card}</div>, heading)}
    <div className="notice-dock" role="status">{!(heading && notice?.home === heading) && card}</div>
    <p className="sr-only" role="status">{spoken}</p>
  </FeedbackContext.Provider>;
}

const fallbackFeedback = {
  notify: () => {},
  reportActivity: () => {},
  highlight: () => {},
  editing: null,
  editActivity: () => {},
  refresh: () => {},
  refreshing: false,
  navigating: false,
  routeSkeleton: false,
  loading: false,
  reportNavigation: () => {},
  reportRouteSkeleton: () => {},
  reportMutation: () => {},
  navigate: () => {},
};

export function useFinanceFeedback() {
  return useContext(FeedbackContext) ?? fallbackFeedback;
}

/** A synchronous guard covers repeated events before React commits disabled. */
export function useMutationPending() {
  const id = useId();
  const { reportMutation } = useFinanceFeedback();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  useEffect(() => () => reportMutation(id, false), [id, reportMutation]);
  return {
    pending,
    begin: () => {
      if (running.current) return false;
      running.current = true;
      setPending(true);
      reportMutation(id, true);
      return true;
    },
    finish: () => {
      running.current = false;
      setPending(false);
      reportMutation(id, false);
    },
  };
}
