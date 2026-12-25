"use client";

import { useRef, useState } from "react";
import { requestJson } from "@/lib/finance/client";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import type {
  ImportBatchSummary,
  ImportColumnMapping,
  ImportPreviewResult,
  StagedPreviewRow,
} from "@/lib/imports/types";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { PageHeader } from "../shared/layout/page-header";
import { useLeaveGuard } from "../shared/ui/use-leave-guard";
import { ImportHistoryList } from "./import-history-list";
import { ImportMappingPanel } from "./import-mapping-panel";
import {
  IMPORT_PAGE_SIZE,
  ImportPreviewTable,
  type ImportStatusFilter,
} from "./import-preview-table";
import { arrayBufferToBase64, ImportUploadCard } from "./import-upload-card";

type Props = {
  assets: FinanceAsset[];
  categories: CatalogRecord[];
  initialBatches: ImportBatchSummary[];
};

export function ImportWorkspace({ assets, categories, initialBatches }: Props) {
  const { notify, refresh, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();
  const [error, setError] = useState("");
  const [fileState, setFileState] = useState<{ fileName: string; contentBase64: string } | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [sheetName, setSheetName] = useState("");
  const [columnMapping, setColumnMapping] = useState<Partial<ImportColumnMapping>>({});
  const [accountMap, setAccountMap] = useState<Record<string, string>>({});
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [autoCreateCategories, setAutoCreateCategories] = useState(true);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [statusFilter, setStatusFilter] = useState<ImportStatusFilter>("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const [batches, setBatches] = useState<ImportBatchSummary[]>(initialBatches);
  // Pemetaan hanya bisa diubah setelah file dipilih, jadi file yang dipilih sudah mencakup keduanya.
  useLeaveGuard(fileState !== null, "Impor belum selesai. Pindah halaman? File dan pemetaan yang sudah Anda atur akan hilang.");
  const commitReplay = useRef<{ payload: string; key: string } | null>(null);

  function applyPreviewSelection(
    nextPreview: ImportPreviewResult,
    currentAccMap: Record<string, string>,
    currentCatMap: Record<string, string>,
    autoCreate: boolean,
  ) {
    setPreview(nextPreview);
    setSheetName(nextPreview.selectedSheet ?? "");
    setColumnMapping(nextPreview.columnMapping);
    const nextAccMap: Record<string, string> = {};
    for (const acc of nextPreview.uniqueAccounts) {
      nextAccMap[acc.rawName] = currentAccMap[acc.rawName] ?? acc.suggestedAssetId ?? "";
    }
    setAccountMap(nextAccMap);
    const nextCatMap: Record<string, string> = {};
    for (const cat of nextPreview.uniqueCategories) {
      const key = `${cat.kind}:${cat.rawName}`;
      nextCatMap[key] = currentCatMap[key] ?? cat.suggestedCategoryId ?? (autoCreate ? "__create__" : "");
    }
    setCategoryMap(nextCatMap);
    const defaults = new Set<number>();
    for (const row of nextPreview.rows) {
      if (row.defaultSelected) defaults.add(row.rowNumber);
    }
    setSelectedRows(defaults);
  }

  async function runPreview(
    targetFile: { fileName: string; contentBase64: string },
    overrides?: {
      sheetName?: string;
      columnMapping?: Partial<ImportColumnMapping>;
      accountMap?: Record<string, string>;
      categoryMap?: Record<string, string>;
      autoCreateCategories?: boolean;
    },
  ) {
    if (!begin()) return;
    setError("");
    const effectiveAccMap = overrides?.accountMap ?? accountMap;
    const effectiveCatMap = overrides?.categoryMap ?? categoryMap;
    const effectiveAutoCreate = overrides?.autoCreateCategories ?? autoCreateCategories;
    try {
      const response = await requestJson<{ preview: ImportPreviewResult }>("/api/imports/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: targetFile.fileName,
          contentBase64: targetFile.contentBase64,
          sheetName: overrides?.sheetName !== undefined ? overrides.sheetName : (sheetName || undefined),
          columnMapping: overrides?.columnMapping ?? columnMapping,
          accountMap: effectiveAccMap,
          categoryMap: effectiveCatMap,
          autoCreateCategories: effectiveAutoCreate,
        }),
        cache: "no-store",
      });
      applyPreviewSelection(response.preview, effectiveAccMap, effectiveCatMap, effectiveAutoCreate);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memuat pratinjau file impor.");
    } finally {
      finish();
    }
  }

  async function onFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const buffer = await file.arrayBuffer();
      const contentBase64 = arrayBufferToBase64(buffer);
      const nextFile = { fileName: file.name, contentBase64 };
      setFileState(nextFile);
      setSheetName("");
      setColumnMapping({});
      setAccountMap({});
      setCategoryMap({});
      setPage(1);
      await runPreview(nextFile, {
        sheetName: "",
        columnMapping: {},
        accountMap: {},
        categoryMap: {},
        autoCreateCategories,
      });
    } catch {
      setError("File tidak dapat dibaca.");
    }
  }

  function updateAccountMapping(rawName: string, assetId: string) {
    const nextAccMap = { ...accountMap, [rawName]: assetId };
    setAccountMap(nextAccMap);
    if (fileState) {
      void runPreview(fileState, { accountMap: nextAccMap });
    }
  }

  function mapAllUnmappedAccounts(assetId: string) {
    if (!preview || !assetId) return;
    const nextAccMap = { ...accountMap };
    for (const acc of preview.uniqueAccounts) {
      if (!nextAccMap[acc.rawName]) {
        nextAccMap[acc.rawName] = assetId;
      }
    }
    setAccountMap(nextAccMap);
    if (fileState) {
      void runPreview(fileState, { accountMap: nextAccMap });
    }
  }

  function updateCategoryMapping(key: string, value: string) {
    const nextCatMap = { ...categoryMap, [key]: value };
    setCategoryMap(nextCatMap);
    if (fileState) {
      void runPreview(fileState, { categoryMap: nextCatMap });
    }
  }

  function updateAutoCreateCategories(checked: boolean) {
    setAutoCreateCategories(checked);
    if (fileState) {
      void runPreview(fileState, { autoCreateCategories: checked });
    }
  }

  function updateColumnMapping(fieldKey: keyof ImportColumnMapping, value: string) {
    const nextColMap = { ...columnMapping, [fieldKey]: value };
    setColumnMapping(nextColMap);
    if (fileState) {
      void runPreview(fileState, { columnMapping: nextColMap });
    }
  }

  function toggleRow(row: StagedPreviewRow, checked: boolean) {
    if (row.status === "invalid" || row.status === "skipped_status") return;
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (checked) next.add(row.rowNumber);
      else next.delete(row.rowNumber);
      return next;
    });
  }

  const visibleRows = (preview?.rows ?? []).filter((row) => {
    if (statusFilter === "ready" && row.status !== "ready") return false;
    if (statusFilter === "duplicate" && row.status !== "duplicate") return false;
    if (statusFilter === "invalid" && row.status !== "invalid" && row.status !== "skipped_status") return false;
    if (startDate && row.occurredDay && row.occurredDay < startDate) return false;
    if (endDate && row.occurredDay && row.occurredDay > endDate) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / IMPORT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = visibleRows.slice((safePage - 1) * IMPORT_PAGE_SIZE, safePage * IMPORT_PAGE_SIZE);

  function selectAllVisibleReady() {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      for (const row of visibleRows) {
        if (row.status === "ready") next.add(row.rowNumber);
      }
      return next;
    });
  }

  function clearVisibleSelection() {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      for (const row of visibleRows) {
        next.delete(row.rowNumber);
      }
      return next;
    });
  }

  async function commitSelected() {
    if (!fileState || !preview || !begin()) return;
    setError("");
    try {
      const selectedRowNumbers = [...selectedRows].filter((num) => {
        const row = preview.rows.find((r) => r.rowNumber === num);
        if (!row) return false;
        if (startDate && row.occurredDay && row.occurredDay < startDate) return false;
        if (endDate && row.occurredDay && row.occurredDay > endDate) return false;
        return row.status === "ready" || row.status === "duplicate";
      });
      if (selectedRowNumbers.length === 0) {
        throw new Error("Pilih setidaknya satu baris transaksi yang valid untuk diimpor.");
      }
      const bodyPayload = {
        fileName: fileState.fileName,
        contentBase64: fileState.contentBase64,
        sheetName: sheetName || undefined,
        columnMapping,
        accountMap,
        categoryMap,
        autoCreateCategories,
        selectedRowNumbers,
      };
      const serialized = JSON.stringify(bodyPayload);
      if (commitReplay.current?.payload !== serialized) {
        commitReplay.current = { payload: serialized, key: crypto.randomUUID() };
      }
      const response = await requestJson<{
        result: { batchId: string; importedCount: number; skippedCount: number; createdCategoriesCount: number };
      }>("/api/imports/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bodyPayload, idempotencyKey: commitReplay.current.key }),
        cache: "no-store",
      });
      // The import is already committed; a failing history reload must not be reported as a failed import.
      await requestJson<{ batches: ImportBatchSummary[] }>("/api/imports/history", { cache: "no-store" })
        .then((historyRes) => setBatches(historyRes.batches))
        .catch(() => undefined);
      refresh();
      notify(`${response.result.importedCount} transaksi berhasil diimpor (${response.result.skippedCount} dilewati).`);
      setPreview(null);
      setFileState(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impor gagal disimpan.");
    } finally {
      finish();
    }
  }

  const defaultCurrency = assets[0]?.currency ?? "IDR";
  const defaultExponent = assets[0]?.exponent ?? 0;
  const activeSelectedCount = preview
    ? preview.rows.filter((r) => {
        if (!selectedRows.has(r.rowNumber)) return false;
        if (startDate && r.occurredDay && r.occurredDay < startDate) return false;
        if (endDate && r.occurredDay && r.occurredDay > endDate) return false;
        return r.status === "ready" || r.status === "duplicate";
      }).length
    : 0;

  const unmappedAccountsCount = preview
    ? preview.uniqueAccounts.filter((acc) => !accountMap[acc.rawName]).length
    : 0;

  return (
    <div className="page import-page">
      <PageHeader
        quiet={preview !== null}
        title="Impor"
        summary={
          <>
            <span>CSV / Excel</span>
            <span aria-hidden="true">|</span>
            <span>
              Riwayat batch: <strong>{batches.length}</strong>
            </span>
          </>
        }
      />

      {error && (
        <p className="finance-error" role="alert">
          {error}
        </p>
      )}

      <ImportUploadCard
        preview={preview}
        sheetName={sheetName}
        disabled={pending || refreshing}
        onFileSelected={(e) => void onFileSelected(e)}
        onSheetChange={(nextSheet) => {
          setSheetName(nextSheet);
          setPage(1);
          if (fileState) void runPreview(fileState, { sheetName: nextSheet, columnMapping: {} });
        }}
      />

      {preview && fileState && (
        <>
          <ImportMappingPanel
            preview={preview}
            assets={assets}
            categories={categories}
            accountMap={accountMap}
            categoryMap={categoryMap}
            columnMapping={columnMapping}
            autoCreateCategories={autoCreateCategories}
            unmappedAccountsCount={unmappedAccountsCount}
            disabled={pending || refreshing}
            onUpdateAccountMapping={updateAccountMapping}
            onMapAllUnmappedAccounts={mapAllUnmappedAccounts}
            onUpdateCategoryMapping={updateCategoryMapping}
            onUpdateAutoCreateCategories={updateAutoCreateCategories}
            onUpdateColumnMapping={updateColumnMapping}
          />

          <ImportPreviewTable
            preview={preview}
            visibleRows={visibleRows}
            pagedRows={pagedRows}
            selectedRows={selectedRows}
            statusFilter={statusFilter}
            startDate={startDate}
            endDate={endDate}
            safePage={safePage}
            totalPages={totalPages}
            activeSelectedCount={activeSelectedCount}
            defaultCurrency={defaultCurrency}
            defaultExponent={defaultExponent}
            pending={pending}
            refreshing={refreshing}
            onStatusFilterChange={(value) => {
              setStatusFilter(value);
              setPage(1);
            }}
            onStartDateChange={(value) => {
              setStartDate(value);
              setPage(1);
            }}
            onEndDateChange={(value) => {
              setEndDate(value);
              setPage(1);
            }}
            onSelectAllVisibleReady={selectAllVisibleReady}
            onClearVisibleSelection={clearVisibleSelection}
            onToggleRow={toggleRow}
            onCommitSelected={() => void commitSelected()}
            onPreviousPage={() => setPage((p) => Math.max(1, p - 1))}
            onNextPage={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        </>
      )}

      <ImportHistoryList batches={batches} />
    </div>
  );
}
