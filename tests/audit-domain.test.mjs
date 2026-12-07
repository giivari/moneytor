import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildAuditLogsCsv,
  sanitizeAuditMetadata,
  sanitizeAuditSummary,
  validateAuditQuery,
} from "../src/lib/audit/sanitizer.ts";

test("sanitizeAuditSummary redacts credentials/tokens, normalizes whitespace, and caps length", () => {
  const dirty = "   Mencatat    transaksi   postgres://user:secret@host/db Bearer abcdef123456   ";
  const clean = sanitizeAuditSummary(dirty);
  assert.doesNotMatch(clean, /secret|abcdef123456/);
  assert.match(clean, /postgres:\/\/\[REDACTED\]:\[REDACTED\]@host/);
  assert.match(clean, /Bearer \[REDACTED\]/);
  assert.equal(sanitizeAuditSummary("   "), "Aktivitas sistem");
  assert.equal(sanitizeAuditSummary("a".repeat(350)).length, 300);
});

test("sanitizeAuditMetadata strips raw email/content/credential fields and enforces size cap", () => {
  const clean = sanitizeAuditMetadata({
    kind: "expense",
    bodyText: "isi mentah email pribadi",
    contentBase64: "AAAA",
    phone: "08123456789",
    address: "Jl. Rahasia No. 1",
    token: "top-secret-token",
    authorization: "Bearer xyz",
    nested: {
      recoveryCode: "1234-5678",
      safeField: "ok",
    },
    extraLong: "x".repeat(500),
  });
  assert.equal("bodyText" in clean, false);
  assert.equal("contentBase64" in clean, false);
  assert.equal("phone" in clean, false);
  assert.equal("address" in clean, false);
  assert.equal(clean.token, "[REDACTED]");
  assert.equal(clean.authorization, "[REDACTED]");
  assert.deepEqual(clean.nested, { safeField: "ok" });
  assert.equal(clean.extraLong.length, 240);
});

test("validateAuditQuery accepts valid filter/cursor combinations and rejects invalid inputs", () => {
  const valid = validateAuditQuery({
    domain: "sync",
    actor: "sync_webhook",
    status: "success",
    search: "  wondr  ",
    direction: "asc",
    limit: 25,
    after: { at: "2026-12-07T03:00:00.123456+07:00", id: "11111111-1111-4111-8111-111111111111" },
  });
  assert.equal(valid.domain, "sync");
  assert.equal(valid.actor, "sync_webhook");
  assert.equal(valid.search, "wondr");
  assert.equal(valid.operator, ">");
  assert.equal(valid.limit, 25);

  assert.throws(() => validateAuditQuery({ domain: "invalid" }));
  assert.throws(() => validateAuditQuery({ actor: "hacker" }));
  assert.throws(() => validateAuditQuery({ limit: 500 }));
  assert.throws(() => validateAuditQuery({ after: { at: "bad-date", id: "11111111-1111-4111-8111-111111111111" } }));
  assert.throws(() => validateAuditQuery({ after: { at: "2026-12-07T03:00:00Z", id: "not-a-uuid" } }));
});

test("buildAuditLogsCsv neutralizes formula injection prefixes", () => {
  const csv = buildAuditLogsCsv([
    {
      id: "11111111-1111-4111-8111-111111111111",
      createdAt: "2026-12-07T03:45:00.000Z",
      cursorTime: "2026-12-07T03:45:00.000Z",
      domain: "transaction",
      action: "activity_post",
      actor: "owner",
      status: "success",
      summary: "=HYPERLINK(\"http://evil\",\"Klik\")",
      entityType: "financial_activity",
      entityId: "22222222-2222-4222-8222-222222222222",
      metadata: { kind: "expense" },
    },
  ]);
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /activity_post/);
});

test("migration 028 defines append-only trigger protecting activity_audit_logs", () => {
  const sql = fs.readFileSync(new URL("../db/migrations/028_activity_audit_log.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE activity_audit_logs/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON activity_audit_logs/);
  assert.match(sql, /Activity audit log is append-only/);
});

test("migration 029 backfills historical activity across core modules idempotently", () => {
  const sql = fs.readFileSync(new URL("../db/migrations/029_backfill_activity_audit_log.sql", import.meta.url), "utf8");
  for (const table of [
    "financial_activities",
    "assets",
    "asset_opening_corrections",
    "asset_class_changes",
    "investment_transactions",
    "import_batches",
    "sync_drafts",
    "security_events",
  ]) {
    assert.match(sql, new RegExp(`FROM ${table}\\b`));
  }
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
});
