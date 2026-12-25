"use client";

import { useState, type ReactNode } from "react";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { SyncWorkspaceData } from "@/lib/sync/types";
import { FolderRow } from "../shared/layout/folder-panel";
import { PageHeading } from "../shared/ui/ui";
import { SyncDraftList } from "./sync-draft-list";
import { SyncSettingsPanel } from "./sync-settings-panel";
import { WalletRecapPanel } from "./wallet-recap-panel";

export type SyncView = "drafts" | "balance" | "sources";

/** Tiga pekerjaan yang memakai data sinkronisasi yang sama, masing-masing dengan halaman sendiri. */
const HEADINGS: Record<SyncView, { title: string; description: string }> = {
  drafts: { title: "Draft email", description: "Periksa transaksi dari email Livin' Mandiri, wondr BNI, dan Shopee sebelum dicatat." },
  balance: { title: "Cocokkan saldo", description: "Samakan uang tunai yang sebenarnya dengan catatan, dan catat biaya admin bank." },
  sources: { title: "Sumber email", description: "Atur email yang dibaca dan skrip Gmail yang mengirimnya." },
};

export function SyncWorkspace({ view, workspace: initialWorkspace, assets, categories }: {
  view: SyncView;
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
}) {
  const [workspace, setWorkspace] = useState<SyncWorkspaceData>(initialWorkspace);
  const panels: Record<SyncView, () => ReactNode> = {
    drafts: () => <SyncDraftList workspace={workspace} assets={assets} categories={categories} onSyncUpdate={setWorkspace} />,
    balance: () => <WalletRecapPanel assets={assets} categories={categories} bankAdminFees={workspace.bankAdminFees} onSyncUpdate={setWorkspace} />,
    sources: () => <SyncSettingsPanel workspace={workspace} assets={assets} onSyncUpdate={setWorkspace} />,
  };
  return (
    <div className="page sync-page">
      <header className="page-header"><PageHeading {...HEADINGS[view]} /><FolderRow /></header>
      {!workspace.ready && (
        <p className="sync-banner" role="alert">
          Skema sinkronisasi belum dimigrasi (<code>027_sync_inbox.sql</code>). Cocokkan saldo tetap bisa dipakai, sedangkan antrean email aktif setelah migrasi dijalankan.
        </p>
      )}
      {panels[view]()}
    </div>
  );
}
