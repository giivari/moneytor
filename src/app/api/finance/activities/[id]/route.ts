import { NextResponse } from "next/server";
import { currentOwnerSession } from "@/lib/auth/session";
import { readLatestActivity } from "@/lib/finance/service";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Satu transaksi dalam versi terakhirnya: id lama yang sudah dikoreksi diikuti sampai penggantinya. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await currentOwnerSession()) return reply({ error: "Sesi berakhir" }, 401);
  const { id } = await params;
  if (!UUID.test(id)) return reply({ error: "Transaksi tidak valid" }, 400);
  try {
    const item = await readLatestActivity(id);
    return item ? reply({ item }) : reply({ error: "Transaksi ini tidak ditemukan." }, 404);
  } catch {
    return reply({ error: "Transaksi belum dapat dimuat. Coba lagi." }, 500);
  }
}
