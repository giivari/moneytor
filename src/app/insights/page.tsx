import { requireOwnerSession } from "@/lib/auth/session";
import { analyticsCurrencyOptions, readAnalytics, validateAnalyticsInput } from "@/lib/analytics/service";
import { analyticsFilters } from "@/lib/analytics/filters";
import type { AnalyticsReport } from "@/lib/analytics/types";
import { InsightsViews } from "@/components/insights/insights-views";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import { folderMetadata } from "@/components/shared/layout/navigation";
import "./insights.css";
import { PageReady } from "@/components/shared/layout/page-ready";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) => folderMetadata("/insights", searchParams);

export default async function InsightsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOwnerSession();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (key === "view") continue; // tampilan, bukan filter laporan
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value !== undefined) params.append(key, value);
  }
  let currencies: { currency: string; exponent: number }[] = [];
  let initial: AnalyticsReport | null = null, trend: AnalyticsReport | null = null, trendAll: AnalyticsReport | null = null, error = "";
  try { currencies = await analyticsCurrencyOptions(); }
  catch { error = "Daftar mata uang belum dapat dimuat. Coba muat ulang halaman."; }
  if (!params.has("period")) params.set("period", "current_month");
  if (!params.has("currency") && currencies.length) {
    params.set("currency", currencies.find((row) => row.currency === "IDR")?.currency ?? currencies[0].currency);
  }
  let filters: ReturnType<typeof analyticsFilters> | undefined;
  try { filters = analyticsFilters(params); validateAnalyticsInput(filters); }
  catch (cause) { filters = undefined; error = cause instanceof Error ? cause.message : "Filter laporan tidak valid."; }
  if (filters) {
    // Enam bulan terakhir untuk grafik saat periodenya hanya satu bulan; tanpa itu grafiknya memakai periode sendiri.
    const sixMonths = (routineOnly: boolean) => readAnalytics({ period: { kind: "monthly_trend", months: 6 }, includeContext: false, routineOnly }).catch(() => null);
    try {
      [initial, trend] = await Promise.all([readAnalytics(filters), sixMonths(true)]);
      // Dibaca dua kali hanya bila hasilnya memang berbeda.
      trendAll = trend?.nonRoutineItems.length ? await sixMonths(false) : trend;
    }
    catch { error = "Laporan belum dapat dimuat. Periksa filter atau coba lagi."; }
  }
  // Hanya untuk ikon kategori dan logo akun. Tanpa ini halamannya tetap lengkap.
  const [categories, assets] = await Promise.all([listCatalog("transactionCategories", true), listAssets()]).catch(() => [[], []] as const);
  const looks = { categoryRoots: Object.fromEntries(categories.map((item) => [item.id, item.parentId ?? item.id])), providers: Object.fromEntries(assets.map((item) => [item.id, item.providerName ?? ""])) };
  return <div className="page insights-page"><PageReady />
    <InsightsViews key={params.toString()} initial={initial} trend={trend} trendAll={trendAll} initialQuery={params.toString()} initialError={error} currencies={currencies} looks={looks} />
  </div>;
}
