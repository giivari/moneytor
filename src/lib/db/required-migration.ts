/** Migrasi terbaru yang dibutuhkan kode. /api/health melaporkan "incomplete" bila belum terpasang; tests/health-migration.test.mjs menjaga nilainya. */
export const REQUIRED_MIGRATION = "029_backfill_activity_audit_log.sql";
