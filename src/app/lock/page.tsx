import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { LockPagePanel } from "@/components/auth/lock-page";
import { heldOwnerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Layar terkunci" };

export default async function LockPage() {
  const session = await heldOwnerSession();
  if (!session) redirect("/unlock");
  if (!session.locked) redirect("/");
  return <AuthFrame><LockPagePanel /></AuthFrame>;
}
