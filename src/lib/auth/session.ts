import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieName } from "./config.ts";
import { resolveSession } from "./store.ts";

// React shares this lookup only within a Server Component request. Route handlers
// retain uncached checks; there is no cross-request/private financial cache.
/** Sesi apa adanya, termasuk yang layarnya terkunci. Hanya untuk halaman kunci dan route auth; selain itu pakai `currentOwnerSession`. */
export const heldOwnerSession = cache(async () => {
  return resolveSession((await cookies()).get(cookieName("session"))?.value);
});
/** Sesi yang boleh membaca dan mengubah data. Selama layar terkunci hasilnya null, jadi semua API menolak. */
export async function currentOwnerSession() {
  const session = await heldOwnerSession();
  return session?.locked ? null : session;
}
export async function requireOwnerSession() {
  const session = await heldOwnerSession();
  if (!session) redirect("/unlock");
  if (session.locked) redirect("/lock");
  return session;
}
