import type { AnalyticsReport } from "@/lib/analytics/types";
import { InsightsVisualTrend } from "../insights-visuals";
import { AppLink } from "../shared/layout/app-link";
import { Card } from "../shared/ui/ui";

/** Bulan berjalan (WIB) di laporan Beranda; sumber belanja dan pemasukan bulan ini. */
export function currentMonth(report: AnalyticsReport | null, currency: string) {
  if (!report) return undefined;
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" }).format(new Date(report.generatedAt));
  return report.monthly.find((item) => item.currency === currency && item.key === month);
}

export const insightsHref = (currency: string) => `/insights?period=monthly_trend&months=6&currency=${currency}`;

export function HomeTrend({ report, currency, exponent }: { report: AnalyticsReport | null; currency: string; exponent: number }) {
  if (!report) return <Card className="home-trend" title="Arus kas 6 bulan">
    <p className="ui-muted ui-card-body">Analisis belum tersedia. <AppLink className="text-link" href={insightsHref(currency)}>Buka Analitik</AppLink></p>
  </Card>;
  return <Card className="home-trend" title="Arus kas 6 bulan" action={<AppLink className="text-link" href={insightsHref(currency)}>Analitik lengkap</AppLink>}>
    <div className="home-chart insights-page" aria-label={`Tren ${currency}`}>
      <InsightsVisualTrend report={report} currency={currency} exponent={exponent} dashboard />
    </div>
  </Card>;
}
