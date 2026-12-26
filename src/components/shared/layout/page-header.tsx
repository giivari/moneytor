import type { ReactNode } from "react";
import { FolderRow } from "./folder-panel";
import { QuickAdd } from "./quick-add";

export type PageHeaderProps = {
  /** Kosong hanya di kerangka muat. */ title?: ReactNode; description?: ReactNode; summary?: ReactNode;
  /** Aksi halaman di kiri Catat; semuanya tombol sekunder, "⋯" paling akhir. */ actions?: ReactNode;
  /** Layar ini sedang mengisi form penuh dan punya tombol utama sendiri, jadi Catat menjadi sekunder. */ quiet?: boolean;
};

/**
 * Satu-satunya kepala halaman: judul dan aksi sebaris, pilihan tampilan tepat di bawahnya, lalu ringkasan.
 * Ringkasan selalu paling bawah supaya isinya tidak pernah menggeser judul, pilihan, atau tombol (npm run test:layout).
 * `children` untuk tab milik halaman itu sendiri. Di ponsel Catat ada di dock (page-header.css).
 */
export function PageHeader({ title, description, summary, actions, quiet, children }: PageHeaderProps & { children?: ReactNode }) {
  return <header className="page-header">
    <div className="command-bar">
      {title ? <h1>{title}</h1> : <span className="loading-skeleton page-title-skeleton" aria-hidden="true" />}
      <div className="page-heading-actions" role="group" aria-label="Aksi halaman">{actions}<QuickAdd quiet={quiet} /></div>
    </div>
    {children}
    <FolderRow />
    {(summary || description) && <div className="page-heading-summary">{summary}{description && <p>{description}</p>}</div>}
  </header>;
}
