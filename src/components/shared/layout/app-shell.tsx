"use client";

import { useLinkStatus } from "next/link";
import { AppLink as Link } from "./app-link";
import { DraftCount, DraftCountProvider } from "./draft-count";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { ArrowsClockwise, CalendarCheck, ChartBar, CreditCard, DotsThree, GearSix, House, Rows, TrendUp, Wallet, type IconProps } from "@phosphor-icons/react";
import { BrandIdentity } from "./brand-identity";
import { FeatureOnboarding } from "../../feature-onboarding";
import { FolderPanel } from "./folder-panel";
import { GlobalSearch } from "./global-search";
import { PrivacyAmountToggle } from "./privacy-toggle";
import { PrivacyCover } from "./route-loading";
import { ThemeToggle } from "./theme-toggle";
import { QuickAdd, QuickAddShortcut } from "@/components/shared/layout/quick-add";
import { LoadingIndicator } from "../ui/loading-indicator";
import { useFinanceFeedback } from "../ui/finance-feedback";
import { InspectorPanel, InspectorProvider, useInspector } from "../ui/inspector";
import { activeArea, activeFolder, dockPrimary, modules, settingsModule, type ModuleArea, type NavModule } from "./navigation";
import { ICON_MD } from "../ui/icon-size";

const icons: Record<ModuleArea, ComponentType<IconProps>> = {
  home: House, transactions: Rows, sync: ArrowsClockwise, assets: Wallet, credit: CreditCard, investments: TrendUp,
  planning: CalendarCheck, insights: ChartBar, settings: GearSix,
};

function NavigationIcon({ area, active }: { area: ModuleArea; active: boolean }) {
  const { pending } = useLinkStatus();
  const Icon = icons[area];
  return pending
    ? <span className="navigation-pending" role="status"><LoadingIndicator><span className="sr-only">Memuat halaman…</span></LoadingIndicator></span>
    : <Icon size={ICON_MD} weight={active ? "fill" : "regular"} aria-hidden="true" />;
}

function NavItem({ item, current, className, onSelect, role, drafts = item.area === "sync" }: { item: NavModule; current: ModuleArea | null; className: string; onSelect?: () => void; role?: "menuitem"; drafts?: boolean }) {
  const active = current === item.area;
  return <Link href={item.href} data-area={item.area} className={className} aria-current={active ? "page" : undefined} onClick={onSelect} role={role}>
    <NavigationIcon area={item.area} active={active} /><span className="nav-label">{item.label}</span>{drafts && <DraftCount />}
  </Link>;
}

function MoreMenu({ current }: { current: ModuleArea | null }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const items = [...modules.filter((item) => !dockPrimary.includes(item.area) && item.area !== "sync"), settingsModule];
  const activeInMore = items.some((item) => item.area === current);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!anchorRef.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    anchorRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  function moveFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const links = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = links.findIndex((link) => link === document.activeElement), last = links.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowDown" ? (index + 1) % links.length : (index + last) % links.length;
    links[next]?.focus();
  }
  return <div className="dock-more" ref={anchorRef}>
    <button ref={buttonRef} type="button" className="dock-item" data-active={open || activeInMore} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-controls="dock-more-menu">
      <DotsThree size={ICON_MD} weight="bold" aria-hidden="true" /><span>Lainnya</span>
    </button>
    <div id="dock-more-menu" className="dock-menu" hidden={!open} role="menu" aria-label="Modul lainnya" onKeyDown={moveFocus}>
      {items.map((item) => <NavItem key={item.href} item={item} current={current} className="dock-menu-item" role="menuitem" onSelect={() => setOpen(false)} />)}
    </div>
  </div>;
}

const NARROW = "(max-width: 1439px)";
function subscribeNarrow(notify: () => void) {
  const media = window.matchMedia(NARROW);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

function Shell({ children }: { children: React.ReactNode }) {
  const { refreshing, navigating, loading } = useFinanceFeedback();
  const { entry } = useInspector();
  const pathname = usePathname();
  const current = activeArea(pathname), hasFolder = activeFolder(pathname) !== null;
  // 1280-1439px tidak cukup untuk panel folder, daftar, dan rincian sekaligus. Lipatan ini sementara: pilihan pemilik tidak diubah.
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
  return <div className="app-shell" data-area={current ?? undefined} data-inspector={entry ? "open" : "closed"} data-folder={!hasFolder ? "none" : entry && narrow ? "folded" : "shown"}>
    <header className="app-header" data-loading={loading}>
      <Link href="/" className="brand" aria-label="moneytor, ke Beranda"><BrandIdentity /></Link>
      <GlobalSearch />
      <div className="header-actions"><PrivacyAmountToggle /><ThemeToggle /><FeatureOnboarding /></div>
    </header>

    <nav className="app-rail" data-tour="nav-rail" aria-label="Navigasi utama">
      <div className="rail-modules">
        {modules.map((item) => (
          <NavItem key={item.href} item={item} current={current} className="rail-item" />
        ))}
      </div>
      <div className="rail-footer"><NavItem item={settingsModule} current={current} className="rail-item" /></div>
    </nav>

    <FolderPanel />

    <main id="main-content" className="main-content" aria-busy={refreshing || navigating}>
      {children}
      <PrivacyCover pathname={pathname} />
    </main>

    <InspectorPanel />
    <QuickAddShortcut />

    <nav className="app-dock" data-tour="nav-dock" aria-label="Navigasi seluler">
      {dockPrimary.slice(0, 2).map((area) => {
        const item = modules.find((m) => m.area === area)!;
        return <NavItem key={area} item={item} current={area === "transactions" && current === "sync" ? area : current} className="dock-item" drafts={area === "transactions"} />;
      })}
      <QuickAdd compact />
      {dockPrimary.slice(2).map((area) => <NavItem key={area} item={modules.find((item) => item.area === area)!} current={current} className="dock-item" />)}
      <MoreMenu current={current} />
    </nav>
  </div>;
}

export function AppShell({ children, draftCount }: { children: React.ReactNode; draftCount?: Promise<number> }) {
  const pathname = usePathname();
  if (["/unlock", "/recover", "/enroll"].includes(pathname)) return <>{children}</>;
  return <DraftCountProvider count={draftCount}><InspectorProvider><Shell>{children}</Shell></InspectorProvider></DraftCountProvider>;
}
