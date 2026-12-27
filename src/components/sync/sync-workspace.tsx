"use client";

import { useState, type ReactNode } from "react";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { SyncWorkspaceData } from "@/lib/sync/types";
import { ClipboardText } from "@phosphor-icons/react";
import { PageHeader } from "../shared/layout/page-header";
import { FilterButton } from "../shared/ui/filter-button";
import { ICON_MD } from "../shared/ui/icon-size";
import { SyncDraftList, type ProviderFilter } from "./sync-draft-list";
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
  const [filter, setFilter] = useState<ProviderFilter>("all");
  const [filtering, setFiltering] = useState(false);
  const providers = new Set(workspace.drafts.filter((draft) => draft.status === "pending").map((draft) => draft.provider));
  const panels: Record<SyncView, () => ReactNode> = {
    drafts: () => <SyncDraftList workspace={workspace} assets={assets} categories={categories} onSyncUpdate={setWorkspace} pasteOpen={pasteOpen} onPasteOpenChange={setPasteOpen}
      filter={filter} onFilter={setFilter} filtering={filtering} onFilteringChange={setFiltering} />,
    balance: () => <WalletRecapPanel assets={assets} bankAdminFees={workspace.bankAdminFees} drafts={workspace.drafts} onSyncUpdate={setWorkspace} />,
    sources: () => <SyncSettingsPanel workspace={workspace} assets={assets} onSyncUpdate={setWorkspace} />,
  };
  return (
    <div className={`page sync-page${view === "sources" ? " settings-page" : ""}`}>
      <PageHeader title={TITLES[view]} actions={view === "drafts" ? [{ label: "Tempel email", icon: <ClipboardText size={ICON_MD} aria-hidden="true" />, onClick: () => setPasteOpen(!pasteOpen) }] : undefined}
        filter={view === "drafts" && providers.size > 1 && <FilterButton count={providers.has(filter as never) ? 1 : 0} onClick={() => setFiltering(true)} />} />
      {!workspace.ready && (
        <p className="sync-banner" role="alert">
          Skema sinkronisasi belum dimigrasi (<code>027_sync_inbox.sql</code>). Cocokkan saldo tetap bisa dipakai, sedangkan antrean email aktif setelah migrasi dijalankan.
        </p>
      )}
      {panels[view]()}
    </div>
  );
}
