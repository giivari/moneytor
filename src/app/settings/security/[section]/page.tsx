import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/auth/session";
import { securityOverview } from "@/lib/auth/service";
import { isFreshSession, readScreenLock } from "@/lib/auth/screen-lock";
import { PinSettings } from "@/components/auth/pin-settings";
import { SecurityPanel } from "@/components/auth/security-panel";
import { PageHeader } from "@/components/shared/layout/page-header";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
const details = {
  passkeys: { title: "Passkey" },
  pin: { title: "Kunci layar" },
  recovery: { title: "Kode pemulihan" },
  sessions: { title: "Sesi" },
} as const;

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  return { title: details[(await params).section as keyof typeof details]?.title };
}

export default async function SecurityDetailPage({ params }: { params: Promise<{ section: string }> }) {
  const session = await requireOwnerSession();
  const section = (await params).section as keyof typeof details;
  if (!(section in details)) notFound();
  const detail = details[section];
  return <div className="page settings-page settings-detail-page"><PageReady />
    <PageHeader title={detail.title} />
    {section === "pin" ? <PinSettings {...await readScreenLock()} fresh={isFreshSession(session)} /> : <SecurityPanel initial={await securityOverview(session)} section={section} />}
  </div>;
}
