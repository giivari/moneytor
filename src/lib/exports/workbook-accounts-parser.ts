import { parseImportMinorAmount, parseXlsxBuffer } from "../imports/parser.ts";
import { resolveProviderMark } from "../domain/provider-marks.ts";

export type StagedWorkbookAccount = {
  rowNumber: number;
  displayName: string;
  rawBucket: string;
  rawType: string;
  rawRole: string;
  openingAmountMinor: string;
  currency: string;
  assetTypeSystemKey: "bank_account" | "e_wallet" | "physical_cash" | "investment_account";
  assetGroupSystemKey: "liquid" | "reserve" | "investment";
  normallyLiquid: boolean;
  normallySpendable: boolean;
  inferredProviderName: string | null;
  note: string;
  alreadyExists: boolean;
  existingAssetId: string | null;
  defaultSelected: boolean;
};

export type WorkbookAccountMigrationPreview = {
  fileName: string;
  sheetName: string;
  accounts: StagedWorkbookAccount[];
  summary: {
    totalDetected: number;
    newAccountsCount: number;
    existingAccountsCount: number;
  };
};

function normalizeName(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function parseOpeningMinorOrZero(raw: string): string | null {
  const trimmed = raw.trim().replace(/^(?:Rp|IDR|USD|\$)\s*/i, "").trim();
  if (!trimmed || /^0+(?:[.,]0+)?$/.test(trimmed)) return "0";
  return parseImportMinorAmount(raw, 0);
}

export function parseWorkbookAccountsSheet(
  buffer: Buffer,
  existingAssets: readonly { id: string; displayName: string; currency: string }[] = [],
  requestedSheet?: string,
): WorkbookAccountMigrationPreview & { availableSheets: string[] } {
  const prelim = parseXlsxBuffer(buffer);
  const targetSheet =
    requestedSheet && prelim.sheets.includes(requestedSheet)
      ? requestedSheet
      : prelim.sheets.find((s) => /^(accounts|akun|rekening|aset|assets)$/i.test(s.trim())) ?? prelim.sheets[0];
  const table = parseXlsxBuffer(buffer, targetSheet);

  // Locate header row containing "Account" / "Akun" / "Nama Aset"
  let headerIdx = -1;
  const colMap = {
    account: "A",
    bucket: "B",
    type: "C",
    role: "D",
    opening: "E",
    note: "H",
  };

  for (let i = 0; i < Math.min(table.rows.length, 15); i++) {
    const cells = table.rows[i].cells;
    let foundAccount = "";
    let foundOpening = "";
    for (const [col, val] of Object.entries(cells)) {
      const cleaned = val.trim();
      if (/^(account|akun|rekening|nama\s*aset|asset)$/i.test(cleaned)) foundAccount = col;
      if (/^(opening\s*balance|saldo\s*awal)/i.test(cleaned)) foundOpening = col;
    }
    if (foundAccount) {
      headerIdx = i;
      colMap.account = foundAccount;
      if (foundOpening) colMap.opening = foundOpening;
      for (const [col, val] of Object.entries(cells)) {
        const cleaned = val.trim();
        if (/^(bucket|grup|group|alokasi)$/i.test(cleaned)) colMap.bucket = col;
        else if (/^(type|jenis|tipe)$/i.test(cleaned)) colMap.type = col;
        else if (/^(role|peran|fungsi)$/i.test(cleaned)) colMap.role = col;
        else if (/^(note|catatan|deskripsi|keterangan)$/i.test(cleaned)) colMap.note = col;
      }
      break;
    }
  }

  const existingByNorm = new Map<string, { id: string; displayName: string }>();
  for (const asset of existingAssets) {
    existingByNorm.set(normalizeName(asset.displayName), asset);
  }

  const startIndex = headerIdx >= 0 ? headerIdx + 1 : 0;
  const accounts: StagedWorkbookAccount[] = [];

  for (let i = startIndex; i < table.rows.length; i++) {
    const row = table.rows[i];
    const rawName = (row.cells[colMap.account] ?? "").trim();
    if (!rawName) continue;
    // Stop if we hit a secondary section header in the sheet (e.g. "BANK INTEREST CONTROL", "TOTAL", etc.)
    if (/^(bank\s+interest|total|ringkasan|summary|catatan|notes)\b/i.test(rawName)) {
      break;
    }
    const rawBucket = (row.cells[colMap.bucket] ?? "").trim();
    const rawType = (row.cells[colMap.type] ?? "").trim();
    const rawRole = (row.cells[colMap.role] ?? "").trim();
    const rawOpening = (row.cells[colMap.opening] ?? "0").trim();
    const rawNote = (row.cells[colMap.note] ?? "").trim();

    // Require at least a bucket, type, or numeric opening balance so prose rows are ignored
    const parsedOpening = parseOpeningMinorOrZero(rawOpening || "0");
    if (!rawBucket && !rawType && parsedOpening === null) continue;

    const openingAmountMinor = parsedOpening ?? "0";
    const bucketLower = rawBucket.toLowerCase();
    const typeLower = rawType.toLowerCase();
    const nameLower = rawName.toLowerCase();

    let assetGroupSystemKey: StagedWorkbookAccount["assetGroupSystemKey"] = "liquid";
    let normallyLiquid = true;
    let normallySpendable = true;

    if (/emergency|darurat|reserve|cadangan/i.test(bucketLower) || /reserve|cadangan/i.test(rawRole)) {
      assetGroupSystemKey = "reserve";
      normallyLiquid = true;
      normallySpendable = false;
    } else if (/invest/i.test(bucketLower) || /invest/i.test(rawRole) || /^(rdpu|sbn|gold|emas|equity|saham|reksa|obligasi|crypto)$/i.test(typeLower)) {
      assetGroupSystemKey = "investment";
      normallyLiquid = false;
      normallySpendable = false;
    }

    let assetTypeSystemKey: StagedWorkbookAccount["assetTypeSystemKey"] = "bank_account";
    if (assetGroupSystemKey === "investment" || /^(rdpu|sbn|gold|emas|equity|saham|reksa|obligasi|investment)$/i.test(typeLower)) {
      assetTypeSystemKey = "investment_account";
    } else if (/e[\s-]*money|flazz|gopay|ovo|dana|shopeepay|linkaja|wallet|dompet\s*digital/i.test(`${nameLower} ${typeLower}`)) {
      assetTypeSystemKey = /cash\s*wallet/i.test(nameLower) ? "physical_cash" : "e_wallet";
    } else if (/^(cash|tunai|kas)$/i.test(typeLower) || /\bcash\b/i.test(nameLower)) {
      assetTypeSystemKey = "physical_cash";
    } else {
      assetTypeSystemKey = "bank_account";
    }

    const mark = resolveProviderMark(null, rawName);
    const existing = existingByNorm.get(normalizeName(rawName)) ?? null;

    accounts.push({
      rowNumber: row.rowNumber,
      displayName: rawName.slice(0, 120),
      rawBucket,
      rawType,
      rawRole,
      openingAmountMinor,
      currency: "IDR",
      assetTypeSystemKey,
      assetGroupSystemKey,
      normallyLiquid,
      normallySpendable,
      inferredProviderName: mark.inferredProviderName,
      note: rawNote.slice(0, 1000),
      alreadyExists: Boolean(existing),
      existingAssetId: existing?.id ?? null,
      defaultSelected: !existing,
    });
  }

  const existingAccountsCount = accounts.filter((a) => a.alreadyExists).length;
  return {
    fileName: "workbook.xlsx",
    sheetName: targetSheet ?? "Accounts",
    availableSheets: prelim.sheets,
    accounts,
    summary: {
      totalDetected: accounts.length,
      newAccountsCount: accounts.length - existingAccountsCount,
      existingAccountsCount,
    },
  };
}
