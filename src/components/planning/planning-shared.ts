"use client";

import { useRef } from "react";
import { CalendarBlank, PiggyBank, ShieldCheck, Target } from "@phosphor-icons/react";
import { requestJson } from "@/lib/finance/client";
import { formatDateId } from "@/lib/format/date";
import { formatMinor } from "@/lib/finance/format";
import { progressRatioPercent, safeDailyAllowanceMinor, type ReservePurpose } from "@/lib/domain/planning";
import type { PlanningItem } from "@/lib/planning/repository";

export type Position = { currency: string; exponent: number; liquidMinor: string; eligibleMinor: string };
export type Source = { id: string; name: string; currency: string; balanceMinor: string };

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
