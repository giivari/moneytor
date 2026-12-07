-- 029: Mengisi (backfill) riwayat historis yang sudah ada di database ke activity_audit_logs secara idempoten.

-- 1. Transaksi keuangan (pemasukan, pengeluaran, transfer, utang, koreksi, void)
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:financial_activities:' || f.id::text)::uuid,
  f.created_at,
  'transaction',
  CASE
    WHEN f.status = 'voided' THEN 'activity_void'
    WHEN f.replaces_activity_id IS NOT NULL THEN 'activity_replace'
    ELSE 'activity_post'
  END,
  'owner',
  'success',
  left(
    CASE
      WHEN f.status = 'voided' THEN 'Transaksi dibatalkan (' || f.kind || ')'
      WHEN f.replaces_activity_id IS NOT NULL THEN 'Koreksi transaksi ' || f.kind
      ELSE 'Transaksi ' || f.kind
    END || CASE WHEN NULLIF(btrim(f.note), '') IS NOT NULL THEN ': ' || btrim(f.note) ELSE '' END,
    300
  ),
  'financial_activity',
  f.id::text,
  jsonb_build_object('kind', f.kind, 'status', f.status, 'occurredAt', f.occurred_at, 'backfilled', true)
FROM financial_activities f
ON CONFLICT (id) DO NOTHING;

-- 2. Pembuatan rekening & aset
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:assets:' || a.id::text)::uuid,
  a.created_at,
  'asset',
  'asset_create',
  'owner',
  'success',
  left('Rekening/aset dibuat: ' || btrim(a.display_name) || ' (' || a.asset_class || ')', 300),
  'asset',
  a.id::text,
  jsonb_build_object('currency', a.currency_code, 'assetClass', a.asset_class, 'backfilled', true)
FROM assets a
ON CONFLICT (id) DO NOTHING;

-- 3. Koreksi saldo awal rekening
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:asset_opening_corrections:' || c.id::text)::uuid,
  c.created_at,
  'asset',
  'asset_opening_correct',
  'owner',
  'success',
  'Koreksi saldo awal rekening',
  'asset',
  c.asset_id::text,
  jsonb_build_object('correctionId', c.id, 'backfilled', true)
FROM asset_opening_corrections c
ON CONFLICT (id) DO NOTHING;

-- 4. Perubahan kelas rekening
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:asset_class_changes:' || ch.id::text)::uuid,
  ch.created_at,
  'asset',
  'asset_class_change',
  'owner',
  'success',
  left('Mengubah kelas rekening (' || ch.previous_class || ' -> ' || ch.new_class || ')', 300),
  'asset',
  ch.asset_id::text,
  jsonb_build_object('previousClass', ch.previous_class, 'newClass', ch.new_class, 'backfilled', true)
FROM asset_class_changes ch
ON CONFLICT (id) DO NOTHING;

-- 5. Investasi: portofolio, instrumen, posisi awal, & transaksi
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:investment_portfolios:' || p.id::text)::uuid,
  p.created_at,
  'investment',
  'investment_portfolio_create',
  'owner',
  'success',
  left('Portofolio investasi dibuat: ' || btrim(p.display_name), 300),
  'investment',
  p.id::text,
  jsonb_build_object('currency', p.currency_code, 'backfilled', true)
FROM investment_portfolios p
ON CONFLICT (id) DO NOTHING;

INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:investment_instruments:' || i.id::text)::uuid,
  i.created_at,
  'investment',
  'investment_instrument_create',
  'owner',
  'success',
  left('Instrumen investasi dibuat: ' || btrim(i.display_name), 300),
  'investment',
  i.id::text,
  jsonb_build_object('currency', i.currency_code, 'backfilled', true)
FROM investment_instruments i
ON CONFLICT (id) DO NOTHING;

INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:investment_opening_positions:' || o.id::text)::uuid,
  o.created_at,
  'investment',
  'investment_opening',
  'owner',
  'success',
  'Mencatat posisi awal investasi',
  'investment',
  o.id::text,
  jsonb_build_object('currency', o.currency_code, 'backfilled', true)
FROM investment_opening_positions o
ON CONFLICT (id) DO NOTHING;

INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:investment_transactions:' || t.id::text)::uuid,
  t.created_at,
  'investment',
  CASE
    WHEN t.status = 'voided' THEN 'investment_void'
    WHEN t.replaces_id IS NOT NULL THEN 'investment_replace'
    ELSE 'investment_trade'
  END,
  'owner',
  'success',
  left(
    'Transaksi investasi ' || t.kind || CASE WHEN t.status <> 'posted' THEN ' (' || t.status || ')' ELSE '' END,
    300
  ),
  'investment',
  t.id::text,
  jsonb_build_object('kind', t.kind, 'status', t.status, 'currency', t.currency_code, 'backfilled', true)
FROM investment_transactions t
ON CONFLICT (id) DO NOTHING;

-- 6. Impor mutasi historis
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:import_batches:' || b.id::text)::uuid,
  b.created_at,
  'import',
  'import_commit',
  'owner',
  'success',
  left('Impor mutasi dari ' || btrim(b.file_name) || ' (' || b.imported_count || ' baris)', 300),
  'import_batch',
  b.id::text,
  jsonb_build_object('fileName', b.file_name, 'sourceFormat', b.source_format, 'importedCount', b.imported_count, 'backfilled', true)
FROM import_batches b
ON CONFLICT (id) DO NOTHING;

-- 7. Draft sinkronisasi email yang sudah masuk
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:sync_drafts:' || d.id::text)::uuid,
  d.created_at,
  'sync',
  CASE d.status
    WHEN 'confirmed' THEN 'sync_draft_confirm'
    WHEN 'dismissed' THEN 'sync_draft_dismiss'
    WHEN 'merged' THEN 'sync_draft_merged'
    ELSE 'sync_ingest'
  END,
  'sync_webhook',
  'success',
  left('Sinkronisasi ' || d.provider || ': ' || btrim(d.merchant_name) || ' (' || d.status || ')', 300),
  'sync_draft',
  d.id::text,
  jsonb_build_object('provider', d.provider, 'status', d.status, 'kind', d.kind, 'backfilled', true)
FROM sync_drafts d
ON CONFLICT (id) DO NOTHING;

-- 8. Riwayat peristiwa keamanan pemilik
INSERT INTO activity_audit_logs (id, created_at, domain, action, actor, status, summary, entity_type, entity_id, metadata)
SELECT
  md5('backfill:security_events:' || s.id::text)::uuid,
  s.created_at,
  'security',
  'security_' || s.event,
  'owner',
  'success',
  CASE s.event
    WHEN 'registered' THEN 'Mendaftarkan passkey pemilik'
    WHEN 'authenticated' THEN 'Masuk dengan passkey'
    WHEN 'recovered' THEN 'Memulihkan akses pemilik dengan kode pemulihan'
    WHEN 'revoked' THEN 'Mencabut passkey pemilik'
    WHEN 'logout' THEN 'Keluar dari sesi pemilik'
    WHEN 'recovery_regenerated' THEN 'Membuat ulang kode pemulihan darurat'
    WHEN 'sessions_revoked' THEN 'Mencabut sesi perangkat lain'
    ELSE left('Aktivitas keamanan: ' || s.event, 300)
  END,
  'security_event',
  s.id::text,
  jsonb_build_object('event', s.event, 'backfilled', true)
FROM security_events s
ON CONFLICT (id) DO NOTHING;
