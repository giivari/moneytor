"use client";

import { useRef } from "react";
import { CalendarBlank, PiggyBank, ShieldCheck, Target } from "@phosphor-icons/react";
import { requestJson } from "@/lib/finance/client";
import { formatDateId } from "@/lib/format/date";
import { dayText } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { dueText } from "@/lib/domain/home-tasks";
import { progressRatioPercent, safeDailyAllowanceMinor, type ReservePurpose } from "@/lib/domain/planning";
import type { PlanningItem } from "@/lib/planning/repository";

export type Position = { currency: string; exponent: number; liquidMinor: string; eligibleMinor: string };
export type Source = { id: string; name: string; currency: string; balanceMinor: string };

/** Tagihan kartu kredit yang jatuh tempo, dari perhitungan yang sama dengan Beranda dan Kredit. */
export type CardBill = { id: string; assetId: string; name: string; currency: string; exponent: number; amountMinor: string; dueOn: string };

export const kinds = [
  { kind: "budget", name: "Batas pengeluaran", icon: Target, description: "Pengeluaran nyata terhadap batas." },
  { kind: "goal", name: "Target tabungan", icon: PiggyBank, description: "Kemajuan dari cadangan tertaut." },
  { kind: "reserve", name: "Dana cadangan", icon: ShieldCheck, description: "Sisihkan dana tanpa mengubah saldo aset." },
  { kind: "obligation", name: "Kewajiban", icon: CalendarBlank, description: "Tagihan dan jatuh tempo." },
] as const;

export const purposeNames: Record<ReservePurpose, string> = {
  general: "Umum",
  emergency: "Darurat",
  restricted: "Dibatasi",
  goal: "Untuk target",
  obligation: "Untuk kewajiban",
};

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Perubahan belum dapat disimpan.";
}

export function fmtDay(day: string) {
  return formatDateId(day);
}

/** "1–31 Des" bila satu bulan, selain itu "20 Des – 19 Jan 2027". */
export function rangeText(start: string, end: string, today: string) {
  const last = dayText(end, today);
  if (start === end) return last;
  return start.slice(0, 7) === end.slice(0, 7) ? `${Number(start.slice(8))}–${last}` : `${dayText(start, today)} – ${last}`;
}

/** Keadaan jatuh tempo: merah bila lewat, kuning bila tinggal tiga hari. */
export function dueState(dueOn: string, today: string): { text: string; tone?: "negative" | "warning" } {
  const days = Math.round((Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000), { text } = dueText(dueOn, today);
  return { text, tone: days < 0 ? "negative" : days <= 3 ? "warning" : undefined };
}

export function percent(value: string, target: string) {
  return progressRatioPercent(value, target);
}

export function safeDailyAllowance(item: PlanningItem, today: string): string | null {
  if (item.kind !== "budget" || !item.isActive) return null;
  const dailyMinor = safeDailyAllowanceMinor({
    limitMinor: item.limitMinor,
    spentMinor: item.spentMinor,
    today,
    periodEnd: item.periodEnd,
  });
  return formatMinor(dailyMinor.toString(), item.currency, item.exponent);
}

export function usePlanningRequest() {
  const last = useRef<{ signature: string; key: string } | null>(null);
  return async (body: Record<string, unknown>) => {
    const signature = JSON.stringify(body);
    if (last.current?.signature !== signature) last.current = { signature, key: crypto.randomUUID() };
    return requestJson<{ id: string }>("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, idempotencyKey: last.current.key }),
      cache: "no-store",
    });
  };
}
