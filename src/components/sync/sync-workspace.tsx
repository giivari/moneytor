"use client";

import { useState, type ReactNode } from "react";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { SyncWorkspaceData } from "@/lib/sync/types";
import { PageHeader } from "../shared/layout/page-header";
import { SyncDraftList } from "./sync-draft-list";
import { SyncSettingsPanel } from "./sync-settings-panel";
import { WalletRecapPanel } from "./wallet-recap-panel";

export type SyncView = "drafts" | "balance" | "sources";

/** Tiga pekerjaan yang memakai data sinkronisasi yang sama, masing-masing dengan halaman sendiri. */
const TITLES: Record<SyncView, string> = { drafts: "Draft email", balance: "Cocokkan saldo", sources: "Sumber email" };

export function SyncWorkspace({ view, workspace: initialWorkspace, assets, categories }: {
  view: SyncView;
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
}) {
  const [workspace, setWorkspace] = useState<SyncWorkspaceData>(initialWorkspace);
  const [pasteOpen, setPasteOpen] = useState(false);
  const panels: Record<SyncView, () => ReactNode> = {
    drafts: () => <SyncDraftList workspace={workspace} assets={assets} categories={categories} onSyncUpdate={setWorkspace} pasteOpen={pasteOpen} onPasteOpenChange={setPasteOpen} />,
    balance: () => <WalletRecapPanel assets={assets} categories={categories} bankAdminFees={workspace.bankAdminFees} drafts={workspace.drafts} onSyncUpdate={setWorkspace} />,
    sources: () => <SyncSettingsPanel workspace={workspace} assets={assets} onSyncUpdate={setWorkspace} />,
  };
  return (
    <div className={`page sync-page${view === "sources" ? " settings-page" : ""}`}>
      <PageHeader title={TITLES[view]} actions={view === "drafts" && <button type="button" className="finance-secondary" aria-expanded={pasteOpen} onClick={() => setPasteOpen(!pasteOpen)}>Tempel email</button>} />
      {!workspace.ready && (
        <p className="sync-banner" role="alert">
          Skema sinkronisasi belum dimigrasi (<code>027_sync_inbox.sql</code>). Cocokkan saldo tetap bisa dipakai, sedangkan antrean email aktif setelah migrasi dijalankan.
        </p>
      )}
      {panels[view]()}
    </div>
  );
}
