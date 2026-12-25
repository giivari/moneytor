import { syncPage } from "@/app/transactions/sync/sync-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sumber email" };

export default function SettingsSyncPage() {
  return syncPage("sources");
}
