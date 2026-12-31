import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { database, inDatabaseTransaction } from "../db/pool.ts";
import { tablesReady } from "../db/readiness.ts";
import { deviceName } from "./device.ts";
import { hashToken, validToken, sessionIsValid, randomToken, recoveryCodes, recoveryHash, SESSION_SECONDS } from "./primitives.ts";

export type OwnerSession = { tokenHash: string; credentialId: string; createdAt: Date; /** Layar terkunci: hanya boleh dibuka, bukan dipakai membaca data. */ locked: boolean; /** Null: perangkatnya belum dicatat. Tidak ada sebelum migrasi 033. */ device?: string | null };
export class AuthFailure extends Error {}
export function deny(): never { throw new AuthFailure("Access denied"); }

// Serializes owner initialization, credential changes, recovery and session creation.
export async function ownerTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return inDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('moneta_owner_security'))");
    return work(client);
  });
}
export async function ownerState() {
  return ownerTransaction(async (client) => {
    await client.query("INSERT INTO app_owner_state(singleton, webauthn_user_id) VALUES(true,$1) ON CONFLICT DO NOTHING", [randomBytes(32)]);
    return (await client.query<{ initialized_at: Date | null; webauthn_user_id: Buffer }>("SELECT initialized_at, webauthn_user_id FROM app_owner_state WHERE singleton")).rows[0];
  });
}
export async function resolveSession(token: string | undefined): Promise<OwnerSession | null> {
  if (!validToken(token)) return null;
  const tokenHash = hashToken(token);
  const locks = await tablesReady(database(), "owner_session_locks");
  const result = await database().query<{
    locked: boolean; device?: string | null; credential_id: string; created_at: Date; expires_at: Date; last_seen_at: Date;
    revoked_at: Date | null; credential_revoked_at: Date | null;
  }>(`SELECT s.*, c.revoked_at AS credential_revoked_at,
      ${locks ? "EXISTS (SELECT 1 FROM owner_session_locks l WHERE l.token_hash=s.token_hash AND l.locked_at IS NOT NULL)" : "false"} AS locked FROM owner_sessions s
      JOIN webauthn_credentials c ON c.id=s.credential_id
      WHERE s.token_hash=$1 AND EXISTS (SELECT 1 FROM app_owner_state WHERE initialized_at IS NOT NULL)`, [tokenHash]);
  const row = result.rows[0];
  if (!row || !sessionIsValid(row)) return null;
  // Avoid disk write on every page navigation if last_seen_at was updated within the last 5 minutes.
  const ageMs = Date.now() - new Date(row.last_seen_at).getTime();
  if (ageMs < 5 * 60 * 1000) {
    return { tokenHash, credentialId: row.credential_id, createdAt: row.created_at, locked: row.locked, device: row.device };
  }
  const touched = await database().query(`UPDATE owner_sessions SET last_seen_at=now()
    WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()
    AND last_seen_at>now()-interval '24 hours'
    AND EXISTS (SELECT 1 FROM webauthn_credentials c WHERE c.id=owner_sessions.credential_id AND c.revoked_at IS NULL)
    RETURNING token_hash`, [tokenHash]);
  return touched.rowCount ? { tokenHash, credentialId: row.credential_id, createdAt: row.created_at, locked: row.locked, device: row.device } : null;
}
/** Mencatat nama perangkat sekali per sesi. Hanya pelengkap: kegagalannya tidak boleh menggagalkan login atau halaman. */
export async function rememberDevice(tokenHash: string, userAgent: string | null) {
  const device = deviceName(userAgent);
  if (!device) return;
  try { await database().query("UPDATE owner_sessions SET device=$2 WHERE token_hash=$1 AND device IS NULL", [tokenHash, device]); } catch { /* tetap "tidak dikenal" */ }
}
export async function assertSession(client: PoolClient, session: OwnerSession, fresh = false) {
  const result = await client.query(`SELECT s.token_hash FROM owner_sessions s JOIN webauthn_credentials c ON c.id=s.credential_id
    WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND c.revoked_at IS NULL AND s.expires_at>now()
    AND s.last_seen_at>now()-interval '24 hours' AND (NOT $2::boolean OR s.created_at>now()-interval '10 minutes')`, [session.tokenHash, fresh]);
  if (!result.rowCount) deny();
}
export async function createSession(client: PoolClient, credentialId: string): Promise<string> {
  const token = randomToken();
  await client.query(`INSERT INTO owner_sessions(token_hash,credential_id,expires_at) VALUES($1,$2,now()+$3*interval '1 second')`, [hashToken(token), credentialId, SESSION_SECONDS]);
  return token;
}
export async function replaceRecoveryCodes(client: PoolClient): Promise<string[]> {
  const codes = recoveryCodes();
  await client.query("DELETE FROM recovery_codes");
  await client.query("DELETE FROM recovery_grants");
  for (const code of codes) await client.query("INSERT INTO recovery_codes(code_hash) VALUES($1)", [recoveryHash(code)]);
  return codes;
}
export async function event(client: PoolClient, name: string) {
  await client.query("INSERT INTO security_events(event) VALUES($1)", [name]);
}
export type RateKind = "bootstrap" | "login" | "recovery" | "security";
const WINDOW = "interval '15 minutes'";
// Batas kegagalan per klien dalam 15 menit; sesi aktif dihitung semua permintaannya di bucket terpisah.
const FAILURE_LIMIT: Record<RateKind, number> = { bootstrap: 10, login: 20, recovery: 10, security: 20 };
const SESSION_LIMIT = 120;
// Permintaan challenge login tanpa sesi: semuanya dihitung, di bucket terpisah dari jatah kegagalan login.
const CHALLENGE_LIMIT = 60;

async function dailySalt(): Promise<Buffer> {
  await database().query("INSERT INTO auth_rate_salts(day,salt) VALUES((now() AT TIME ZONE 'UTC')::date,$1) ON CONFLICT DO NOTHING", [randomBytes(32)]);
  const result = await database().query<{ salt: Buffer }>("SELECT salt FROM auth_rate_salts WHERE day=(now() AT TIME ZONE 'UTC')::date");
  return result.rows[0].salt;
}
function clientAddress(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
}
/** Bucket klien: HMAC(IP) dengan garam harian; IP mentah tidak pernah disimpan atau di-log. */
export async function clientBucket(kind: RateKind, headers: Headers, scope?: "challenge"): Promise<string> {
  const subject = scope ? `${scope}|${clientAddress(headers)}` : clientAddress(headers);
  const digest = createHmac("sha256", await dailySalt()).update(subject).digest("hex").slice(0, 32);
  return `${kind}:${digest}`;
}
export function sessionBucket(session: OwnerSession): string {
  return `session:${createHash("sha256").update(session.tokenHash).digest("hex").slice(0, 32)}`;
}
async function currentAttempts(bucket: string): Promise<number> {
  const result = await database().query<{ attempts: number }>(`SELECT attempts FROM auth_rate_limits WHERE bucket=$1 AND window_start>=now()-${WINDOW}`, [bucket]);
  return result.rows[0]?.attempts ?? 0;
}
async function addAttempt(bucket: string): Promise<number> {
  const result = await database().query<{ attempts: number }>(`INSERT INTO auth_rate_limits(bucket,window_start,attempts) VALUES($1,now(),1)
    ON CONFLICT(bucket) DO UPDATE SET
    attempts=CASE WHEN auth_rate_limits.window_start<now()-${WINDOW} THEN 1 ELSE auth_rate_limits.attempts+1 END,
    window_start=CASE WHEN auth_rate_limits.window_start<now()-${WINDOW} THEN now() ELSE auth_rate_limits.window_start END
    RETURNING attempts`, [bucket]);
  return result.rows[0].attempts;
}
/** Menolak bila bucket klien sudah melewati batas kegagalan; tidak menambah hitungan. */
export async function assertFailureBudget(bucket: string, kind: RateKind) {
  if (await currentAttempts(bucket) >= FAILURE_LIMIT[kind]) deny();
}
export async function recordFailure(bucket: string) { await addAttempt(bucket); }
export async function clearAttempts(bucket: string) { await database().query("DELETE FROM auth_rate_limits WHERE bucket=$1", [bucket]); }
/** Setiap challenge menulis baris DB, jadi permintaan yang berhasil pun dihitung dan dibatasi per klien. */
export async function consumeChallengeBudget(headers: Headers) {
  if (await addAttempt(await clientBucket("login", headers, "challenge")) > CHALLENGE_LIMIT) deny();
}
/** Sesi aktif: setiap permintaan dihitung di bucket sesi, terpisah dari bucket klien tak terautentikasi. */
export async function consumeSessionBudget(session: OwnerSession) {
  if (await addAttempt(sessionBucket(session)) > SESSION_LIMIT) deny();
}
/** Retensi berbatas; dipanggil pada login/pemulihan yang berhasil, bukan di setiap percobaan. */
export async function pruneAuthData() {
  await database().query("DELETE FROM auth_challenges WHERE expires_at<now()");
  await database().query("DELETE FROM recovery_grants WHERE expires_at<now()");
  await database().query("DELETE FROM owner_sessions WHERE expires_at<now()-interval '7 days'");
  await database().query("DELETE FROM security_events WHERE created_at<now()-interval '90 days'");
  await database().query(`DELETE FROM auth_rate_limits WHERE window_start<now()-interval '1 day'`);
  await database().query("DELETE FROM auth_rate_salts WHERE day<(now() AT TIME ZONE 'UTC')::date - 1");
}
export async function consumeChallenge(binding: string | undefined, purpose: string) {
  if (!validToken(binding)) deny();
  // Committed BEFORE verification: failed proofs cannot replay a challenge.
  const result = await database().query<{ challenge: string; session_hash: string | null; recovery_hash: string | null }>(
    "DELETE FROM auth_challenges WHERE binding_hash=$1 AND purpose=$2 AND expires_at>now() RETURNING challenge,session_hash,recovery_hash",
    [hashToken(binding), purpose]);
  if (!result.rowCount) deny();
  return result.rows[0];
}

export async function discardChallenge(binding: string | undefined, purpose: string): Promise<void> {
  if (!validToken(binding) || !["bootstrap", "login", "register", "recover"].includes(purpose)) deny();
  await database().query("DELETE FROM auth_challenges WHERE binding_hash=$1 AND purpose=$2", [hashToken(binding), purpose]);
}
