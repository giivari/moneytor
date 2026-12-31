import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, randomBytes } from "node:crypto";
import pg from "pg";
import { registerHooks } from "node:module";
import { resolveSource } from "./source-resolver.mjs";

// Explicit opt-in. Never infer that an arbitrary DATABASE_URL is a test database.
const enabled = process.env.MONETA_AUTH_DB_TEST === "moneta_p2_verify";
test("P2 disposable PostgreSQL auth lifecycle and constraints", { skip: !enabled }, async (t) => {
  const target = new URL(process.env.DATABASE_URL);
  assert.equal(target.hostname, "127.0.0.1"); assert.equal(target.port, process.env.MONEYTOR_DB_TEST_PORT ?? "55433"); assert.equal(target.pathname, "/moneta_p2_verify");
  const admin = new pg.Client({ connectionString: target.toString() }); await admin.connect();
  assert.equal((await admin.query("SELECT current_database() AS name")).rows[0].name, "moneta_p2_verify");
  const schema = `p2_test_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.query(`SET search_path TO ${schema}`);
  await admin.query(await readFile(new URL("../db/migrations/003_owner_security.sql", import.meta.url), "utf8"));
  await admin.query(await readFile(new URL("../db/migrations/022_auth_rate_limit_scope.sql", import.meta.url), "utf8"));
  await admin.query(await readFile(new URL("../db/migrations/032_screen_lock.sql", import.meta.url), "utf8"));
  await admin.query(await readFile(new URL("../db/migrations/033_session_devices.sql", import.meta.url), "utf8"));
  target.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = target.toString();
  process.env.MONETA_ORIGIN = "http://localhost:3000"; process.env.MONETA_RP_ID = "localhost";
  process.env.NODE_ENV = "test"; process.env.MONETA_BOOTSTRAP_SECRET = randomBytes(32).toString("base64url");
  let browserToken;
  // Only the framework request-cookie API is mocked. DB, services and WebAuthn library are real.
  globalThis.__monetaTestCookies = () => ({ get: () => browserToken ? { value: browserToken } : undefined });
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "next/headers") return { url: "data:text/javascript,export async function cookies(){return globalThis.__monetaTestCookies()}", shortCircuit: true };
      if (specifier === "next/navigation") return { url: "data:text/javascript,export function redirect(path){throw new Error('REDIRECT '+path)}", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      return next(resolveSource(specifier, context) ?? specifier, context);
    },
  });
  const store = await import("../src/lib/auth/store.ts");
  const service = await import("../src/lib/auth/service.ts");
  const crypto = await import("../src/lib/auth/primitives.ts");
  const { database } = await import("../src/lib/db/pool.ts");
  const { requireOwnerSession } = await import("../src/lib/auth/session.ts");
  const { assertRequestOrigin, boundedBody } = await import("../src/lib/auth/http.ts");
  try {
    await t.test("bootstrap secret, grant scope, initial registration challenge", async () => {
      await assert.rejects(service.bootstrap("wrong"));
      const strongSecret = process.env.MONETA_BOOTSTRAP_SECRET;
      process.env.MONETA_BOOTSTRAP_SECRET = "s".repeat(31);
      await assert.rejects(service.bootstrap("s".repeat(31)), "a matching but short secret must not open enrollment");
      process.env.MONETA_BOOTSTRAP_SECRET = strongSecret;
      const grant = await service.bootstrap(process.env.MONETA_BOOTSTRAP_SECRET);
      const options = await service.registrationOptions(null, grant);
      assert.equal(options.purpose, "bootstrap"); assert.equal(options.options.authenticatorSelection.userVerification, "required");
      const result = await admin.query("SELECT token_hash,purpose FROM recovery_grants");
      assert.equal(result.rows[0].token_hash, crypto.hashToken(grant)); assert.notEqual(result.rows[0].token_hash, grant);
      assert.equal(result.rows[0].purpose, "bootstrap");
    });
    await admin.query("INSERT INTO webauthn_credentials(id,public_key,sign_counter,device_type,backed_up,label) VALUES('synthetic-one',$1,0,'singleDevice',false,'Synthetic one'),('synthetic-two',$1,0,'singleDevice',false,'Synthetic two')", [Buffer.from([1])]);
    await admin.query("UPDATE app_owner_state SET initialized_at=now() WHERE singleton");
    await t.test("bootstrap permanently closes, including previous grants", async () => {
      await assert.rejects(service.bootstrap(process.env.MONETA_BOOTSTRAP_SECRET));
      await assert.rejects(admin.query("UPDATE app_owner_state SET initialized_at=NULL"), /permanent/);
      await assert.rejects(admin.query("DELETE FROM app_owner_state"), /permanent/);
    });
    await t.test("session storage, owner access, expiration, idle and revocation", async () => {
      browserToken = await store.ownerTransaction(client => store.createSession(client, "synthetic-one"));
      const hash = crypto.hashToken(browserToken);
      assert.equal((await admin.query("SELECT token_hash FROM owner_sessions WHERE token_hash=$1", [hash])).rows[0].token_hash, hash);
      assert.equal((await requireOwnerSession()).credentialId, "synthetic-one");
      await admin.query("UPDATE owner_sessions SET created_at=now()-interval '8 days',last_seen_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE token_hash=$1", [hash]);
      assert.equal(await store.resolveSession(browserToken), null);
      await admin.query("UPDATE owner_sessions SET expires_at=now()+interval '1 day' WHERE token_hash=$1", [hash]);
      assert.equal(await store.resolveSession(browserToken), null);
      await admin.query("UPDATE owner_sessions SET last_seen_at=now(),revoked_at=now() WHERE token_hash=$1", [hash]);
      assert.equal(await store.resolveSession(browserToken), null);
      await assert.rejects(requireOwnerSession(), /REDIRECT \/unlock/);
      browserToken = undefined;
      await assert.rejects(requireOwnerSession(), /REDIRECT \/unlock/);
      const { listCatalog } = await import("../src/lib/repositories/catalogs.ts");
      await assert.rejects(listCatalog("providers"), /REDIRECT \/unlock/);
    });
    await t.test("challenge binding, operation, expiry and atomic one-time consumption", async () => {
      const first = await service.authenticationOptions();
      await assert.rejects(store.consumeChallenge(crypto.randomToken(), "login"));
      await assert.rejects(store.consumeChallenge(first.binding, "register"));
      const races = await Promise.allSettled([store.consumeChallenge(first.binding, "login"), store.consumeChallenge(first.binding, "login")]);
      assert.equal(races.filter(result => result.status === "fulfilled").length, 1);
      const expired = await service.authenticationOptions();
      await admin.query("UPDATE auth_challenges SET created_at=now()-interval '10 minutes',expires_at=now()-interval '1 second' WHERE binding_hash=$1", [crypto.hashToken(expired.binding)]);
      await assert.rejects(store.consumeChallenge(expired.binding, "login"));
      const cancelled = await service.authenticationOptions();
      await store.discardChallenge(cancelled.binding, "login");
      await assert.rejects(store.consumeChallenge(cancelled.binding, "login"));
    });
    await t.test("failed verifier burns the challenge", async () => {
      const options = await service.authenticationOptions();
      await assert.rejects(service.authenticate({ id: "synthetic-one" }, options.binding, null));
      await assert.rejects(store.consumeChallenge(options.binding, "login"));
    });
    let session;
    await t.test("recovery is single use, scoped, hashed, and regeneration invalidates prior codes", async () => {
      browserToken = await store.ownerTransaction(client => store.createSession(client, "synthetic-one"));
      session = await store.resolveSession(browserToken);
      const { codes } = await service.securityAction("recovery-codes", session);
      assert.equal((await admin.query("SELECT count(*) FROM recovery_codes")).rows[0].count, "8");
      assert.equal((await admin.query("SELECT count(*) FROM recovery_codes WHERE code_hash=$1", [codes[0]])).rows[0].count, "0");
      const outcomes = await Promise.allSettled([service.recover(codes[0]), service.recover(codes[0])]);
      assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
      const grant = outcomes.find(result => result.status === "fulfilled").value;
      assert.equal(await store.resolveSession(grant), null);
      assert.equal((await service.registrationOptions(null, grant)).purpose, "recover");
      await service.securityAction("recovery-codes", session);
      await assert.rejects(service.recover(codes[1]));
      await assert.rejects(service.registrationOptions(null, grant));
    });
    await t.test("credential revocation blocks sessions and future authentication, last key protected", async () => {
      const otherToken = await store.ownerTransaction(client => store.createSession(client, "synthetic-two"));
      await service.securityAction("revoke", session, "synthetic-two");
      assert.equal(await store.resolveSession(otherToken), null);
      const options = await service.authenticationOptions();
      await assert.rejects(service.authenticate({ id: "synthetic-two" }, options.binding, null));
      await assert.rejects(service.securityAction("revoke", session, "synthetic-one"));
    });
    await t.test("fresh authentication required for security changes; logout revokes", async () => {
      await admin.query("UPDATE owner_sessions SET created_at=now()-interval '11 minutes' WHERE token_hash=$1", [session.tokenHash]);
      await assert.rejects(service.securityAction("recovery-codes", session));
      await service.securityAction("logout", session);
      assert.equal(await store.resolveSession(browserToken), null);
    });
    await t.test("rate limit counts only failures per client bucket and keeps the active session separate", async () => {
      const attacker = await store.clientBucket("recovery", new Headers({ "x-forwarded-for": "203.0.113.9" }));
      const owner = await store.clientBucket("recovery", new Headers({ "x-forwarded-for": "198.51.100.4" }));
      assert.notEqual(attacker, owner);
      assert.match(attacker, /^recovery:[0-9a-f]{32}$/);
      assert.equal((await admin.query("SELECT count(*)::int AS n FROM auth_rate_salts")).rows[0].n, 1);
      for (let i = 0; i < 10; i++) { await store.assertFailureBudget(attacker, "recovery"); await store.recordFailure(attacker); }
      await assert.rejects(store.assertFailureBudget(attacker, "recovery"));
      await store.assertFailureBudget(owner, "recovery");
      assert.equal((await admin.query("SELECT attempts FROM auth_rate_limits WHERE bucket=$1", [attacker])).rows[0].attempts, 10);
      assert.equal((await admin.query("SELECT count(*)::int AS n FROM auth_rate_limits WHERE bucket LIKE '%203.0.113.9%'")).rows[0].n, 0);
      await store.clearAttempts(attacker);
      await store.assertFailureBudget(attacker, "recovery");
      await store.consumeSessionBudget(session);
      assert.match(store.sessionBucket(session), /^session:[0-9a-f]{32}$/);
    });
    await t.test("login challenges are limited per client without spending the failure budget", async () => {
      const { NextRequest } = await import("next/server.js");
      const { POST } = await import("../src/app/api/auth/[operation]/route.ts");
      browserToken = undefined;
      const call = (ip) => POST(new NextRequest("http://localhost:3000/api/auth/login-options", {
        method: "POST", body: "{}",
        headers: { origin: "http://localhost:3000", "content-type": "application/json", "x-forwarded-for": ip },
      }), { params: Promise.resolve({ operation: "login-options" }) });
      await admin.query("DELETE FROM auth_challenges");
      await admin.query("INSERT INTO auth_challenges(binding_hash,challenge,purpose,created_at,expires_at) VALUES($1,'stale','login',now()-interval '2 hours',now()-interval '1 hour')", ["a".repeat(64)]);
      for (let i = 0; i < 60; i++) assert.equal((await call("203.0.113.50")).status, 200);
      for (let i = 0; i < 25; i++) assert.equal((await call("203.0.113.50")).status, 400);
      assert.equal((await admin.query("SELECT count(*)::int AS n FROM auth_challenges")).rows[0].n, 60, "denied calls add no rows and the stale row is gone");
      const failures = await store.clientBucket("login", new Headers({ "x-forwarded-for": "203.0.113.50" }));
      assert.equal((await admin.query("SELECT 1 FROM auth_rate_limits WHERE bucket=$1", [failures])).rowCount, 0);
      assert.equal((await call("198.51.100.50")).status, 200);
    });
    await t.test("screen lock: PIN is hashed, a locked session reads nothing, five wrong tries leave only the passkey", async () => {
      const { NextRequest } = await import("next/server.js");
      const { POST } = await import("../src/app/api/auth/[operation]/route.ts");
      const { currentOwnerSession } = await import("../src/lib/auth/session.ts");
      const call = async (operation, body = {}) => {
        const response = await POST(new NextRequest(`http://localhost:3000/api/auth/${operation}`, { method: "POST", body: JSON.stringify(body),
          headers: { origin: "http://localhost:3000", "content-type": "application/json", "x-forwarded-for": "198.51.100.77" } }), { params: Promise.resolve({ operation }) });
        return response.status === 200 ? response.json() : response.status;
      };
      const login = async () => { browserToken = await store.ownerTransaction((client) => store.createSession(client, "synthetic-one")); return browserToken; };
      const age = () => admin.query("UPDATE owner_sessions SET created_at=now()-interval '11 minutes' WHERE token_hash=$1", [crypto.hashToken(browserToken)]);
      browserToken = undefined;
      assert.equal(await call("screen-lock"), 400, "tanpa sesi ditolak");
      const first = await login();
      assert.deepEqual(await call("screen-lock"), { ok: false, reason: "no-pin" });
      for (const pin of ["12345", "1234567", "12a456", 123456, undefined]) assert.equal(await call("screen-pin-save", { pin }), 400);
      assert.deepEqual(await call("screen-pin-save", { pin: "123456" }), { ok: true });
      const stored = (await admin.query("SELECT pin_salt,pin_hash FROM owner_screen_pin")).rows[0];
      assert.equal(stored.pin_hash.length, 32); assert.ok(!stored.pin_hash.toString().includes("123456"));

      assert.deepEqual(await call("screen-lock"), { ok: true });
      assert.equal(await currentOwnerSession(), null, "semua API memakai fungsi ini dan menjawab 401");
      await assert.rejects(requireOwnerSession(), /REDIRECT \/lock/);
      for (const operation of ["overview", "screen-pin-save", "screen-pin-delete", "recovery-codes", "revoke-sessions", "register-options"]) assert.equal(await call(operation, { pin: "000000" }), 400, operation);
      const second = await login();
      assert.ok(await currentOwnerSession(), "browser lain tidak ikut terkunci");
      browserToken = first;
      assert.deepEqual(await call("screen-unlock", { pin: "111111" }), { ok: false, reason: "pin", remaining: 4 });
      assert.deepEqual(await call("screen-lock"), { ok: true }, "mengunci lagi tidak mengembalikan jatah");
      assert.deepEqual(await call("screen-unlock", { pin: "111111" }), { ok: false, reason: "pin", remaining: 3 });
      assert.deepEqual(await call("screen-unlock", { pin: "123456" }), { ok: true });
      assert.ok(await currentOwnerSession());

      await call("screen-lock");
      const tries = await Promise.all(Array.from({ length: 8 }, () => call("screen-unlock", { pin: "222222" })));
      assert.equal(tries.filter((reply) => reply.reason === "pin").length, 4, "permintaan serentak tetap berbagi lima percobaan");
      assert.deepEqual(await call("screen-unlock", { pin: "123456" }), { ok: false, reason: "passkey" });
      assert.equal(await currentOwnerSession(), null);
      assert.ok((await call("login-options")).options, "passkey tetap bisa dipakai selama terkunci");

      browserToken = second; await age();
      assert.deepEqual(await call("screen-pin-save", { pin: "654321" }), { ok: false, reason: "current" });
      assert.deepEqual(await call("screen-pin-save", { pin: "654321", current: "000000" }), { ok: false, reason: "pin", remaining: 4 });
      assert.deepEqual(await call("screen-pin-save", { pin: "654321", current: "123456" }), { ok: true });
      assert.deepEqual(await call("screen-pin-delete"), { ok: false, reason: "current" });
      assert.deepEqual(await call("screen-pin-delete", { current: "654321" }), { ok: true });
      assert.equal((await admin.query("SELECT 1 FROM owner_screen_pin")).rowCount, 0);
      await admin.query("DELETE FROM owner_sessions WHERE token_hash=$1", [crypto.hashToken(first)]);
      assert.equal((await admin.query("SELECT 1 FROM owner_session_locks")).rowCount, 0, "status kunci ikut terhapus bersama sesinya");
    });
    await t.test("device list: live sessions only, no hashes, and one device can be signed out", async () => {
      await admin.query("DELETE FROM owner_sessions");
      const add = () => store.ownerTransaction((client) => store.createSession(client, "synthetic-one"));
      const [laptop, phone, tablet, idle, expired] = [await add(), await add(), await add(), await add(), await add()];
      const set = (token, change) => admin.query(`UPDATE owner_sessions SET ${change} WHERE token_hash=$1`, [crypto.hashToken(token)]);
      await store.rememberDevice(crypto.hashToken(laptop), "Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36");
      await store.rememberDevice(crypto.hashToken(laptop), "Mozilla/5.0 (Android 14) Firefox/145.0");
      await store.rememberDevice(crypto.hashToken(phone), "Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0 Mobile Safari/537.36");
      await set(phone, "created_at=now()-interval '3 days',last_seen_at=now()-interval '2 hours'");
      await set(tablet, "created_at=now()-interval '3 days',last_seen_at=now()-interval '3 hours'");
      await set(idle, "created_at=now()-interval '3 days',last_seen_at=now()-interval '25 hours'");
      await set(expired, "created_at=now()-interval '8 days',expires_at=now()-interval '1 minute'");
      await admin.query("INSERT INTO owner_session_locks(token_hash,locked_at) VALUES($1,now())", [crypto.hashToken(phone)]);
      const here = await store.resolveSession(laptop);
      const { sessions } = await service.securityOverview(here);
      assert.deepEqual(sessions.map(({ device, idleMinutes, locked, current }) => [device, idleMinutes, locked, current]),
        [["Chrome · Windows", 0, false, true], ["Chrome · Android", 120, true, false], [null, 180, false, false]]);
      assert.doesNotMatch(JSON.stringify(sessions), /[0-9a-f]{64}/, "hash token tidak dikirim ke browser");
      await assert.rejects(service.securityAction("revoke-session", here, sessions[0].id), "sesi sendiri lewat logout");
      for (const id of [undefined, "bukan-uuid", randomUUID()]) await assert.rejects(service.securityAction("revoke-session", here, id));
      await service.securityAction("revoke-session", here, sessions[1].id);
      assert.equal(await store.resolveSession(phone), null); assert.ok(await store.resolveSession(tablet)); assert.ok(await store.resolveSession(laptop));
      await set(laptop, "created_at=now()-interval '11 minutes'");
      await assert.rejects(service.securityAction("revoke-session", here, sessions[2].id), "perlu passkey dalam 10 menit terakhir");
      assert.ok(await store.resolveSession(tablet));
    });
    await t.test("origin, cross-site, method and body-size rejection", async () => {
      assertRequestOrigin(new Request("http://localhost:3000/api/auth/logout", { method: "POST", headers: { origin: "http://localhost:3000" } }));
      assert.throws(() => assertRequestOrigin(new Request("http://localhost:3000/api/auth/logout", { method: "POST", headers: { origin: "https://attacker.example" } })));
      assert.throws(() => assertRequestOrigin(new Request("http://localhost:3000/api/auth/logout", { method: "GET", headers: { origin: "http://localhost:3000" } })));
      await assert.rejects(boundedBody(new Request("http://localhost:3000", { method: "POST", body: "x".repeat(32769) })));
    });
    await t.test("durable singleton, session hash, expiry and challenge purpose constraints", async () => {
      await assert.rejects(admin.query("INSERT INTO app_owner_state(singleton,webauthn_user_id) VALUES(false,$1)", [randomBytes(32)]));
      await assert.rejects(admin.query("INSERT INTO owner_sessions(token_hash,credential_id,expires_at) VALUES('plaintext','synthetic-one',now()+interval '1 day')"));
      await assert.rejects(admin.query("INSERT INTO owner_sessions(token_hash,credential_id,expires_at) VALUES($1,'synthetic-one',now()-interval '1 day')", [crypto.hashToken(crypto.randomToken())]));
      await assert.rejects(admin.query("INSERT INTO auth_challenges(binding_hash,challenge,purpose,expires_at) VALUES($1,'wrong','register',now()+interval '1 minute')", [crypto.hashToken(crypto.randomToken())]));
    });
  } finally {
    await database().end(); hooks.deregister(); delete globalThis.__monetaTestCookies;
    await admin.query("SET search_path TO public"); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end();
  }
});
