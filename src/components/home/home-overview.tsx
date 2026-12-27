import { ArrowRight, CaretRight, ChartBar, TrendUp, Wallet } from "@phosphor-icons/react/dist/ssr";
import type { financeSnapshot } from "@/lib/finance/summary";
import type { AnalyticsReport } from "@/lib/analytics/types";
import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import { sortNamed } from "@/lib/list-order";
import { isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { netWorthComponents } from "@/lib/domain/home-briefing";
import { homeTasks } from "@/lib/domain/home-tasks";
import { RecentActivities } from "../recent-activities";
import { AppLink as Link } from "../shared/layout/app-link";
import { PageViews } from "../shared/layout/page-views";
import { PageHeader } from "../shared/layout/page-header";
import { AssetDetail } from "../shared/ui/entity-details";
import { Mark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { Amount, Breakdown, Card, monthLabel, shortDate, toneOf } from "../shared/ui/ui";
import { currentMonth, HomeTrend, insightsHref } from "./home-analytics";
import { HomeTasks } from "./home-tasks";

type Snapshot = Awaited<ReturnType<typeof financeSnapshot>>;
type CurrencyEntry = Snapshot["currencies"][number];

const RECENT = 6, RECENT_PHONE = 5, ACCOUNTS = 4;

/** Akun kas dan rekening yang aktif, sama dengan hitungan di Aset. Piutang dan kredit punya barisnya sendiri di "Perlu dikerjakan". */
const shownAccounts = (assets: readonly FinanceAsset[]) => assets.filter((asset) => asset.isActive && !isCreditAsset(asset) && !isReceivableAsset(asset));

function Accounts({ assets, investment }: { assets: FinanceAsset[]; investment: Snapshot["investment"] }) {
  const accounts = shownAccounts(assets);
  // Investasi menempati baris terakhir, hanya bila ada isinya.
  const holdings = sortNamed(investment.totals, (total) => total.currency, (total) => total.currency);
  return <Card className="home-accounts" title="Akun" action={<Link href="/assets" className="text-link">{accounts.length ? `Semua akun (${accounts.length})` : "Buka Aset"}</Link>}>
    {!accounts.length && <p className="ui-muted ui-card-body">{assets.some((asset) => !isCreditAsset(asset)) ? "Belum ada akun aktif. Akun yang diarsipkan tetap terhitung di Aset." : "Belum ada akun atau aset tercatat."}</p>}
    {accounts.length + holdings.length > 0 && <ul className="list-rows">
      {accounts.slice(0, ACCOUNTS - (holdings.length ? 1 : 0)).map((asset) => <InspectorRow key={asset.id} id={`asset:${asset.id}`} title={asset.displayName} subtitle="Rincian akun" detail={<AssetDetail asset={asset} />} className="list-row home-account">
        <ProviderBrandMark mark={resolveProviderMark(asset.providerName, asset.displayName, "blue")} />
        <InspectorRowButton className="list-cut">{asset.displayName}</InspectorRowButton>
        <Amount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} tone={toneOf(BigInt(asset.balanceMinor))} />
      </InspectorRow>)}
      {holdings.map((total) => <li key={total.currency} className="list-row home-account">
        <Mark><TrendUp size={ICON_SM} /></Mark>
        <Link href="/assets/investments">Investasi<small>{total.unpricedCount ? `${total.unpricedCount} posisi belum ada harga` : "nilai pasar"}</small></Link>
        <Amount value={formatMinor(total.marketMinor, total.currency, total.exponent)} />
      </li>)}
    </ul>}
  </Card>;
}

/** Ponsel: Arus kas dan Akun cukup satu baris yang membuka halamannya. */
function PhoneLinks({ snapshot, analytics, currency, exponent }: { snapshot: Snapshot; analytics: AnalyticsReport | null; currency: string; exponent: number }) {
  const month = currentMonth(analytics, currency), accounts = shownAccounts(snapshot.assets).filter((asset) => asset.currency === currency);
  const total = accounts.reduce((sum, asset) => sum + BigInt(asset.balanceMinor), 0n);
  const row = (href: string, Shape: typeof Wallet, title: string, detail: string, value: string) => <Link href={href} className="list-row">
    <Mark><Shape size={ICON_SM} /></Mark>
    <span className="list-copy"><span className="list-line"><strong>{title}</strong>{value && <FinancialAmount value={value} />}</span><small className="list-cut">{detail}</small></span>
    <CaretRight size={ICON_SM} aria-hidden="true" />
  </Link>;
  return <nav className="ui-card home-links phone-only" aria-label="Posisi">
    <div className="ui-card-header" aria-hidden="true"><div className="ui-card-title"><h2>Posisi</h2></div></div>
    {row(insightsHref(currency), ChartBar, "Arus kas", month ? `Selisih ${monthLabel(month.key)}` : "Buka Analitik", month ? formatSignedMinor(BigInt(month.netMinor), currency, exponent) : "")}
    {row("/assets", Wallet, "Akun", `${accounts.length} akun`, formatMinor(total, currency, exponent))}
  </nav>;
}

/** Angka di kepala halaman. Semuanya dari snapshot dan laporan yang sudah ada. */
function figureSet(entry: CurrencyEntry, analytics: AnalyticsReport | null, planningReady: boolean, horizon: string, only: boolean, date: string): KpiSet {
  const money = (value: string | bigint) => formatMinor(value, entry.currency, entry.exponent);
  const month = currentMonth(analytics, entry.currency);
  const ready = BigInt(planningReady ? entry.availableMinor : entry.spendableMinor);
  const spend = BigInt(month?.spendingMinor ?? entry.expenseMinor), refunds = Number(month?.refundCount ?? 0);
  return { id: entry.currency, name: `Ringkasan ${entry.currency}`, suffix: only ? "" : ` · ${entry.currency}`, figures: [
    { label: "Dana siap pakai", value: money(ready), tone: ready < 0n ? "negative" : undefined, note: date || undefined,
      about: `${planningReady ? `Saldo yang bisa dipakai, setelah dikurangi cadangan dan kewajiban sampai ${horizon}.` : "Saldo yang bisa dipakai. Cadangan dan kewajiban ikut dihitung setelah Rencana diaktifkan."}${planningReady && ready < 0n ? " Nilainya negatif karena kewajiban melebihi saldo yang bebas." : ""}` },
    { label: "Belanja bulan ini", value: money(spend < 0n ? 0n : spend),
      about: `Pengeluaran dan biaya bulan ini, setelah refund.${refunds ? ` Ada ${refunds} refund.` : ""}${spend < 0n ? ` Refund lebih besar dari belanja: bersihnya ${money(spend)}.` : ""}` },
    ...(month ? [{ label: "Pemasukan bulan ini", value: money(month.incomeMinor), about: "Pemasukan yang tercatat bulan ini." }] : []),
    { label: "Kekayaan bersih", value: money(entry.netWorthMinor), tone: BigInt(entry.netWorthMinor) < 0n ? "negative" : undefined,
      about: `Semua aset dikurangi seluruh kewajiban.${entry.unpricedCount ? ` ${entry.unpricedCount} posisi tanpa harga belum termasuk.` : ""}` },
  ] };
}

export function HomeOverview({ snapshot, date, analytics = null }: { snapshot: Snapshot; date: string; analytics?: AnalyticsReport | null }) {
  const { assets, recent, investment, planningReady, throughDay } = snapshot;
  const currencies = sortNamed(snapshot.currencies, (entry) => entry.currency, (entry) => entry.currency);
  const horizon = shortDate(throughDay);
  if (!assets.length && !investment.hasHoldings) return <div className="page home-page">
    <PageHeader title="Beranda" description={date} />
    <section className="ui-card ui-empty"><h2>Mulai dari aset pertama</h2>
      <p>Catat akun atau aset dan saldo awalnya untuk melihat posisi keuangan yang nyata di sini.</p>
      <Link href="/assets" className="finance-secondary">Tambah aset <ArrowRight size={ICON_SM} aria-hidden="true" /></Link></section>
  </div>;

  const primary = currencies[0];
  const summary = <div className="home-summary">
    <HomeTasks tasks={homeTasks({ ...snapshot, currencies })} />
    <div className="home-grid" data-tour="home-activity">
      <Card className={recent.length < RECENT ? "home-recent" : "home-recent home-recent--full"} title="Transaksi terakhir" action={<Link href="/transactions" className="text-link">Lihat semua</Link>}>
        <RecentActivities items={recent.slice(0, RECENT)} phoneCount={RECENT_PHONE} />
      </Card>
      <div className="home-side wide-only">
        {primary && <HomeTrend report={analytics} currency={primary.currency} exponent={primary.exponent} />}
        <Accounts assets={assets} investment={investment} />
      </div>
      {primary && <PhoneLinks snapshot={snapshot} analytics={analytics} currency={primary.currency} exponent={primary.exponent} />}
    </div>
  </div>;

  const details = <div className="home-details">
    {currencies.map((entry) => {
      const money = (value: string | bigint) => formatMinor(value, entry.currency, entry.exponent);
      const parts = netWorthComponents(assets, investment.totals.map((total) => ({ ...total })), entry.currency);
      const optional = (label: string, value: bigint, hint?: string) => (value !== 0n ? [{ label, value: money(value), hint }] : []);
      return <div className="ui-split" key={entry.currency}>
        <Breakdown title={`Komponen kekayaan bersih · ${entry.currency}`} rows={[
          { label: "Kas & rekening likuid", value: money(parts.cashMinor) },
          ...optional("Aset tidak likuid atau diarsipkan", parts.otherAssetsMinor),
          ...optional("Investasi (nilai pasar)", parts.investmentsMinor, entry.unpricedCount ? `${entry.unpricedCount} posisi tanpa harga tidak terhitung` : undefined),
          ...optional("Piutang", parts.receivablesMinor),
          ...optional("Kelebihan bayar kredit", parts.overpaidCreditMinor),
          { label: "Seluruh kewajiban kredit", value: money(parts.liabilitiesMinor), sign: "minus" as const, hint: "Termasuk cicilan bulan-bulan berikutnya" },
        ]} total={{ label: "Kekayaan bersih", value: money(parts.netWorthMinor), tone: toneOf(parts.netWorthMinor) }} />
        <Breakdown title={`Rumus dana siap pakai · ${entry.currency}`} rows={planningReady ? [
          { label: "Saldo akun yang dapat dipakai", value: money(entry.eligibleMinor), hint: "Akun aktif bertanda dapat dipakai belanja" },
          { label: "Cadangan aktif", value: money(entry.reservedMinor), sign: "minus" as const },
          { label: `Kewajiban & tagihan s.d. ${horizon} yang belum tercakup`, value: money(entry.uncoveredMinor), sign: "minus" as const, hint: `Total kewajiban ${money(entry.dueMinor)}, tercakup cadangan ${money(entry.coveredMinor)}` },
        ] : [{ label: "Saldo akun yang dapat dipakai", value: money(entry.eligibleMinor), hint: "Cadangan dan kewajiban dihitung setelah Rencana diaktifkan" }]}
          total={{ label: "Dana siap pakai", value: money(planningReady ? entry.availableMinor : entry.spendableMinor), tone: toneOf(BigInt(planningReady ? entry.availableMinor : entry.spendableMinor)) }} />
      </div>;
    })}
    <p className="ui-muted home-reading">Saldo dihitung dari saldo awal dan seluruh transaksi yang tercatat. Pembelian cicilan sudah dibukukan penuh, jadi kewajiban kredit memuat cicilan yang belum jatuh tempo. Grafik memakai periode enam bulan terpisah dari posisi saat ini.</p>
  </div>;

  return <div className="page home-page">
    <PageViews heading={{ title: "Beranda", summary: <Kpis tour="home-kpis" footer={{ label: "Lihat cara hitung", href: "/?view=rincian" }}
      sets={currencies.map((entry, index) => figureSet(entry, analytics, planningReady, horizon, currencies.length === 1, index === 0 ? date : ""))} /> }}
      panels={[summary, details]} />
  </div>;
}
