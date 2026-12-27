import { NextRequest, NextResponse } from "next/server";
import { assertRequestOrigin, boundedBody } from "@/lib/auth/http";
import { currentOwnerSession } from "@/lib/auth/session";
import { activityReadOrder, type ActivityReadOrder } from "@/lib/finance/activity-order";
import { ActivitySearchError, parseActivitySearch, type SearchWord } from "@/lib/finance/activity-search";
import { searchActivities } from "@/lib/finance/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Pencarian transaksi. POST, bukan GET: alamat URL bisa tercatat di log server, sedangkan isi permintaan tidak.
 * Jangan menaruh kata pencarian di URL, log, atau pesan kesalahan.
 */
export async function POST(request: NextRequest) {
  let words: SearchWord[], order: ActivityReadOrder, includeHistory: boolean, nonRoutine: boolean, size: number;
  try {
    assertRequestOrigin(request);
    if (!await currentOwnerSession()) return reply({ error: "Sesi berakhir" }, 401);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new Error("Invalid content type");
    const body = JSON.parse(await boundedBody(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || typeof body.query !== "string") throw new Error("Invalid query");
    if (body.history !== undefined && typeof body.history !== "boolean") throw new Error("Invalid history");
    if (body.nonRoutine !== undefined && typeof body.nonRoutine !== "boolean") throw new Error("Invalid nonRoutine");
    size = body.limit === undefined ? PAGE_SIZE : Number(body.limit);
    if (!Number.isInteger(size) || size < 1 || size > PAGE_SIZE) throw new Error("Invalid limit");
    words = parseActivitySearch(body.query);
    includeHistory = body.history === true;
    nonRoutine = body.nonRoutine === true;
    order = { direction: body.direction, orderBy: body.orderBy, kind: body.kind, after: body.after ?? undefined } as ActivityReadOrder;
    activityReadOrder(order);
  } catch (error) {
    return reply({ error: error instanceof ActivitySearchError ? error.message : "Pencarian tidak valid" }, 400);
  }
  try {
    const { rows, total } = await searchActivities(words, includeHistory, size + 1, order, nonRoutine);
    const items = rows.slice(0, size), last = items.at(-1);
    const fallbackAt = last ? (order.orderBy === "created" ? last.createdAt ?? last.occurredAt : last.occurredAt) : null;
    return reply({ items, total, next: rows.length > size && last ? { at: last.cursorTime ?? fallbackAt!, id: last.id } : null });
  } catch {
    return reply({ error: "Pencarian gagal. Coba lagi." }, 500);
  }
}
