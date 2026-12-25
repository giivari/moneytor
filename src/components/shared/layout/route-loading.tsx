"use client";

import { useEffect, useId } from "react";
import { usePathname } from "next/navigation";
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
    <LoadingBlocks pathname={pathname} />
  </div>;
}

function LoadingBlocks({ pathname }: { pathname: string }) {
  const cards = pathname === "/" || pathname.startsWith("/assets/investments");
  return <>
    <div className="loading-skeleton loading-skeleton-heading" aria-hidden="true" />
    <div className={cards ? "loading-card-grid" : "loading-row-list"} aria-hidden="true">{[0, 1, 2].map((item) => <div className="loading-skeleton loading-content-placeholder" key={item}><span /><span /></div>)}</div>
  </>;
}

/** Kerangka di atas area isi yang ditutup mode privasi. Hanya terlihat bila penutup lebih lama dari 300 ms (onboarding.css). */
export function PrivacyCover({ pathname }: { pathname: string }) {
  return <div className="privacy-cover route-loading" aria-hidden="true"><LoadingBlocks pathname={pathname} /></div>;
}
