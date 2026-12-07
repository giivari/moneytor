-- 027: Sinkronisasi email (Livin' Mandiri, BNI wondr, Shopee) & antrean draft terpisah dari ledger.
-- Raw email body, nomor telepon, alamat, dan nomor rekening penuh TIDAK disimpan.

CREATE TABLE sync_source_mappings (
  id uuid PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('mandiri_livin', 'bni_wondr', 'shopee')),
  account_hint text NOT NULL DEFAULT '' CHECK (length(account_hint) <= 16),
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, account_hint)
);

CREATE TABLE sync_drafts (
  id uuid PRIMARY KEY,
  external_key text NOT NULL UNIQUE CHECK (length(external_key) BETWEEN 1 AND 200),
  provider text NOT NULL CHECK (provider IN ('mandiri_livin', 'bni_wondr', 'shopee')),
  kind text NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'dismissed', 'merged')),
  occurred_at timestamptz NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  fee_minor bigint NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  currency_code text NOT NULL DEFAULT 'IDR' REFERENCES currencies(code) ON DELETE RESTRICT,
  merchant_name text NOT NULL CHECK (length(merchant_name) BETWEEN 1 AND 200),
  reference_code text CHECK (reference_code IS NULL OR length(reference_code) <= 120),
  account_hint text CHECK (account_hint IS NULL OR length(account_hint) <= 16),
  suggested_asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
  suggested_category_id uuid REFERENCES transaction_categories(id) ON DELETE SET NULL,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  enrichment_note text CHECK (enrichment_note IS NULL OR length(enrichment_note) <= 1000),
  merged_into_draft_id uuid REFERENCES sync_drafts(id) ON DELETE SET NULL,
  confirmed_activity_id uuid UNIQUE REFERENCES financial_activities(id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sync_draft_status_shape CHECK (
    (status = 'pending' AND resolved_at IS NULL AND confirmed_activity_id IS NULL AND merged_into_draft_id IS NULL)
    OR (status = 'confirmed' AND resolved_at IS NOT NULL AND confirmed_activity_id IS NOT NULL)
    OR (status = 'dismissed' AND resolved_at IS NOT NULL AND confirmed_activity_id IS NULL)
    OR (status = 'merged' AND resolved_at IS NOT NULL AND merged_into_draft_id IS NOT NULL AND confirmed_activity_id IS NULL)
  )
);

CREATE INDEX sync_drafts_status_occurred_idx ON sync_drafts(status, occurred_at DESC);
CREATE INDEX sync_drafts_merge_lookup_idx ON sync_drafts(status, provider, occurred_at DESC) WHERE status = 'pending';
