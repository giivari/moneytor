import type { AutomationView } from "./service";
import type { IncomeEventView } from "./income-events";
import type { GeneralView } from "./composable-service";
import type { AssetReference, TimeConfiguration } from "./composable-domain";
import type { WorkspaceRule } from "./composable-facade";
import { formatMinor } from "../finance/format.ts";

/** Nama akun dan kategori untuk ditampilkan, dan tiga kejadian terakhir tiap aturan. Hanya dibaca halaman Otomatisasi. */
export type AutomationBook = {
  assets: Record<string, { name: string; currency: string; exponent: number }>;
  categories: Record<string, { name: string; root: string }>;
  runs: Record<string, { at: string; status: string }[]>;
};

const WEEKDAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
export const kindNames = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer" } as const;
export const referenceNames = { trigger_source_asset: "Akun sumber transaksi", trigger_destination_asset: "Akun penerima transaksi" } as const;
const percentName = (bps: number) => `${(bps / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

/** "Setiap Jumat", "Setiap tanggal 26". */
export function scheduleText(schedule: TimeConfiguration): string {
  switch (schedule.frequency) {
    case "daily": return "Setiap hari";
    case "weekdays": return "Senin–Jumat";
    case "weekly": return `Setiap ${WEEKDAYS[(schedule.weekday ?? 1) - 1]}`;
    case "monthly_day": return `Setiap tanggal ${schedule.monthDay ?? 1}`;
    case "monthly_last_day": return "Setiap akhir bulan";
    case "once": return "Sekali saja";
  }
}

/** Semua teks satu aturan, sama di baris dan di rinciannya. */
export function describeRule(rule: WorkspaceRule, book: AutomationBook) {
  const input = rule.input, action = input?.actions[0];
  if (!input || !action) return null;
  const account = (ref?: AssetReference) => !ref ? null : ref.strategy === "configured_asset" ? book.assets[ref.assetId]?.name ?? "Akun tersimpan" : referenceNames[ref.strategy];
  const from = action.kind === "income" ? null : account(action.source), to = action.kind === "expense" ? null : account(action.destination);
  const trigger = input.trigger, { amount } = action;
  const exponent = amount.strategy === "fixed" ? Object.values(book.assets).find((asset) => asset.currency === amount.currency)?.exponent ?? 0 : 0;
  return {
    kind: kindNames[action.kind], from, to, route: [from, to].filter(Boolean).join(" → "),
    runs: trigger.namespace === "time" ? scheduleText(trigger.schedule) : `Setiap ${trigger.activityKind ? kindNames[trigger.activityKind].toLowerCase() : "transaksi"}`,
    time: trigger.namespace === "time" ? trigger.schedule.localTime.replace(":", ".") : null,
    endsOn: trigger.namespace === "time" && trigger.schedule.frequency !== "once" ? trigger.schedule.endOn ?? null : null,
    conditions: input.conditions.length,
    asks: input.execution !== "automatic",
    /** Nominal tetap; kosong bila nominalnya baru diketahui nanti. */ fixed: amount.strategy === "fixed" ? formatMinor(amount.amountMinor, amount.currency, exponent) : null,
    amount: amount.strategy === "percentage_of_trigger" ? `${percentName(amount.percentageBps)} dari transaksi` : amount.strategy === "trigger_amount" ? "Sama dengan transaksinya" : "Diisi saat konfirmasi",
    category: action.categoryId ? book.categories[action.categoryId]?.name ?? null : null,
    categoryRoot: action.categoryId ? book.categories[action.categoryId]?.root ?? null : null,
    actionKind: action.kind, note: action.note ?? null,
  };
}

/** Kejadian mana milik aturan mana; kunci keduanya "penyimpanan:id". */
export function ruleOfInstances(schedules: AutomationView, income: IncomeEventView, general: GeneralView): Record<string, string> {
  return Object.fromEntries([
    ...schedules.occurrences.map((row) => [`schedule:${row.id}`, `schedule:${row.rule_id}`]),
    ...income.instances.map((row) => [`income_event:${row.id}`, `income_event:${row.rule_id}`]),
    ...general.instances.map((row) => [`general:${row.id}`, `general:${row.rule_id}`]),
  ]);
}
