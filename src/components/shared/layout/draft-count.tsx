"use client";

import { createContext, Suspense, use, type ReactNode } from "react";

const DraftCountContext = createContext<Promise<number> | null>(null);

export function DraftCountProvider({ count, children }: { count?: Promise<number>; children: ReactNode }) {
  return <DraftCountContext.Provider value={count ?? null}>{children}</DraftCountContext.Provider>;
}

/** Lencana jumlah draft: angka ringkas untuk mata, jumlah asli untuk pembaca layar. */
export function DraftBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className="nav-count" data-area="sync">
    <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
    <span className="sr-only">, {count} draft menunggu</span>
  </span>;
}

function PendingDraftCount() {
  const pending = use(DraftCountContext);
  return pending ? <DraftBadge count={use(pending)} /> : null;
}

/** Dibaca di layout dan dialirkan: navigasi langsung tampil, angkanya menyusul tanpa menggeser apa pun. */
export function DraftCount() {
  return <Suspense fallback={null}><PendingDraftCount /></Suspense>;
}
