import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { AppShell } from "@/components/shared/layout/app-shell";
import { FOLDER_SCRIPT } from "@/components/shared/layout/folder-preference";
import { TITLE_SUFFIX } from "@/components/shared/layout/navigation";
import { PRIVACY_SCRIPT } from "@/components/shared/layout/privacy-mask";
import { FinanceFeedbackProvider } from "@/components/shared/ui/finance-feedback";
import { readScreenLock } from "@/lib/auth/screen-lock";
import { currentOwnerSession } from "@/lib/auth/session";
import { rememberDevice } from "@/lib/auth/store";
import { readPendingSyncSummary } from "@/lib/sync/service";
import "./tokens.css";
import "./globals.css";
import "./shell-nav.css";
import "./inspector.css";
import "./page-header.css";
import "./folder-panel.css";
import "./ui.css";
import "./visual.css";
import "./auth.css";
import "./finance.css";
import "./settings.css";
import "./responsive.css";
import "./investments.css";
import "./interaction.css";
import "./planning.css";
import "./automation.css";
import "./forms.css";
import "./density.css";
import "./typography.css";
import "./data-presentation.css";
import "./activity-list.css";
import "./home.css";
import "./onboarding.css";
import "./controls.css";
import "./transaction-form.css";

// Runs before first paint so dark-mode users never see a light flash; falls back to the system preference.
const THEME_SCRIPT = 'try{var t=localStorage.getItem("moneytor-theme");if(!t&&matchMedia("(prefers-color-scheme: dark)").matches)t="dark";document.documentElement.setAttribute("data-theme",t==="dark"?"dark":"light")}catch(e){}';

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f5" },
    { media: "(prefers-color-scheme: dark)", color: "#1f1f1f" },
  ],
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: { default: "moneytor — Monitor Keuangan Pribadi", template: `%s${TITLE_SUFFIX}` },
  description: "Monitor keuangan pribadi yang privat",
  applicationName: "moneytor",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "moneytor",
  },
};

/** Jumlah draft untuk navigasi. Tanpa sesi pemilik tidak ada yang dibaca; bila gagal, angkanya hanya tidak tampil. */
async function pendingDraftCount(): Promise<number> {
  try {
    return (await currentOwnerSession()) ? (await readPendingSyncSummary()).count : 0;
  } catch {
    return 0;
  }
}

/** Tombol kunci layar. Tanpa sesi, sebelum migrasinya terpasang, atau bila gagal dibaca, tombolnya tidak ditawarkan. */
async function screenLockState(): Promise<boolean> {
  try {
    const session = await currentOwnerSession();
    // Sesi yang dibuat sebelum nama perangkat dicatat dikenali saat perangkatnya memuat halaman lagi.
    if (session?.device === null) await rememberDevice(session.tokenHash, (await headers()).get("user-agent"));
    if (session) return (await readScreenLock()).ready;
  } catch { /* dijawab di bawah */ }
  return false;
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await cookies(); // di luar try di atas, supaya Next tetap tahu halaman ini bergantung pada sesi
  const draftCount = pendingDraftCount(), screenLock = screenLockState();
  return <html lang="id" data-scroll-behavior="smooth" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: `${THEME_SCRIPT};${FOLDER_SCRIPT};${PRIVACY_SCRIPT}` }} /></head><body suppressHydrationWarning><a className="skip-link" href="#main-content">Lewati ke konten</a><FinanceFeedbackProvider><AppShell draftCount={draftCount} screenLock={screenLock}>{children}</AppShell></FinanceFeedbackProvider></body></html>;
}
