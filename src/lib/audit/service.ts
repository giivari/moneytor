import "server-only";
import { randomUUID } from "node:crypto";
import { requireOwnerSession } from "@/lib/auth/session";
import { database } from "@/lib/db/pool";
import { tablesReady } from "@/lib/db/readiness";
import { temporalOrderSql } from "@/lib/list-order";
import { sanitizeAuditMetadata, sanitizeAuditSummary, validateAuditQuery } from "./sanitizer";
import type {
  AuditActor,
  AuditDomain,
  AuditLogEntry,
  AuditLogPage,
  AuditLogQuery,
  AuditLogSummaryStats,
  AuditStatus,
} from "./types";

export type RecordAuditInput = {
  domain: AuditDomain;
  action: string;
  actor?: AuditActor;
  status?: AuditStatus;
  summary: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

function sanitizeShortField(value: string | null | undefined, maxLen: number): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Persists a single append-only audit log entry.
 * Non-blocking: audit write errors (including unmigrated schema) are swallowed so primary operations never fail.
 */
export async function recordAuditLog(input: RecordAuditInput): Promise<void> {
  try {
    const pool = database();
    const ready = await tablesReady(pool, "activity_audit_logs");
    if (!ready) return;

    const action = sanitizeShortField(input.action, 80) ?? "unknown";
    const actor: AuditActor = input.actor ?? "owner";
    const status: AuditStatus = input.status ?? "success";
    const summary = sanitizeAuditSummary(input.summary);
    const entityType = sanitizeShortField(input.entityType, 60);
    const entityId = sanitizeShortField(input.entityId, 120);
    const metadata = sanitizeAuditMetadata(input.metadata);

    await pool.query(
      `INSERT INTO activity_audit_logs
         (id, domain, action, actor, status, summary, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        randomUUID(),
        input.domain,
        action,
        actor,
        status,
        summary,
        entityType,
        entityId,
        JSON.stringify(metadata),
      ],
    );
  } catch {
    // Non-blocking audit trail: never abort or degrade primary mutation outcomes.
  }
}

type AuditRow = {
  id: string;
  created_at: Date;
  cursor_time: string;
  domain: AuditDomain;
  action: string;
  actor: AuditActor;
  status: AuditStatus;
  summary: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
};

function mapAuditRow(row: AuditRow): AuditLogEntry {
  return {
    id: row.id,
    createdAt: row.created_at.toISOString(),
    cursorTime: row.cursor_time,
    domain: row.domain,
    action: row.action,
    actor: row.actor,
    status: row.status,
    summary: row.summary,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : {},
  };
}

/** Reads chronological audit log entries using keyset pagination; owner session required. */
export async function listAuditLogs(
  query: AuditLogQuery = {},
  options: { includeStats?: boolean } = {},
): Promise<AuditLogPage> {
  await requireOwnerSession();
  const q = validateAuditQuery(query);
  const pool = database();
  const ready = await tablesReady(pool, "activity_audit_logs");

  const emptyStats: AuditLogSummaryStats | undefined = options.includeStats
    ? { total: 0, last24Hours: 0, byDomain: {} }
    : undefined;

  if (!ready) {
    return { ready: false, items: [], next: null, stats: emptyStats };
  }

  const searchPattern = q.search ? `%${escapeSqlLike(q.search)}%` : null;

  const listPromise = pool.query<AuditRow>(
    `SELECT id, created_at, created_at::text AS cursor_time, domain, action, actor, status,
            summary, entity_type, entity_id, metadata
     FROM activity_audit_logs
     WHERE ($1::text IS NULL OR domain = $1)
       AND ($2::text IS NULL OR actor = $2)
       AND ($3::text IS NULL OR status = $3)
       AND ($4::text IS NULL OR (
         summary ILIKE $4 ESCAPE '\\'
         OR action ILIKE $4 ESCAPE '\\'
         OR COALESCE(entity_id, '') ILIKE $4 ESCAPE '\\'
         OR metadata::text ILIKE $4 ESCAPE '\\'
       ))
       AND ($5::timestamptz IS NULL OR (created_at, id) ${q.operator} ($5::timestamptz, $6::uuid))
     ORDER BY ${temporalOrderSql("created_at", "id", q.direction)}
     LIMIT $7`,
    [q.domain, q.actor, q.status, searchPattern, q.after?.at ?? null, q.after?.id ?? null, q.limit + 1],
  );

  const statsPromise = options.includeStats
    ? pool.query<{ domain: AuditDomain; total: string; last_24h: string }>(
        `SELECT domain,
                count(*)::text AS total,
                count(*) FILTER (WHERE created_at >= now() - interval '24 hours')::text AS last_24h
         FROM activity_audit_logs
         GROUP BY domain`,
      )
    : Promise.resolve(null);

  const [listResult, statsResult] = await Promise.all([listPromise, statsPromise]);
  const rows = listResult.rows.slice(0, q.limit).map(mapAuditRow);
  const last = rows.at(-1);
  const next = listResult.rows.length > q.limit && last ? { at: last.cursorTime, id: last.id } : null;

  let stats: AuditLogSummaryStats | undefined;
  if (statsResult) {
    const byDomain: Partial<Record<AuditDomain, number>> = {};
    let total = 0;
    let last24Hours = 0;
    for (const row of statsResult.rows) {
      const count = Number(row.total) || 0;
      byDomain[row.domain] = count;
      total += count;
      last24Hours += Number(row.last_24h) || 0;
    }
    stats = { total, last24Hours, byDomain };
  }

  return {
    ready: true,
    items: rows,
    next,
    ...(stats ? { stats } : {}),
  };
}
