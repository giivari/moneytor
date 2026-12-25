import { BodyTooLargeError, boundedText } from "@/lib/http/bounded-text";
import { publicMessage } from "@/lib/http/public-error";
import { NextRequest, NextResponse } from "next/server";
import { assertRequestOrigin } from "@/lib/auth/http";
import { currentOwnerSession } from "@/lib/auth/session";
import {
  commitWorkbookAccountMigration,
  exportDatasetFile,
  exportFullSnapshotJson,
  previewWorkbookAccountMigration,
  type ExportDatasetKind,
  type ExportFileFormat,
} from "@/lib/exports/service";
import { assertExportSize, ExportTooLargeError } from "@/lib/exports/size-limit";
import { recordAuditLog } from "@/lib/audit/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const noStoreHeaders = { "Cache-Control": "no-store" };
const validKinds = new Set<ExportDatasetKind>(["transactions", "assets", "investments", "planning"]);
const validFormats = new Set<ExportFileFormat>(["csv", "xlsx", "pdf"]);

function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: noStoreHeaders });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ operation: string }> }) {
  if (!(await currentOwnerSession())) {
    return json({ error: "Sesi berakhir." }, 401);
  }
  const { operation } = await params;
  if (operation !== "download") {
    return json({ error: "Operasi tidak tersedia." }, 404);
  }
  const kindParam = request.nextUrl.searchParams.get("type") ?? "transactions";
  const formatParam = (request.nextUrl.searchParams.get("format") ?? "csv").toLowerCase();

  try {
    if (kindParam === "snapshot") {
      const snapshot = await exportFullSnapshotJson();
      const body = JSON.stringify(snapshot.payload);
      assertExportSize(body, "Snapshot JSON");
      await recordAuditLog({
        domain: "export",
        action: "export_download",
        entityType: "snapshot",
        summary: "Mengunduh snapshot data (JSON)",
        metadata: { type: "snapshot", format: "json" },
      });
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${snapshot.fileName}"`,
        },
      });
    }
    if (!validKinds.has(kindParam as ExportDatasetKind)) {
      return json({ error: "Jenis data ekspor tidak dikenal." }, 400);
    }
    const fileFormat: ExportFileFormat = validFormats.has(formatParam as ExportFileFormat)
      ? (formatParam as ExportFileFormat)
      : "csv";
    const exported = await exportDatasetFile(kindParam as ExportDatasetKind, fileFormat);
    assertExportSize(exported.body, `Ekspor ${fileFormat.toUpperCase()}`);
    await recordAuditLog({
      domain: "export",
      action: "export_download",
      entityType: kindParam,
      summary: `Mengunduh laporan ${kindParam} (${fileFormat.toUpperCase()})`,
      metadata: { type: kindParam, format: fileFormat },
    });
    const payload = typeof exported.body === "string" ? exported.body : new Uint8Array(exported.body);
    return new NextResponse(payload, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.fileName}"`,
      },
    });
  } catch (error) {
    if (error instanceof ExportTooLargeError) return json({ error: error.message }, 413);
    return json({ error: publicMessage(error, "Gagal mengekspor data.") }, 500);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ operation: string }> }) {
  try {
    assertRequestOrigin(request);
    if (!(await currentOwnerSession())) {
      return json({ error: "Sesi berakhir." }, 401);
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Format permintaan tidak valid." }, 400);
    }
    let rawBody: string;
    try { rawBody = await boundedText(request, 10 * 1024 * 1024); }
    catch (error) {
      if (error instanceof BodyTooLargeError) return json({ error: "Ukuran file workbook terlalu besar." }, 413);
      throw error;
    }
    const body = JSON.parse(rawBody) as Record<string, unknown>;
    const { operation } = await params;

    if (operation === "migration-preview") {
      const preview = await previewWorkbookAccountMigration({
        fileName: typeof body.fileName === "string" ? body.fileName : "workbook.xlsx",
        contentBase64: typeof body.contentBase64 === "string" ? body.contentBase64 : "",
        sheetName: typeof body.sheetName === "string" && body.sheetName ? body.sheetName : undefined,
      });
      return json({ preview });
    }

    if (operation === "migration-commit") {
      const fileName = typeof body.fileName === "string" ? body.fileName : "workbook.xlsx";
      const selectedRowNumbers = Array.isArray(body.selectedRowNumbers)
        ? body.selectedRowNumbers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1)
        : [];
      const result = await commitWorkbookAccountMigration({
        fileName,
        contentBase64: typeof body.contentBase64 === "string" ? body.contentBase64 : "",
        sheetName: typeof body.sheetName === "string" && body.sheetName ? body.sheetName : undefined,
        selectedRowNumbers,
        openingEffectiveAt: typeof body.openingEffectiveAt === "string" ? body.openingEffectiveAt : undefined,
      });
      await recordAuditLog({
        domain: "export",
        action: "workbook_migration_commit",
        entityType: "workbook",
        summary: `Menjalankan migrasi saldo awal workbook (${selectedRowNumbers.length} akun)`,
        metadata: { fileName, selectedCount: selectedRowNumbers.length },
      });
      return json({ result });
    }

    return json({ error: "Operasi tidak tersedia." }, 404);
  } catch (error) {
    return json({ error: publicMessage(error, "Permintaan migrasi gagal diproses.") }, 400);
  }
}
