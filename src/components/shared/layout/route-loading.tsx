"use client";

import { useEffect, useId } from "react";
import { usePathname } from "next/navigation";
import { CommandBar } from "./command-bar";
import { FolderRow } from "./folder-panel";
import { useFinanceFeedback } from "../ui/finance-feedback";

export function RouteLoading() {
  const id = useId();
  const pathname = usePathname();
  const { reportNavigation, reportRouteSkeleton } = useFinanceFeedback();
  useEffect(() => {
    reportNavigation(id, true);
    reportRouteSkeleton(id, true);
    return () => {
      reportNavigation(id, false);
      reportRouteSkeleton(id, false);
    };
  }, [id, reportNavigation, reportRouteSkeleton]);
  return <div className="page route-loading" aria-busy="true" aria-label="Memuat halaman">
    <LoadingBlocks pathname={pathname} row />
  </div>;
}

function LoadingBlocks({ pathname, row = false }: { pathname: string; /** Catat dan pilihan tampilan tetap bisa dipakai selama halaman dimuat. */ row?: boolean }) {
  const cards = pathname === "/" || pathname.startsWith("/assets/investments");
  return <>
    {row && <CommandBar />}
    <div className="loading-skeleton loading-skeleton-heading" aria-hidden="true" />
    {row && <FolderRow />}
    <div className={cards ? "loading-card-grid" : "loading-row-list"} aria-hidden="true">{[0, 1, 2].map((item) => <div className="loading-skeleton loading-content-placeholder" key={item}><span /><span /></div>)}</div>
  </>;
}

/** Kerangka di atas area isi yang ditutup mode privasi. Hanya terlihat bila penutup lebih lama dari 300 ms (onboarding.css). */
export function PrivacyCover({ pathname }: { pathname: string }) {
  return <div className="privacy-cover route-loading" aria-hidden="true"><LoadingBlocks pathname={pathname} /></div>;
}
