"use client";

import { useEffect, type ReactNode } from "react";
import { useActiveFolder } from "./folder-panel";
import { TITLE_SUFFIX } from "./navigation";
import { PageHeader, type PageHeaderProps } from "./page-header";

/** Tampilan yang terbuka menurut `?view=`, sekaligus menjaga judul tab browser. */
export function useFolderView() {
  const open = useActiveFolder(), title = open?.active.title;
  useEffect(() => { if (title) document.title = title + TITLE_SUFFIX; }, [title]);
  return { views: open?.folder.views, active: open?.active, selected: open ? Math.max(0, open.folder.views.indexOf(open.active)) : 0 };
}

/**
 * Halaman dengan beberapa tampilan di satu alamat (`?view=`). Urutan `panels` mengikuti `folders` di navigation.ts.
 * Semua panel dirender server dan tetap terpasang; yang berubah hanya mana yang terlihat, jadi isian tidak hilang.
 */
export function PageViews({ heading, shared, panels }: { heading: PageHeaderProps; /** Isi di atas semua tampilan. */ shared?: ReactNode; panels: readonly ReactNode[] }) {
  const { views, selected } = useFolderView();
  return <>
    <PageHeader {...heading} />
    {shared}
    {panels.map((panel, index) => <section key={index} className="page-tab-panel" aria-label={views?.[index]?.label} hidden={index !== selected}>{panel}</section>)}
  </>;
}
