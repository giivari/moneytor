import { isSortDirection, type SortDirection } from "../list-order.ts";
import { redactSensitiveData, redactSensitiveText } from "../ops/observability.ts";
import {
  AUDIT_ACTORS,
  AUDIT_DOMAINS,
  AUDIT_STATUSES,
  type AuditActor,
  type AuditDomain,
  type AuditLogCursor,
  type AuditLogEntry,
  type AuditLogQuery,
  type AuditStatus,
} from "./types.ts";

const EXTRA_FORBIDDEN_KEY_PATTERN =
  /body[_-]?text|body[_-]?html|raw[_-]?email|content[_-]?base64|phone|address|telepon|alamat|challenge|public[_-]?key|signature|passkey|recovery[_-]?code/i;

const TIMESTAMP_CURSOR_PATTERN =
  /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

function truncateString(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, Math.max(0, maxLen - 1))}…` : text;
}

function cleanMetadataValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") {
    return truncateString(redactSensitiveText(value.trim()), 240);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 12)
      .map((item) => cleanMetadataValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (Object.keys(out).length >= 20) break;
      if (EXTRA_FORBIDDEN_KEY_PATTERN.test(key)) continue;
      const cleaned = cleanMetadataValue(entry, depth + 1);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return truncateString(String(value), 240);
}

/** Sanitizes audit summary text, collapsing whitespace, redacting credentials, and capping at 300 chars. */
export function sanitizeAuditSummary(summary: string): string {
  const collapsed = redactSensitiveText(summary).replace(/\s+/g, " ").trim();
  if (!collapsed) return "Aktivitas sistem";
  return truncateString(collapsed, 300);
}

/** Sanitizes audit metadata object: strips forbidden fields, redacts secrets, limits keys and serialized bytes (<= 4096). */
export function sanitizeAuditMetadata(raw?: Record<string, unknown>): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const redacted = redactSensitiveData(raw);
  if (!redacted || typeof redacted !== "object" || Array.isArray(redacted)) return {};
  const cleaned = cleanMetadataValue(redacted);
  if (!cleaned || typeof cleaned !== "object" || Array.isArray(cleaned)) return {};

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(cleaned as Record<string, unknown>)) {
    if (key.length > 64) continue;
    const candidate = { ...out, [key]: value };
    try {
      if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= 4096) {
        out[key] = value;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return out;
}

export type NormalizedAuditQuery = {
  domain: AuditDomain | null;
  actor: AuditActor | null;
  status: AuditStatus | null;
  search: string | null;
  direction: SortDirection;
  operator: "<" | ">";
  after: AuditLogCursor | null;
  limit: number;
};

/** Validates and normalizes filter/pagination inputs for activity audit reads. */
export function validateAuditQuery(input: AuditLogQuery = {}): NormalizedAuditQuery {
  const direction: SortDirection = input.direction ?? "desc";
  if (!isSortDirection(direction)) {
    throw new Error("Invalid audit sort direction");
  }

  const domain = input.domain ?? null;
  if (domain !== null && !(AUDIT_DOMAINS as readonly string[]).includes(domain)) {
    throw new Error("Invalid audit domain");
  }

  const actor = input.actor ?? null;
  if (actor !== null && !(AUDIT_ACTORS as readonly string[]).includes(actor)) {
    throw new Error("Invalid audit actor");
  }

  const status = input.status ?? null;
  if (status !== null && !(AUDIT_STATUSES as readonly string[]).includes(status)) {
    throw new Error("Invalid audit status");
  }

  const rawSearch = typeof input.search === "string" ? input.search.trim() : "";
  if (rawSearch.length > 120) {
    throw new Error("Audit search query too long");
  }
  const search = rawSearch || null;

  let after: AuditLogCursor | null = null;
  if (input.after) {
    if (
      typeof input.after.at !== "string" ||
      typeof input.after.id !== "string" ||
      !TIMESTAMP_CURSOR_PATTERN.test(input.after.at) ||
      !Number.isFinite(Date.parse(input.after.at)) ||
      !UUID_PATTERN.test(input.after.id)
    ) {
      throw new Error("Invalid audit cursor boundary");
    }
    after = { at: input.after.at, id: input.after.id };
  }

  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Invalid audit read limit");
  }

  return {
    domain,
    actor,
    status,
    search,
    direction,
    operator: direction === "desc" ? "<" : ">",
    after,
    limit,
  };
}

/** Neutralizes formula-injection prefixes before serializing into CSV cells. */
export function neutralizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Serializes audit log rows into formula-safe CSV text. */
export function buildAuditLogsCsv(items: readonly AuditLogEntry[]): string {
  const header = "Waktu (UTC),Domain,Aksi,Aktor,Status,Ringkasan,Entitas,ID Entitas,Metadata\n";
  const rows = items.map((item) => {
    const metaJson = Object.keys(item.metadata ?? {}).length ? JSON.stringify(item.metadata) : "";
    return [
      neutralizeCsvCell(item.createdAt),
      neutralizeCsvCell(item.domain),
      neutralizeCsvCell(item.action),
      neutralizeCsvCell(item.actor),
      neutralizeCsvCell(item.status),
      neutralizeCsvCell(item.summary),
      neutralizeCsvCell(item.entityType ?? ""),
      neutralizeCsvCell(item.entityId ?? ""),
      neutralizeCsvCell(metaJson),
    ].join(",");
  });
  return header + rows.join("\n");
}
