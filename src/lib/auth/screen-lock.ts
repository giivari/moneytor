import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "../db/pool.ts";
import { tablesReady } from "../db/readiness.ts";
import { assertSession, deny, ownerTransaction, type OwnerSession } from "./store.ts";

/** PIN salah sebanyak ini membuat sesi hanya bisa dibuka dengan passkey. */
export const PIN_ATTEMPTS = 5;
/** Sama dengan perubahan keamanan lain: sesi yang baru masuk dengan passkey tidak perlu PIN lama. */
const FRESH_MS = 10 * 60 * 1000;
export type ScreenLockState = { ready: boolean; hasPin: boolean };
/** `pin`: salah, sisa percobaannya disebut. `passkey`: PIN tidak lagi diterima di sesi ini. `current`: PIN lama wajib diisi. `no-pin`: belum dibuat. */
export type ScreenLockResult = { ok: true } | { ok: false; reason: "pin"; remaining: number } | { ok: false; reason: "passkey" | "current" | "no-pin" };

export function assertPin(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9]{6}$/.test(value)) deny();
  return value;
}
function pinHash(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(pin, salt, 32, (error, key) => (error ? reject(error) : resolve(key))));
}
const locksReady = () => tablesReady(database(), "owner_screen_pin", "owner_session_locks");

/** Untuk tombol dan halaman Setelan. Sebelum migrasi 032 terpasang, fiturnya tidak ditawarkan. */
export async function readScreenLock(): Promise<ScreenLockState> {
  if (!await locksReady()) return { ready: false, hasPin: false };
  return { ready: true, hasPin: Boolean((await database().query("SELECT 1 FROM owner_screen_pin")).rowCount) };
}
export function isFreshSession(session: OwnerSession, now = Date.now()): boolean {
  return now - session.createdAt.getTime() < FRESH_MS;
}

async function lockTransaction<T>(session: OwnerSession, work: (client: PoolClient) => Promise<T>): Promise<T> {
  if (!await locksReady()) deny();
  return ownerTransaction(async (client) => { await assertSession(client, session); return work(client); });
}
const hasPin = async (client: PoolClient) => Boolean((await client.query("SELECT 1 FROM owner_screen_pin")).rowCount);

/** Jumlah salah disimpan di transaksi yang sama, jadi permintaan serentak tidak menambah jatah percobaan. */
async function checkPin(client: PoolClient, session: OwnerSession, pin: string): Promise<ScreenLockResult> {
  const failed = (await client.query<{ failed_attempts: number }>("SELECT failed_attempts FROM owner_session_locks WHERE token_hash=$1", [session.tokenHash])).rows[0]?.failed_attempts ?? 0;
  const stored = (await client.query<{ pin_salt: Buffer; pin_hash: Buffer }>("SELECT pin_salt,pin_hash FROM owner_screen_pin")).rows[0];
  if (failed >= PIN_ATTEMPTS || !stored) return { ok: false, reason: "passkey" };
  if (timingSafeEqual(await pinHash(pin, stored.pin_salt), stored.pin_hash)) return { ok: true };
  await client.query(`INSERT INTO owner_session_locks(token_hash,failed_attempts) VALUES($1,1)
    ON CONFLICT(token_hash) DO UPDATE SET failed_attempts=owner_session_locks.failed_attempts+1`, [session.tokenHash]);
  const remaining = PIN_ATTEMPTS - failed - 1;
  return remaining ? { ok: false, reason: "pin", remaining } : { ok: false, reason: "passkey" };
}
const clearLock = (client: PoolClient, session: OwnerSession) => client.query("DELETE FROM owner_session_locks WHERE token_hash=$1", [session.tokenHash]);

export function lockScreen(session: OwnerSession): Promise<ScreenLockResult> {
  return lockTransaction(session, async (client) => {
    if (!await hasPin(client)) return { ok: false, reason: "no-pin" };
    await client.query(`INSERT INTO owner_session_locks(token_hash,locked_at) VALUES($1,now())
      ON CONFLICT(token_hash) DO UPDATE SET locked_at=COALESCE(owner_session_locks.locked_at,now())`, [session.tokenHash]);
    return { ok: true };
  });
}
export function unlockScreen(session: OwnerSession, pin: string): Promise<ScreenLockResult> {
  return lockTransaction(session, async (client) => {
    const result = await checkPin(client, session, pin);
    if (result.ok) await clearLock(client, session);
    return result;
  });
}
/** Mengganti atau menghapus PIN perlu PIN lama, kecuali sesinya baru saja masuk dengan passkey. */
async function authorizeChange(client: PoolClient, session: OwnerSession, current: string | undefined): Promise<ScreenLockResult> {
  if (isFreshSession(session) || !await hasPin(client)) return { ok: true };
  return current === undefined ? { ok: false, reason: "current" } : checkPin(client, session, current);
}
export function savePin(session: OwnerSession, pin: string, current?: string): Promise<ScreenLockResult> {
  return lockTransaction(session, async (client) => {
    const allowed = await authorizeChange(client, session, current);
    if (!allowed.ok) return allowed;
    const salt = randomBytes(16);
    await client.query(`INSERT INTO owner_screen_pin(singleton,pin_salt,pin_hash) VALUES(true,$1,$2)
      ON CONFLICT(singleton) DO UPDATE SET pin_salt=$1,pin_hash=$2,updated_at=now()`, [salt, await pinHash(pin, salt)]);
    await clearLock(client, session);
    return allowed;
  });
}
export function deletePin(session: OwnerSession, current?: string): Promise<ScreenLockResult> {
  return lockTransaction(session, async (client) => {
    const allowed = await authorizeChange(client, session, current);
    if (!allowed.ok) return allowed;
    await client.query("DELETE FROM owner_screen_pin");
    await clearLock(client, session);
    return allowed;
  });
}
