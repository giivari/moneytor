import { syncPage } from "@/app/transactions/sync/sync-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Draft email" };

export default function TransactionsSyncPage() {
  return syncPage("drafts");
}
