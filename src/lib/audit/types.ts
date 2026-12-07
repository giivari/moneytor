export const AUDIT_DOMAINS = [
  "transaction",
  "asset",
  "catalog",
  "investment",
  "planning",
  "automation",
  "sync",
  "import",
  "export",
  "security",
] as const;

export type AuditDomain = (typeof AUDIT_DOMAINS)[number];

export const AUDIT_ACTORS = ["owner", "sync_webhook", "cron", "system"] as const;
export type AuditActor = (typeof AUDIT_ACTORS)[number];

export const AUDIT_STATUSES = ["success", "failure"] as const;
export type AuditStatus = (typeof AUDIT_STATUSES)[number];

export const AUDIT_DOMAIN_LABELS: Record<AuditDomain, string> = {
  transaction: "Transaksi",
  asset: "Rekening & Aset",
  catalog: "Katalog",
  investment: "Investasi",
  planning: "Perencanaan",
  automation: "Otomatisasi",
  sync: "Sinkronisasi",
  import: "Impor",
  export: "Ekspor",
  security: "Keamanan",
};

export type AuditTone = "blue" | "teal" | "violet" | "amber" | "cyan" | "coral";

export const AUDIT_DOMAIN_TONES: Record<AuditDomain, AuditTone> = {
  transaction: "blue",
  asset: "teal",
  catalog: "cyan",
  investment: "violet",
  planning: "amber",
  automation: "blue",
  sync: "teal",
  import: "cyan",
  export: "violet",
  security: "coral",
};

export const AUDIT_ACTOR_LABELS: Record<AuditActor, string> = {
  owner: "Pemilik",
  sync_webhook: "Webhook Gmail",
  cron: "Cron Terjadwal",
  system: "Sistem",
};

export type AuditLogCursor = {
  at: string;
  id: string;
};

export type AuditLogQuery = {
  domain?: AuditDomain;
  actor?: AuditActor;
  status?: AuditStatus;
  search?: string;
  direction?: "asc" | "desc";
  after?: AuditLogCursor;
  limit?: number;
};

export type AuditLogEntry = {
  id: string;
  createdAt: string;
  cursorTime: string;
  domain: AuditDomain;
  action: string;
  actor: AuditActor;
  status: AuditStatus;
  summary: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
};

export type AuditLogSummaryStats = {
  total: number;
  last24Hours: number;
  byDomain: Partial<Record<AuditDomain, number>>;
};

export type AuditLogPage = {
  ready: boolean;
  items: AuditLogEntry[];
  next: AuditLogCursor | null;
  stats?: AuditLogSummaryStats;
};
