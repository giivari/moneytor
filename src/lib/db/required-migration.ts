/** Migrasi terbaru yang dibutuhkan kode. /api/health melaporkan "incomplete" bila belum terpasang; tests/health-migration.test.mjs menjaga nilainya. */
export const REQUIRED_MIGRATION = "031_non_routine_activities.sql";
