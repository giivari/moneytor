-- 028: Log aktivitas global lintas modul (append-only, tanpa penyimpanan secret/body mentah email).

CREATE TABLE activity_audit_logs (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  domain text NOT NULL CHECK (
    domain IN (
      'transaction',
      'asset',
      'catalog',
      'investment',
      'planning',
      'automation',
      'sync',
      'import',
      'export',
      'security'
    )
  ),
  action text NOT NULL CHECK (length(btrim(action)) BETWEEN 1 AND 80),
  actor text NOT NULL DEFAULT 'owner' CHECK (actor IN ('owner', 'sync_webhook', 'cron', 'system')),
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failure')),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 300),
  entity_type text CHECK (entity_type IS NULL OR length(btrim(entity_type)) BETWEEN 1 AND 60),
  entity_id text CHECK (entity_id IS NULL OR length(btrim(entity_id)) BETWEEN 1 AND 120),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE FUNCTION protect_activity_audit_logs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Activity audit log is append-only';
END;
$$;

CREATE TRIGGER activity_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON activity_audit_logs
  FOR EACH ROW EXECUTE FUNCTION protect_activity_audit_logs();

CREATE INDEX activity_audit_logs_time_idx ON activity_audit_logs (created_at DESC, id DESC);
CREATE INDEX activity_audit_logs_domain_time_idx ON activity_audit_logs (domain, created_at DESC, id DESC);
CREATE INDEX activity_audit_logs_actor_time_idx ON activity_audit_logs (actor, created_at DESC, id DESC);
