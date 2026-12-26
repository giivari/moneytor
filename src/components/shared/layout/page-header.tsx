import type { ReactNode } from "react";
import { FolderMenuButton, FolderRow } from "./folder-panel";
import { QuickAdd } from "./quick-add";

export type PageHeaderProps = {
  /** Kosong hanya di kerangka muat. */ title?: ReactNode; description?: ReactNode; summary?: ReactNode;
  /** Aksi halaman di kiri Catat; semuanya tombol sekunder, "⋯" paling akhir. */ actions?: ReactNode;
  /** Layar ini sedang mengisi form penuh dan punya tombol utama sendiri, jadi Catat menjadi sekunder. */ quiet?: boolean;
};

/**
 * Satu-satunya kepala halaman: ☰, judul, dan aksi dalam satu baris yang membentang di atas submenu dan isi, lalu ringkasan.
 * Letaknya sama di semua halaman, dengan submenu terbuka maupun tertutup (npm run test:layout).
 * Di ponsel pilihan tampilan ada di bawah judul dan Catat ada di dock (page-header.css).
 */
export function PageHeader({ title, description, summary, actions, quiet }: PageHeaderProps) {
  return <header className="page-header">
    <div className="command-bar">
      <FolderMenuButton />
      {title ? <h1>{title}</h1> : <span className="loading-skeleton page-title-skeleton" aria-hidden="true" />}
      <div className="page-heading-actions" role="group" aria-label="Aksi halaman">{actions}<QuickAdd quiet={quiet} /></div>
    </div>
    <FolderRow />
    {(summary || description) && <div className="page-heading-summary">{summary}{description && <p>{description}</p>}</div>}
  </header>;
}
