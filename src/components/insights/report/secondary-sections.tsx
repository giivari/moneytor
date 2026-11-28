import type { AnalyticsReport, FinancialMeasures } from "@/lib/analytics/types";
import { dayLabel, insightsCurrency } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import { InsightsCostBars } from "../insights-visuals";
import { InsightsSecondary } from "../insights-secondary";
import { SectionHeading } from "../../shared/ui/section-heading";
import { AccountMutationTable, ReportMetricRow, ReportMoney } from "./account-mutation-table";

type CurrencySlice = ReturnType<typeof insightsCurrency>;

export function ReportSecondarySections({
  report,
  data,
  summary,
  currency,
  hasNetWorth,
  hasTrades,
}: {
  report: AnalyticsReport;
  data: CurrencySlice;
  summary: FinancialMeasures;
  currency: string;
  hasNetWorth: boolean;
  hasTrades: boolean;
}) {
  const money = (value: string) => <ReportMoney value={value} currency={currency} exponent={summary.exponent} />;
  const rowCell = (label: string, value: string, sub?: string) => (
    <ReportMetricRow key={label} label={label} value={value} currency={currency} exponent={summary.exponent} sub={sub} />
  );

  return (
    <InsightsSecondary
      items={[
        {
          key: "accounts",
          title: "Aktivitas menurut akun",
          summary: `${data.accounts.length} akun · Pemasukan, Transfer masuk/keluar & Belanja`,
          action: "Rincian mutasi akun",
          content: (
            <>
              <SectionHeading
                title="Aktivitas menurut akun"
                helper="Belanja per akun pembayar · Mutasi masuk & keluar lengkap ada di rincian."
              />
              <InsightsCostBars
                currency={currency}
                exponent={summary.exponent}
                rows={[...data.accounts]
                  .sort((a, b) =>
                    BigInt(a.spendingMinor) === BigInt(b.spendingMinor)
                      ? a.key.localeCompare(b.key)
                      : BigInt(a.spendingMinor) > BigInt(b.spendingMinor)
                        ? -1
                        : 1,
                  )
                  .slice(0, 4)
                  .map((row) => ({
                    key: row.key,
                    label: `${row.name}${row.archived ? " · Diarsipkan" : ""}`,
                    amount: row.spendingMinor,
                  }))}
              />
              {!data.accounts.some((row) => BigInt(row.spendingMinor) > 0n) && (
                <p className="insight-empty">
                  Belum ada belanja pada akun di periode ini. Pemasukan dan Transfer tersedia di rincian.
                </p>
              )}
            </>
          ),
          details: (
            <>
              <AccountMutationTable rows={data.accounts} />
              <p className="insight-note">
                Mutasi bersih dihitung dari Pemasukan + Transfer masuk − Belanja &amp; biaya − Transfer keluar pada periode terpilih.
              </p>
            </>
          ),
        },
        {
          key: "investments",
          title: "Posisi aset & investasi",
          mobileSummary: "Snapshot terkini · Likuiditas, aset & portofolio",
          summary: `${data.assets ? `Aset diketahui ${formatMinor(data.assets.totalMinor, currency, summary.exponent)} · ` : ""}Snapshot posisi terkini`,
          action: "Rincian aset & investasi",
          content: (
            <>
              <SectionHeading
                title="Posisi aset & investasi"
                helper="Snapshot posisi saat ini · Transaksi investasi terpisah dari pengeluaran konsumsi."
              />
              {data.assets && (
                <dl className="insight-asset-snapshot-grid">
                  <div>
                    <dt>Total aset diketahui</dt>
                    <dd>{money(data.assets.totalMinor)}</dd>
                  </div>
                  {hasNetWorth && (
                    <div>
                      <dt>Kekayaan bersih</dt>
                      <dd>{money(data.assets.netWorthMinor)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Dana likuid</dt>
                    <dd>{money(data.assets.liquidMinor)}</dd>
                  </div>
                  <div>
                    <dt>Dapat digunakan</dt>
                    <dd>{money(data.assets.spendableMinor)}</dd>
                  </div>
                  <div>
                    <dt>Dana siap pakai (Setelah kewajiban)</dt>
                    <dd>{money(data.assets.availableMinor)}</dd>
                  </div>
                </dl>
              )}
              {data.investment && BigInt(data.investment.marketMinor) > 0n && (
                <p className="insight-investment-snapshot">
                  Nilai pasar investasi: {money(data.investment.marketMinor)}
                </p>
              )}
              {hasTrades && data.flows && (
                <InsightsCostBars
                  currency={currency}
                  exponent={summary.exponent}
                  rows={[
                    { key: "buy", label: "Pembelian investasi", amount: data.flows.purchasePrincipalMinor },
                    { key: "sell", label: "Penjualan investasi", amount: data.flows.saleProceedsMinor },
                    { key: "fee", label: "Biaya transaksi investasi", amount: data.flows.feesMinor },
                  ]}
                />
              )}
              {!data.assets && !hasTrades && (
                <p className="insight-empty">Belum ada posisi aset atau transaksi investasi pada mata uang ini.</p>
              )}
              {!!data.investment?.unpricedCount && (
                <p className="insight-note">
                  {data.investment.unpricedCount} posisi investasi belum memiliki harga pasar.
                </p>
              )}
            </>
          ),
          details: (
            <>
              <div className="u-subgrid">
                <div className="u-table-section">
                  <h4 className="u-table-title">Posisi kas &amp; aset saat ini</h4>
                  {data.assets ? (
                    <>
                      <div className="u-table-wrap">
                        <table className="u-table" aria-label="Posisi aset dan likuiditas">
                          <thead>
                            <tr>
                              <th scope="col">Komponen</th>
                              <th scope="col">Nominal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rowCell("Total aset diketahui", data.assets.totalMinor)}
                            {hasNetWorth && rowCell("Kekayaan bersih", data.assets.netWorthMinor)}
                            {rowCell("Dana likuid", data.assets.liquidMinor)}
                            {rowCell("Dapat digunakan", data.assets.spendableMinor)}
                            {rowCell(
                              "Dana siap pakai (Setelah kewajiban)",
                              data.assets.availableMinor,
                              report.context?.planningReady
                                ? `Sampai ${dayLabel(report.context.throughDay)}`
                                : "Rencana belum tersedia",
                            )}
                          </tbody>
                        </table>
                      </div>
                      {data.assets.unpricedCount > 0 && (
                        <p className="insight-note">
                          {data.assets.unpricedCount} posisi tanpa harga tidak termasuk dalam total aset diketahui.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="insight-empty">Konteks aset tidak disertakan atau belum tersedia untuk mata uang ini.</p>
                  )}
                </div>

                <div className="u-table-section">
                  <h4 className="u-table-title">Valuasi &amp; transaksi investasi</h4>
                  <div className="u-table-wrap">
                    <table className="u-table" aria-label="Valuasi dan arus kas investasi">
                      <thead>
                        <tr>
                          <th scope="col">Indikator</th>
                          <th scope="col">Nominal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.investment && (
                          <>
                            {rowCell("Nilai pasar yang diketahui", data.investment.marketMinor)}
                            {rowCell("P/L belum terealisasi (posisi berharga)", data.investment.unrealizedMinor)}
                            {rowCell("P/L terealisasi sepanjang riwayat", data.investment.realizedMinor)}
                          </>
                        )}
                        {data.flows && BigInt(data.flows.tradeCount) > 0n && (
                          <>
                            {rowCell("Pembelian instrumen", data.flows.purchasePrincipalMinor, "Periode terpilih")}
                            {rowCell("Hasil penjualan instrumen", data.flows.saleProceedsMinor, "Periode terpilih")}
                            {rowCell("Biaya transaksi investasi", data.flows.feesMinor, "Periode terpilih")}
                            {rowCell("Arus kas bersih investasi", data.flows.netCashMinor, "Periode terpilih")}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {(!data.flows || BigInt(data.flows.tradeCount) === 0n) && (
                    <p className="insight-note">Belum ada transaksi jual/beli investasi pada periode ini.</p>
                  )}
                  {data.investment && data.investment.unpricedCount > 0 && (
                    <p className="insight-warning" style={{ marginTop: 10 }}>
                      {data.investment.unpricedCount} posisi belum memiliki harga. Nilai pasar dan P/L belum terealisasi tidak mencakup posisi tersebut.
                    </p>
                  )}
                </div>
              </div>
              <p className="insight-note">
                Snapshot kondisi saat laporan dibaca (
                {new Intl.DateTimeFormat("id-ID", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Jakarta",
                }).format(new Date(report.generatedAt))}{" "}
                WIB), bukan nilai pada akhir periode terpilih.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
