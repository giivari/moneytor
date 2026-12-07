import { NextRequest, NextResponse } from "next/server";
import { currentOwnerSession } from "@/lib/auth/session";
import { validateAuditQuery } from "@/lib/audit/sanitizer";
import { listAuditLogs } from "@/lib/audit/service";
import type { AuditLogQuery } from "@/lib/audit/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers });
}

export async function GET(request: NextRequest) {
  if (!(await currentOwnerSession())) {
    return reply({ error: "Sesi berakhir" }, 401);
  }

  const params = request.nextUrl.searchParams;
  let query: AuditLogQuery;
  try {
    const rawAfter = params.get("after");
    if (rawAfter && rawAfter.length > 200) {
      throw new Error("Cursor too long");
    }
    const rawLimit = params.get("limit");
    const limit = rawLimit ? Number(rawLimit) : 50;
    query = {
      domain: (params.get("domain") || undefined) as AuditLogQuery["domain"],
      actor: (params.get("actor") || undefined) as AuditLogQuery["actor"],
      status: (params.get("status") || undefined) as AuditLogQuery["status"],
      search: params.get("q") || undefined,
      direction: (params.get("direction") || undefined) as AuditLogQuery["direction"],
      after: rawAfter ? (JSON.parse(rawAfter) as AuditLogQuery["after"]) : undefined,
      limit,
    };
    validateAuditQuery(query);
  } catch {
    return reply({ error: "Filter log aktivitas tidak valid" }, 400);
  }

  try {
    const includeStats = params.get("stats") === "true";
    return reply(await listAuditLogs(query, { includeStats }));
  } catch {
    return reply({ error: "Log aktivitas belum dapat dimuat" }, 500);
  }
}
