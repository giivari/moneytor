import { NextRequest, NextResponse } from "next/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { authConfig, cookieName, cookieOptions } from "@/lib/auth/config";
import { assertRequestOrigin, boundedBody } from "@/lib/auth/http";
import { assertFailureBudget, clearAttempts, clientBucket, consumeChallengeBudget, consumeSessionBudget, deny, discardChallenge, pruneAuthData, recordFailure, rememberDevice, type RateKind } from "@/lib/auth/store";
import { heldOwnerSession } from "@/lib/auth/session";
import { assertPin, deletePin, lockScreen, savePin, unlockScreen, type ScreenLockResult } from "@/lib/auth/screen-lock";
import { authenticate, authenticationOptions, bootstrap, recover, registrationOptions, finishRegistration, securityAction, securityOverview } from "@/lib/auth/service";
import { hashToken, CHALLENGE_SECONDS, RECOVERY_SECONDS, SESSION_SECONDS } from "@/lib/auth/primitives";
import { recordAuditLog } from "@/lib/audit/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const operations = new Set(["bootstrap", "recover", "login-options", "login-finish", "register-options", "register-finish", "cancel", "overview", "logout", "rename", "revoke", "recovery-codes", "revoke-session", "revoke-sessions", "screen-lock", "screen-unlock", "screen-pin-save", "screen-pin-delete"]);
/** Yang tetap boleh selama layar terkunci: membuka kunci, masuk ulang dengan passkey, dan keluar. */
const whileLocked = new Set(["screen-lock", "screen-unlock", "login-options", "login-finish", "cancel", "logout"]);
function json(data: unknown) { return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } }); }
function setCookie(response: NextResponse, kind: "session" | "ceremony" | "recovery", token: string, duration: number) {
  response.cookies.set(cookieName(kind), token, cookieOptions(duration));
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ operation: string }> }) {
  let isBootstrap = false;
  let bucket: string | null = null;
  try {
    const { operation } = await params;
    if (!operations.has(operation)) deny();
    isBootstrap = operation === "bootstrap";
    assertRequestOrigin(request);
    const kind: RateKind = isBootstrap ? "bootstrap" : operation === "recover" ? "recovery" : operation.startsWith("login") ? "login" : "security";
    // Hanya kegagalan yang dihitung, per klien (HMAC IP berganti harian); sesi aktif punya bucket sendiri.
    const held = isBootstrap ? null : await heldOwnerSession();
    const session = held && (!held.locked || whileLocked.has(operation)) ? held : null;
    if (session) await consumeSessionBudget(session);
    else {
      const failureBucket = await clientBucket(kind, request.headers);
      await assertFailureBudget(failureBucket, kind);
      // Challenge punya jatah sendiri; penolakannya tidak boleh ikut menghabiskan jatah kegagalan login.
      if (operation === "login-options") await consumeChallengeBudget(request.headers);
      else bucket = failureBucket;
    }
    const succeeded = async () => { if (bucket) await clearAttempts(bucket); await pruneAuthData(); };
    const raw = await boundedBody(request);
    if (isBootstrap) {
      if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) deny();
      const secret = new URLSearchParams(raw).get("secret") ?? "";
      const token = await bootstrap(secret);
      await succeeded();
      const response = NextResponse.redirect(new URL("/enroll", authConfig().origin), 303);
      response.headers.set("Cache-Control", "no-store");
      setCookie(response, "recovery", token, RECOVERY_SECONDS);
      return response;
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) deny();
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) deny();
    const binding = request.cookies.get(cookieName("ceremony"))?.value;
    const grantToken = request.cookies.get(cookieName("recovery"))?.value;
    if (operation === "cancel") {
      if (typeof body.purpose !== "string") deny();
      await discardChallenge(binding, body.purpose);
      const response = json({ ok: true }); setCookie(response, "ceremony", "", 0); return response;
    }
    if (operation === "recover") {
      if (typeof body.code !== "string") deny();
      const token = await recover(body.code);
      await succeeded();
      await recordAuditLog({ domain: "security", action: "security_recover", summary: "Memulihkan akses pemilik dengan kode pemulihan" });
      const response = json({ ok: true }); setCookie(response, "recovery", token, RECOVERY_SECONDS);
      setCookie(response, "session", "", 0); setCookie(response, "ceremony", "", 0); return response;
    }
    if (operation === "login-options") {
      const result = await authenticationOptions(); const response = json({ options: result.options });
      setCookie(response, "ceremony", result.binding, CHALLENGE_SECONDS); return response;
    }
    if (operation === "login-finish") {
      const token = await authenticate(body.response as AuthenticationResponseJSON, binding, session);
      await succeeded();
      await rememberDevice(hashToken(token), request.headers.get("user-agent"));
      await recordAuditLog({ domain: "security", action: "security_login", summary: "Masuk dengan passkey" });
      const response = json({ ok: true }); setCookie(response, "session", token, SESSION_SECONDS);
      setCookie(response, "ceremony", "", 0); setCookie(response, "recovery", "", 0); return response;
    }
    if (operation === "register-options") {
      const result = await registrationOptions(session, grantToken);
      const response = json({ options: result.options, purpose: result.purpose });
      setCookie(response, "ceremony", result.binding, CHALLENGE_SECONDS); return response;
    }
    if (operation === "register-finish") {
      if (!["register", "bootstrap", "recover"].includes(body.purpose)) deny();
      const result = await finishRegistration({ response: body.response as RegistrationResponseJSON, label: body.label,
        purpose: body.purpose, binding, session, grantToken });
      await succeeded();
      await rememberDevice(hashToken(result.token), request.headers.get("user-agent"));
      await recordAuditLog({
        domain: "security",
        action: "security_passkey_register",
        summary: `Mendaftarkan passkey baru (${String(body.purpose)})`,
        metadata: { purpose: String(body.purpose), ...(typeof body.label === "string" ? { label: body.label.slice(0, 80) } : {}) },
      });
      const response = json({ ok: true, codes: result.codes }); setCookie(response, "session", result.token, SESSION_SECONDS);
      setCookie(response, "ceremony", "", 0); setCookie(response, "recovery", "", 0); return response;
    }
    if (!session) deny();
    if (operation.startsWith("screen-")) {
      const current = body.current === undefined ? undefined : assertPin(body.current);
      const result: ScreenLockResult = operation === "screen-lock" ? await lockScreen(session)
        : operation === "screen-unlock" ? await unlockScreen(session, assertPin(body.pin))
        : operation === "screen-pin-save" ? await savePin(session, assertPin(body.pin), current) : await deletePin(session, current);
      if (result.ok && operation.startsWith("screen-pin-")) await recordAuditLog({ domain: "security", action: operation.replace(/-/g, "_"),
        summary: operation === "screen-pin-save" ? "Menyimpan PIN kunci layar" : "Menghapus PIN kunci layar" });
      return json(result);
    }
    if (operation === "overview") return json(await securityOverview(session));
    if (body.id !== undefined && (typeof body.id !== "string" || body.id.length > 2048)) deny();
    const result = await securityAction(operation, session, body.id, body.label);
    await recordAuditLog({
      domain: "security",
      action: `security_${operation.replace(/-/g, "_")}`,
      summary: `Aksi keamanan akun: ${operation}`,
      metadata: { operation },
    });
    const response = json(result);
    if (operation === "logout" || (operation === "revoke" && body.id === session.credentialId)) {
      setCookie(response, "session", "", 0);
      setCookie(response, "ceremony", "", 0);
      setCookie(response, "recovery", "", 0);
    }
    return response;
  } catch {
    // Deliberately exclude request bodies, credentials, tokens, and internal errors from logs.
    if (bucket) await recordFailure(bucket).catch(() => undefined);
    if (isBootstrap) {
      const fallbackOrigin = (() => {
        try { return authConfig().origin; } catch { return new URL(request.url).origin; }
      })();
      const response = NextResponse.redirect(new URL("/unlock?failed=1", fallbackOrigin), 303);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    return NextResponse.json({ error: "Permintaan tidak dapat diproses. Coba lagi atau buka ulang dengan passkey." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
