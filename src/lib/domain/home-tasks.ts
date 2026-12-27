import type { WorkspaceInstance } from "@/lib/automation/composable-facade";
import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor } from "../finance/format.ts";
import { dayKey, dayText } from "../finance/day-label.ts";
import { isReceivableAsset } from "./credit.ts";
import { creditBillsDue } from "./home-briefing.ts";
import { receivablePerson } from "./receivables.ts";

/** Satu hal di "Perlu dikerjakan" di Beranda, dengan tepat satu tindakan. Semua angkanya sudah dihitung di tempat lain. */
export type HomeTask = {
  id: string; title: string; detail: string; amount?: string;
  due?: { text: string; tone: "negative" | "warning" };
  action:
    | { type: "bill"; assetId: string; name: string; exponent: number; amountMinor: string; dueIso: string }
    | { type: "settle"; assetId: string; name: string }
    | { type: "link"; href: string; label: string; /** Nama lengkap untuk pembaca layar. */ name: string };
};
type Currency = { currency: string; exponent: number; uncoveredMinor: string };
type Input = {
  assets: readonly FinanceAsset[]; currencies: readonly Currency[]; throughDay: string; planningReady: boolean;
  pendingAutomations?: readonly WorkspaceInstance[]; pendingSync?: { count: number; items: readonly { occurredAt: string }[] };
};

const DAY_MS = 86_400_000;
/** "Lewat 2 hari", "Hari ini", "Besok", "9 hari lagi". */
export function dueText(dueIso: string, today: string): NonNullable<HomeTask["due"]> {
  const days = Math.round((Date.parse(`${dueIso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  const text = days < 0 ? `Lewat ${-days} hari` : days === 0 ? "Hari ini" : days === 1 ? "Besok" : `${days} hari lagi`;
  return { text, tone: days <= 3 ? "negative" : "warning" };
}

/** Yang paling mendesak di atas: tagihan menurut tanggalnya, kewajiban tanpa cadangan, konfirmasi, draft, lalu piutang. */
export function homeTasks({ assets, currencies, throughDay, planningReady, pendingAutomations = [], pendingSync }: Input, now: Date = new Date()): HomeTask[] {
  const today = dayKey(now), day = (iso: string) => dayText(iso, iso);
  const bills = currencies.flatMap(({ currency, exponent }) => creditBillsDue(assets, currency, throughDay, now).items.map((bill) => ({ ...bill, currency, exponent })))
    .sort((a, b) => a.dueIso.localeCompare(b.dueIso));
  const waiting = pendingAutomations.length, names = [...new Set(pendingAutomations.map((item) => item.title))];
  const since = pendingAutomations.map((item) => item.at).sort()[0];
  const drafts = pendingSync?.count ?? 0, newest = pendingSync?.items.map((item) => item.occurredAt).sort().at(-1);
  return [
    ...bills.map((bill): HomeTask => ({
      id: `bill:${bill.assetId}:${bill.dueIso}`, title: `Tagihan ${bill.name}`, due: dueText(bill.dueIso, today), detail: `Jatuh tempo ${day(bill.dueIso)}`,
      amount: formatMinor(bill.amountMinor, bill.currency, bill.exponent),
      action: { type: "bill", assetId: bill.assetId, name: bill.name, exponent: bill.exponent, amountMinor: bill.amountMinor.toString(), dueIso: bill.dueIso },
    })),
    ...(planningReady ? currencies.filter((entry) => BigInt(entry.uncoveredMinor) > 0n) : []).map((entry): HomeTask => ({
      id: `uncovered:${entry.currency}`, title: "Kewajiban belum tercakup", detail: `Cadangan kurang, sampai ${day(throughDay)}`,
      amount: formatMinor(entry.uncoveredMinor, entry.currency, entry.exponent),
      action: { type: "link", href: "/planning?view=cadangan", label: "Atur cadangan", name: "Atur cadangan" },
    })),
    ...(waiting ? [{
      id: "automation", title: `${waiting} transaksi otomatis perlu konfirmasi`,
      detail: `${names[0]}${names.length > 1 ? ` dan ${names.length - 1} lainnya` : ""}, sejak ${day(dayKey(since!))}`,
      action: { type: "link", href: "/transactions/automation#perlu-konfirmasi", label: "Tinjau", name: "Tinjau transaksi otomatis" },
    } satisfies HomeTask] : []),
    ...(drafts > 0 ? [{
      id: "drafts", title: `${drafts} draft belum dicatat`, detail: `Dari email${newest ? `, terbaru ${day(dayKey(newest))}` : ""}`,
      action: { type: "link", href: "/transactions/sync", label: "Tinjau", name: "Tinjau draft email" },
    } satisfies HomeTask] : []),
    ...currencies.flatMap(({ currency, exponent }): HomeTask[] => {
      const open = assets.filter((asset) => asset.currency === currency && isReceivableAsset(asset) && BigInt(asset.balanceMinor) > 0n);
      const only = open.length === 1 && open[0]!.isActive ? open[0]! : null;
      if (!open.length) return [];
      return [{
        id: `receivable:${currency}`, title: "Piutang belum kembali", detail: open.length === 1 ? receivablePerson(open[0]!) : `${open.length} orang`,
        amount: formatMinor(open.reduce((sum, asset) => sum + BigInt(asset.balanceMinor), 0n), currency, exponent),
        action: only ? { type: "settle", assetId: only.id, name: receivablePerson(only) } : { type: "link", href: "/credit?view=piutang", label: "Lihat piutang", name: "Lihat piutang" },
      }];
    }),
  ];
}
