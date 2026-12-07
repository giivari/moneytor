-- 030: Sumber sinkronisasi fleksibel (preset & domain kustom), pantauan per rekening, dan status aktif/nonaktif.

ALTER TABLE sync_source_mappings
  DROP CONSTRAINT IF EXISTS sync_source_mappings_provider_check,
  DROP CONSTRAINT IF EXISTS sync_source_mappings_provider_account_hint_key;

ALTER TABLE sync_source_mappings
  ADD COLUMN IF NOT EXISTS sender_domain text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE sync_source_mappings
  ADD CONSTRAINT sync_source_mappings_provider_check
    CHECK (provider IN ('mandiri_livin', 'bni_wondr', 'shopee', 'custom')),
  ADD CONSTRAINT sync_source_mappings_sender_domain_check
    CHECK (length(sender_domain) <= 120),
  ADD CONSTRAINT sync_source_mappings_label_check
    CHECK (label IS NULL OR length(btrim(label)) BETWEEN 1 AND 80),
  ADD CONSTRAINT sync_source_mappings_custom_domain_shape
    CHECK ((provider = 'custom' AND length(btrim(sender_domain)) >= 3) OR (provider <> 'custom')),
  ADD CONSTRAINT sync_source_mappings_unique_source
    UNIQUE (provider, sender_domain, account_hint);

CREATE INDEX IF NOT EXISTS sync_source_mappings_asset_idx
  ON sync_source_mappings (asset_id);

ALTER TABLE sync_drafts
  DROP CONSTRAINT IF EXISTS sync_drafts_provider_check;

ALTER TABLE sync_drafts
  ADD COLUMN IF NOT EXISTS sender_domain text CHECK (sender_domain IS NULL OR length(sender_domain) <= 120),
  ADD CONSTRAINT sync_drafts_provider_check
    CHECK (provider IN ('mandiri_livin', 'bni_wondr', 'shopee', 'custom'));
