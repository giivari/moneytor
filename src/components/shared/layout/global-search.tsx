"use client";

import { useEffect, useRef, useState } from "react";
import { CreditCard, MagnifyingGlass, Rows, Users, Wallet, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { activityGrossTotalMinor } from "@/lib/domain/activity-totals";
import { normalizeSearch, SEARCH_MAX_LENGTH } from "@/lib/finance/activity-search";
import { activityTitle } from "@/lib/finance/activity-title";
import { loadFinanceOptions } from "@/lib/finance/client";
import { formatMinor } from "@/lib/finance/format";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { isSettledReceivable } from "@/lib/domain/receivables";
import type { FinanceAsset } from "@/lib/finance/types";
import { activityHref, showSearch } from "../list/use-search-location";
import { confirmLeave } from "../ui/use-leave-guard";
import { ICON_SM } from "../ui/icon-size";
import { OPEN_SEARCH_EVENT } from "./shell-events";
import { useActivitySearch } from "./use-activity-search";

export function GlobalSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const loadedAt = useRef(0);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (focusTimer.current) clearTimeout(focusTimer.current); }, []);
  const [assets, setAssets] = useState<FinanceAsset[]>([]);
  const [assetsFailed, setAssetsFailed] = useState(false);
  const search = useActivitySearch(normalizeSearch(query), open);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function ensureLoaded() {
    // Muat ulang bila data lebih tua dari 30 detik, sehingga saldo di hasil mengikuti pencatatan terbaru.
    if (Date.now() - loadedAt.current < 30_000) return;
    loadedAt.current = Date.now();
    try {
      setAssets((await loadFinanceOptions()).assets);
      setAssetsFailed(false);
    } catch {
      setAssetsFailed(true);
      loadedAt.current = 0; // izinkan percobaan ulang saat dibuka lagi
    }
  }

  function openMobileSearch() {
    setMobileOpen(true);
    setOpen(true);
    void ensureLoaded();
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  }

  // Tombol carinya di ponsel ada di kepala halaman (page-menu.tsx).
  const openLatest = useRef(openMobileSearch);
  useEffect(() => { openLatest.current = openMobileSearch; });
  useEffect(() => {
    const onOpen = () => openLatest.current();
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
  }, []);

  const q = query.trim().toLowerCase();
  const matchedRegularAssets = q
    ? assets.filter(
        (a) =>
          !isCreditAsset(a) &&
          !isReceivableAsset(a) &&
          `${a.displayName} ${a.providerName ?? ""} ${a.assetTypeName} ${a.safeSuffix ?? ""}`
            .toLowerCase()
            .includes(q),
      )
    : [];
  const matchedCreditAndReceivables = q
    ? assets.filter(
        (a) =>
          (isCreditAsset(a) || isReceivableAsset(a)) &&
          !isSettledReceivable(a) &&
          `${a.displayName} ${a.providerName ?? ""} ${a.note ?? ""}`.toLowerCase().includes(q),
      )
    : [];
  const matchedAssetCount = matchedRegularAssets.length + matchedCreditAndReceivables.length;

  function go(href: string) {
    if (!confirmLeave()) return;
    setOpen(false);
    setMobileOpen(false);
    router.push(href);
  }

  function showAll() {
    if (window.location.pathname !== "/transactions" && !confirmLeave()) return;
    setOpen(false);
    setMobileOpen(false);
    showSearch(query, (href) => router.push(href));
  }

  function handleClearOrClose() {
    if (mobileOpen) {
      if (query) {
        setQuery("");
        inputRef.current?.focus();
      } else {
        setMobileOpen(false);
        setOpen(false);
      }
    } else {
      setQuery("");
      inputRef.current?.focus();
    }
  }

  return (
    <div className="header-search-wrap" ref={containerRef}>
      <div className={`header-search-bar-wrap ${mobileOpen ? "mobile-open" : ""}`}>
        <div className="header-search">
          <MagnifyingGlass size={ICON_SM} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => {
              setOpen(true);
              void ensureLoaded();
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && (search.status === "loading" || search.total > 0)) showAll();
            }}
            maxLength={SEARCH_MAX_LENGTH}
            placeholder="Cari transaksi, akun…"
            aria-label="Cari transaksi atau akun"
          />
          {(query || mobileOpen) && (
            <button
              type="button"
              className="header-search-clear"
              onClick={handleClearOrClose}
              aria-label={mobileOpen && !query ? "Tutup pencarian" : "Bersihkan pencarian"}
              title={mobileOpen && !query ? "Tutup" : "Bersihkan"}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {open && q.length > 0 && (
          <div className="header-search-dropdown" role="region" aria-label="Hasil pencarian">
            <div className="header-search-head">
              <span>Hasil pencarian &ldquo;{query}&rdquo;</span>
              </div>
            {assetsFailed && <p className="header-search-note" role="alert">Akun belum dapat dimuat, jadi belum ikut dicari.</p>}
            {(matchedAssetCount > 0 || search.items.length > 0) && (
              <div className="header-search-groups">
                {matchedRegularAssets.length > 0 && (
                  <div className="header-search-group" role="group" aria-label="Akun">
                    <div className="header-search-group-title" aria-hidden="true">
                      Akun ({matchedRegularAssets.length})
                    </div>
                    {matchedRegularAssets.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        className="header-search-item"
                        onClick={() => go("/assets")}
                      >
                        <span className="header-search-item-main">
                          <Wallet size={ICON_SM} />
                          <span>
                            <strong>{acc.displayName}</strong>
                            <small>{acc.providerName || acc.assetTypeName}</small>
                          </span>
                        </span>
                        <strong className="financial-value">
                          {formatMinor(acc.balanceMinor, acc.currency, acc.exponent)}
                        </strong>
                      </button>
                    ))}
                  </div>
                )}

                {matchedCreditAndReceivables.length > 0 && (
                  <div className="header-search-group" role="group" aria-label="Kredit dan piutang">
                    <div className="header-search-group-title" aria-hidden="true">
                      Kredit &amp; piutang ({matchedCreditAndReceivables.length})
                    </div>
                    {matchedCreditAndReceivables.map((cr) => (
                      <button
                        key={cr.id}
                        type="button"
                        className="header-search-item"
                        onClick={() => go("/credit")}
                      >
                        <span className="header-search-item-main">
                          {isReceivableAsset(cr) ? <Users size={ICON_SM} /> : <CreditCard size={ICON_SM} />}
                          <span>
                            <strong>{cr.displayName}</strong>
                            <small>{isReceivableAsset(cr) ? "Piutang" : cr.providerName || cr.assetTypeName}</small>
                          </span>
                        </span>
                        <strong className="financial-value">
                          {formatMinor(cr.balanceMinor, cr.currency, cr.exponent)}
                        </strong>
                      </button>
                    ))}
                  </div>
                )}

                {search.items.length > 0 && (
                  <div className="header-search-group" role="group" aria-label="Transaksi">
                    <div className="header-search-group-title" aria-hidden="true">
                      Transaksi ({search.total})
                    </div>
                    {search.items.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        className="header-search-item"
                        onClick={() => go(activityHref(act.id))}
                      >
                        <span className="header-search-item-main">
                          <Rows size={ICON_SM} />
                          <span>
                            <strong>{activityTitle(act, "Transaksi")}</strong>
                            <small>
                              {[act.sourceName, act.destinationName].filter(Boolean).join(" → ")} ·{" "}
                              {new Date(act.occurredAt).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                timeZone: "Asia/Jakarta",
                              })}
                              {act.nonRoutine && " · Tidak rutin"}
                            </small>
                          </span>
                        </span>
                        <strong className="financial-value">
                          {formatMinor(activityGrossTotalMinor(act), act.currency, act.exponent)}
                        </strong>
                      </button>
                    ))}
                    <button type="button" className="header-search-all" onClick={showAll}>
                      Lihat semua {search.total} hasil
                    </button>
                  </div>
                )}
              </div>
            )}
            {search.status === "error" ? (
              <div className="header-search-note" role="alert">
                <span>Pencarian transaksi gagal. {search.message}</span>
                <button type="button" className="text-link" onClick={search.retry}>Coba lagi</button>
              </div>
            ) : (
              <p className={search.items.length ? "sr-only" : "header-search-note"} role="status">
                {search.status === "loading" ? "Mencari transaksi…"
                  : search.status === "short" ? search.message
                    : search.items.length ? `${search.total} transaksi cocok.`
                      : matchedAssetCount || assetsFailed ? "Tidak ada transaksi yang cocok." : "Tidak ada akun atau transaksi yang cocok."}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
