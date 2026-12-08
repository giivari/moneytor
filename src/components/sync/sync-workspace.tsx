"use client";

import { useState } from "react";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type { SyncWorkspaceData } from "@/lib/sync/types";
import { PageTabs } from "../shared/layout/page-tabs";
import { PageHeading } from "../shared/ui/ui";
import { SyncDraftList } from "./sync-draft-list";
import { SyncSettingsPanel } from "./sync-settings-panel";
import { WalletRecapPanel } from "./wallet-recap-panel";

type SyncSubView = "drafts" | "wallet" | "settings";

export function SyncWorkspace({
  workspace: initialWorkspace,
  assets,
  categories,
  embedded = false,
}: {
  workspace: SyncWorkspaceData;
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  embedded?: boolean;
}) {
  const [workspace, setWorkspace] = useState<SyncWorkspaceData>(initialWorkspace);
  const [subView, setSubView] = useState<SyncSubView>("drafts");

  const draftsLabel = workspace.pendingCount > 0 ? `Draft Email (${workspace.pendingCount})` : "Draft Email";
  const migrationWarning = !workspace.ready ? (
    <p className="sync-banner" role="alert">
      Skema sinkronisasi belum dimigrasi (<code>027_sync_inbox.sql</code>). Fitur Rekap Dompet tetap bisa dipakai, sedangkan antrean email aktif setelah migrasi dijalankan.
    </p>
  ) : null;

  const draftsPanel = (
    <SyncDraftList
      workspace={workspace}
      assets={assets}
      categories={categories}
      onSyncUpdate={setWorkspace}
    />
  );
  const walletPanel = (
    <WalletRecapPanel
      assets={assets}
      categories={categories}
      bankAdminFees={workspace.bankAdminFees}
      onSyncUpdate={setWorkspace}
    />
  );
  const settingsPanel = (
    <SyncSettingsPanel workspace={workspace} assets={assets} onSyncUpdate={setWorkspace} />
  );

  if (embedded) {
    return (
      <div className="sync-workspace">
        {migrationWarning}
        <div>
          <div className="sync-subtabs" role="tablist" aria-label="Bagian Sinkronisasi">
            <button
              type="button"
              role="tab"
              aria-selected={subView === "drafts"}
              className="sync-subtab"
              onClick={() => setSubView("drafts")}
            >
              {draftsLabel}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "wallet"}
              className="sync-subtab"
              onClick={() => setSubView("wallet")}
            >
              Rekap Dompet &amp; Admin
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "settings"}
              className="sync-subtab"
              onClick={() => setSubView("settings")}
            >
              Sumber &amp; Skrip Gmail
            </button>
          </div>
        </div>
        {subView === "drafts" ? draftsPanel : subView === "wallet" ? walletPanel : settingsPanel}
      </div>
    );
  }

  return (
    <div className="page sync-page">
      <PageTabs
        label="Ruang kerja Sinkronisasi"
        heading={
          <PageHeading
            title="Sinkronisasi"
            description="Konfirmasi draft transaksi dari Gmail (Livin' Mandiri, wondr BNI, Shopee) dan rekap sisa dompet tunai."
          />
        }
        shared={migrationWarning}
        tabs={[
          { id: "drafts", label: draftsLabel, panel: draftsPanel },
          { id: "wallet", label: "Rekap Dompet & Admin", panel: walletPanel },
          { id: "settings", label: "Sumber & Skrip Gmail", panel: settingsPanel },
        ]}
      />
    </div>
  );
}
