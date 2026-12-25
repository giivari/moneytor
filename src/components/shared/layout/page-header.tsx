import type { ReactNode } from "react";
import { PageHeading } from "../ui/ui";
import { CommandBar } from "./command-bar";
import { FolderRow } from "./folder-panel";

export type PageHeaderProps = {
  title: string; description?: ReactNode; summary?: ReactNode;
  /** Aksi halaman di baris perintah; semuanya tombol sekunder. */ actions?: ReactNode;
  /** Halaman ini punya tombol utama sendiri, jadi Catat menjadi sekunder. */ quiet?: boolean;
};

/** Kepala semua halaman: baris perintah, judul, lalu pilihan tampilan. `children` untuk tab milik halaman itu sendiri. */
export function PageHeader({ actions, quiet, children, ...heading }: PageHeaderProps & { children?: ReactNode }) {
  return <header className="page-header">
    <CommandBar quiet={quiet}>{actions}</CommandBar>
    <PageHeading {...heading} />
    {children}
    <FolderRow />
  </header>;
}
