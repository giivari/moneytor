import { syncPage } from "@/app/transactions/sync/sync-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cocokkan saldo" };

export default function TransactionsBalancePage() {
  return syncPage("balance");
}
