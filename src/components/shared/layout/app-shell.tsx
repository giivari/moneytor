"use client";

import { useLinkStatus } from "next/link";
import { AppLink as Link } from "./app-link";
import { DraftCount, DraftCountProvider } from "./draft-count";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { ArrowsClockwise, CalendarCheck, ChartBar, CreditCard, DotsThree, GearSix, House, Rows, TrendUp, Wallet, type IconProps } from "@phosphor-icons/react";
import { BrandIdentity } from "./brand-identity";
import { FeatureOnboarding } from "../../feature-onboarding";
import { ScreenLockButton, ScreenLockProvider } from "../../screen-lock";
import { FolderMenuProvider, FolderPanel, useFolderMenu } from "./folder-panel";
import { GlobalSearch } from "./global-search";
import { PrivacyAmountToggle } from "./privacy-toggle";
import { PrivacyCover } from "./route-loading";
import { ThemeToggle } from "./theme-toggle";
import { QuickAdd, QuickAddShortcut } from "@/components/shared/layout/quick-add";
import { ActivityEditor } from "@/components/transaction-editor";
import { LoadingIndicator } from "../ui/loading-indicator";
import { useFinanceFeedback } from "../ui/finance-feedback";
import { InspectorPanel, InspectorProvider, useInspector } from "../ui/inspector";
import { activeArea, activeFolder, dockPrimary, modules, settingsModule, type ModuleArea, type NavModule } from "./navigation";
import { ICON_MD } from "../ui/icon-size";
import { useSelectLabels } from "../ui/use-select-labels";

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

function NavItem({ item, current, className, onSelect, role }: { item: NavModule; current: ModuleArea | null; className: string; onSelect?: () => void; role?: "menuitem" }) {
  const active = current === item.area;
  return <Link href={item.href} data-area={item.area} className={className} aria-current={active ? "page" : undefined} onClick={onSelect} role={role}>
    <NavigationIcon area={item.area} active={active} /><span className="nav-label">{item.label}</span>{item.area === "sync" && <DraftCount />}
  </Link>;
}

function MoreMenu({ current }: { current: ModuleArea | null }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const items = [...modules.filter((item) => !dockPrimary.includes(item.area)), settingsModule];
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
  const { refreshing, navigating, loading, editing, editActivity } = useFinanceFeedback();
  const closeEditor = useCallback(() => editActivity(null), [editActivity]);
  const { entry } = useInspector();
  const pathname = usePathname();
  const current = activeArea(pathname), hasFolder = activeFolder(pathname) !== null;
  // 1280-1439px tidak cukup untuk submenu, daftar, dan rincian sekaligus. Ini sementara: pilihan pemilik tidak diubah.
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
  const folded = entry !== null && narrow, { menu, drawer } = useFolderMenu(folded);
  const dock = dockPrimary.map((area) => <NavItem key={area} item={modules.find((item) => item.area === area)!} current={current} className="dock-item" />);
  return <FolderMenuProvider value={menu}><div className="app-shell" data-area={current ?? undefined} data-inspector={entry ? "open" : "closed"} data-folder={!hasFolder ? "none" : folded ? "folded" : "shown"} data-folder-drawer={drawer || undefined}>
    <header className="app-header" data-loading={loading}>
      <Link href="/" className="brand" aria-label="moneytor, ke Beranda"><BrandIdentity /></Link>
      <GlobalSearch />
      <div className="header-actions"><ScreenLockButton /><PrivacyAmountToggle /><ThemeToggle /><FeatureOnboarding /></div>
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
    {editing && <ActivityEditor key={editing} activityId={editing} onClose={closeEditor} />}

    <nav className="app-dock" data-tour="nav-dock" aria-label="Navigasi seluler">
      {dock.slice(0, 2)}
      <QuickAdd compact />
      {dock.slice(2)}
      <MoreMenu current={current} />
    </nav>
  </div></FolderMenuProvider>;
}

export function AppShell({ children, draftCount, screenLock }: { children: React.ReactNode; draftCount?: Promise<number>; screenLock?: Promise<boolean> }) {
  useSelectLabels();
  const pathname = usePathname();
  if (["/unlock", "/recover", "/enroll", "/lock"].includes(pathname)) return <>{children}</>;
  return <DraftCountProvider count={draftCount}><ScreenLockProvider offered={screenLock}><InspectorProvider><Shell>{children}</Shell></InspectorProvider></ScreenLockProvider></DraftCountProvider>;
}
