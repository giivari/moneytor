import type { ReactNode } from "react";
import { FolderMenuButton, FolderRow } from "./folder-panel";
import { CompactVersionLink, FullVersionGuard } from "./full-version";
import { PageActions, PhoneTools, type PageAction, type PageExports } from "./page-menu";
import { QuickAdd } from "./quick-add";

export type { PageAction };
export type PageHeaderProps = {
  /** Kosong hanya di kerangka muat. */ title?: ReactNode; description?: ReactNode; /** Angka ringkasan (Kpis) atau keterangan pendek. */ summary?: ReactNode;
  /** Laptop: tombol di kiri Catat, atau di "⋯". Ponsel: semuanya di "⋯". */ actions?: readonly PageAction[]; exports?: PageExports;
  /** Tombol Filter ponsel, di kanan baris pilihan tampilan. */ filter?: ReactNode;
  /** Tombol simpan dan batal milik form penuh; tetap terlihat di ponsel. */ controls?: ReactNode;
  /** Layar ini sedang mengisi form penuh dan punya tombol utama sendiri, jadi Catat menjadi sekunder. */ quiet?: boolean;
};

const NONE: readonly PageAction[] = [];

/**
 * Satu-satunya kepala halaman: ☰, judul, dan aksi dalam satu baris yang membentang di atas submenu dan isi, lalu ringkasan.
 * Letaknya sama di semua halaman, dengan submenu terbuka maupun tertutup (npm run test:layout).
 * Di ponsel baris itu sekaligus kepala aplikasi: judul di kiri; cari, sembunyikan nominal, dan "⋯" di kanan (page-header.css).
 */
export function PageHeader({ title, description, summary, actions = NONE, exports, filter, controls, quiet }: PageHeaderProps) {
  return <header className="page-header">
    <div className="command-bar">
      <FolderMenuButton />
      {title ? <h1>{title}</h1> : <span className="loading-skeleton page-title-skeleton" aria-hidden="true" />}
      <div className="page-heading-actions wide-only" role="group" aria-label="Aksi halaman"><PageActions actions={actions} exports={exports} />{controls}<QuickAdd quiet={quiet} /></div>
      <PhoneTools title={title} actions={actions} exports={exports} />
    </div>
    <FullVersionGuard />
    <div className="full-version-bar phone-only full-only"><CompactVersionLink /></div>
    <FolderRow>{controls ?? filter}</FolderRow>
    {(summary || description) && <div className="page-heading-summary">{summary}{description && <p>{description}</p>}</div>}
  </header>;
}
