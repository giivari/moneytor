import type { AnalyticsReport, DimensionRow, FinancialMeasures } from "@/lib/analytics/types";
import { insightsCurrency, originLabel, percentageLabel, periodLabel, ROUTINE_ONLY, signedMoney } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import { clampSpendingMinor } from "../insights-visuals";
import { ReportMetricRow, ReportMoney } from "./account-mutation-table";

type CurrencySlice = ReturnType<typeof insightsCurrency>;

export function OverviewDetails({
  report,
  data,
  summary,
  routineOnly,
  currency,
  periodKind,
  mobile,
  categoryParents,
  natures,
}: {
  report: AnalyticsReport;
  data: CurrencySlice;
  summary: FinancialMeasures;
  /** Perbandingan dan kategorinya tanpa transaksi tidak rutin. */ routineOnly: boolean;
  currency: string;
  periodKind: string;
  mobile: boolean;
  categoryParents: DimensionRow[];
  natures: DimensionRow[];
}) {
  const pattern = data.patternSummary ?? summary, only = routineOnly ? `, ${ROUTINE_ONLY}` : "";
  const opSpending = BigInt(summary.spendingMinor);
  const clampedSummarySpending = clampSpendingMinor(summary.spendingMinor);
  const clampedOpSpending = BigInt(clampedSummarySpending);
  const refundCount = BigInt(summary.refundCount ?? "0");
  const savingNatureRow = natures.find((row) => row.key === "saving");
  const savingNatureMinor = savingNatureRow ? clampSpendingMinor(savingNatureRow.spendingMinor) : "0";

  const money = (value: string) => <ReportMoney value={value} currency={currency} exponent={summary.exponent} />;
  const rowCell = (label: string, value: string, sub?: string) => (
    <ReportMetricRow key={label} label={label} value={value} currency={currency} exponent={summary.exponent} sub={sub} />
  );

  return (
    <div className="insight-summary-expanded">
      <div className="u-subgrid">
        <div className="u-table-section">
          <h4 className="u-table-title">Perbandingan vs {periodLabel(report.comparison.period)}{only}</h4>
          <div className="u-table-wrap">
            {mobile ? (
              <table className="u-table" aria-label="Perbandingan dengan periode sebelumnya">
                <thead>
                  <tr>
                    <th scope="col">Indikator</th>
                    <th scope="col">Periode ini &amp; selisih</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Pemasukan", pattern.incomeMinor, "income", "insight-positive"],
                      ["Belanja", pattern.spendingMinor, "spending", "insight-negative"],
                      [
                        "Net operasional",
                        pattern.netMinor,
                        "net",
                        BigInt(pattern.netMinor) < 0n ? "insight-negative" : "insight-positive",
                      ],
                    ] as const
                  ).map(([label, currentVal, key, tone]) => {
                    const comp = data.comparison?.[key];
                    const diffText = comp ? signedMoney(comp.differenceMinor, currency, summary.exponent) : "—";
                    const pctText = comp ? percentageLabel(comp.percentageChangeBps, true) : "—";
                    return (
                      <tr key={key}>
                        <th scope="row">
                          <strong>{label}</strong>
                          <small className="u-cell-sub">
                            Selisih {diffText} ({pctText})
                          </small>
                        </th>
                        <td className={BigInt(currentVal) === 0n ? "insight-zero-muted" : tone}>
                          {money(currentVal)}
                          <small className="u-cell-sub">Periode ini</small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="u-table" aria-label="Perbandingan dengan periode sebelumnya">
                <thead>
                  <tr>
                    <th scope="col">Indikator</th>
                    <th scope="col">Periode ini</th>
                    <th scope="col">Selisih</th>
                    <th scope="col">%</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Pemasukan", pattern.incomeMinor, "income", "insight-positive"],
                      ["Belanja", pattern.spendingMinor, "spending", "insight-negative"],
                      [
                        "Net operasional",
                        pattern.netMinor,
                        "net",
                        BigInt(pattern.netMinor) < 0n ? "insight-negative" : "insight-positive",
                      ],
                    ] as const
                  ).map(([label, currentVal, key, tone]) => {
                    const comp = data.comparison?.[key];
                    const diffBig = comp ? BigInt(comp.differenceMinor) : 0n;
                    return (
                      <tr key={key}>
                        <th scope="row">
                          <strong>{label}</strong>
                        </th>
                        <td className={BigInt(currentVal) === 0n ? "insight-zero-muted" : tone}>{money(currentVal)}</td>
                        <td className={!comp || diffBig === 0n ? "insight-zero-muted" : ""}>
                          {comp ? signedMoney(comp.differenceMinor, currency, summary.exponent) : "—"}
                        </td>
                        <td className="insight-zero-muted">{comp ? percentageLabel(comp.percentageChangeBps, true) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="u-table-section">
          <h4 className="u-table-title">Komponen belanja &amp; aktivitas ({summary.activityCount} transaksi)</h4>
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Rincian komponen pengeluaran">
              <thead>
                <tr>
                  <th scope="col">Komponen</th>
                  <th scope="col">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {rowCell(
                  "Pokok pengeluaran",
                  clampSpendingMinor(summary.expensePrincipalMinor),
                  `${summary.expenseCount}x pengeluaran${BigInt(summary.expensePrincipalMinor) < 0n ? ` · Bersih ${formatMinor(summary.expensePrincipalMinor, currency, summary.exponent)}` : ""}`,
                )}
                {(refundCount > 0n || opSpending < 0n) && (
                  <tr>
                    <th scope="row">
                      <strong>Pengurang refund</strong>
                      <small className="u-cell-sub">
                        {refundCount > 0n ? `${summary.refundCount}x refund diterima · ` : ""}Mengurangi pengeluaran, bukan pemasukan
                      </small>
                    </th>
                    <td className="insight-positive">
                      {opSpending < 0n
                        ? `Bersih ${formatMinor(summary.spendingMinor, currency, summary.exponent)} (dibatasi ${formatMinor("0", currency, summary.exponent)})`
                        : `${summary.refundCount}x refund`}
                    </td>
                  </tr>
                )}
                {rowCell("Biaya layanan & Transfer", summary.feesMinor, "Termasuk biaya admin transfer")}
                {rowCell("Pajak", summary.taxesMinor)}
                {rowCell("Biaya lainnya", summary.otherChargesMinor)}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total belanja</th>
                  <td className={clampedOpSpending === 0n ? "insight-zero-muted" : "insight-negative"}>
                    {money(clampedSummarySpending)}
                    {opSpending < 0n && (
                      <small className="u-cell-sub">
                        Bersih {formatMinor(summary.spendingMinor, currency, summary.exponent)} · Dibatasi {formatMinor("0", currency, summary.exponent)}
                      </small>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      <div className="u-subgrid">
        <div className="u-table-section">
          <h4 className="u-table-title">Pemasukan &amp; pengeluaran sungguhan</h4>
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Pemasukan dan pengeluaran sungguhan">
              <thead>
                <tr>
                  <th scope="col">Pos sungguhan</th>
                  <th scope="col">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {rowCell("Pemasukan sungguhan", summary.incomeMinor, `${summary.incomeCount}x pemasukan`)}
                {rowCell(
                  "Pengeluaran sungguhan (bersih)",
                  clampedSummarySpending,
                  `${summary.expenseCount}x pengeluaran${refundCount > 0n ? ` · Dikurangi ${summary.refundCount}x refund` : ""}${opSpending < 0n ? ` · Bersih ${formatMinor(summary.spendingMinor, currency, summary.exponent)}` : ""}`,
                )}
                {rowCell("Selisih bersih (net)", summary.netMinor, "Pemasukan − pengeluaran bersih")}
              </tbody>
            </table>
          </div>
        </div>

        <div className="u-table-section">
          <h4 className="u-table-title">Uang berpindah &amp; penyesuaian (bukan pemasukan/pengeluaran)</h4>
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Arus uang berpindah dan penyesuaian saldo">
              <thead>
                <tr>
                  <th scope="col">Jenis perpindahan</th>
                  <th scope="col">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {rowCell("Transfer antar akun (pokok)", summary.transferPrincipalMinor, `${summary.transferCount}x transfer`)}
                {rowCell(
                  "Tabungan (sifat efektif)",
                  savingNatureMinor,
                  savingNatureRow ? `${savingNatureRow.expenseCount}x alokasi kategori Tabungan${only}` : "Alokasi kategori bersandi Tabungan",
                )}
                {rowCell(
                  "Pembelian investasi (pokok)",
                  data.flows?.purchasePrincipalMinor ?? "0",
                  data.flows ? `${data.flows.tradeCount}x transaksi instrumen` : "Pembelian instrumen investasi",
                )}
                {rowCell("Penjualan investasi (pokok)", data.flows?.saleProceedsMinor ?? "0", "Pencairan pokok instrumen investasi")}
                {rowCell("Pinjaman cair (borrow)", summary.debtBorrowedMinor ?? "0", "Pencairan utang/pinjaman · Bukan pemasukan")}
                {rowCell("Pelunasan pokok utang (repay)", summary.debtRepaidMinor ?? "0", "Bayar pokok kewajiban · Bunga masuk biaya")}
                {(BigInt(summary.adjustmentInMinor ?? "0") > 0n || BigInt(summary.adjustmentOutMinor ?? "0") > 0n) && (
                  <>
                    {rowCell("Penyesuaian masuk", summary.adjustmentInMinor ?? "0", "Rekonsiliasi tambah")}
                    {rowCell("Penyesuaian keluar", summary.adjustmentOutMinor ?? "0", "Rekonsiliasi kurang / utang awal")}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {(categoryParents.length > 0 || natures.length > 0) && (
        <div className="u-subgrid">
          {categoryParents.length > 0 && (
            <div className="u-table-section">
              <h4 className="u-table-title">Pengeluaran per induk kategori{only}</h4>
              <div className="u-table-wrap">
                <table className="u-table" aria-label="Ringkasan pengeluaran per induk kategori">
                  <thead>
                    <tr>
                      <th scope="col">Induk kategori</th>
                      <th scope="col">Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryParents.map((parent) => {
                      const rawSpend = BigInt(parent.spendingMinor);
                      const clamped = clampSpendingMinor(parent.spendingMinor);
                      const refCnt = BigInt(parent.refundCount ?? "0");
                      return (
                        <tr key={parent.key}>
                          <th scope="row">
                            <strong>{parent.name}</strong>
                            {parent.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                            <small className="u-cell-sub">
                              {parent.expenseCount}x pengeluaran
                              {(rawSpend < 0n || refCnt > 0n)
                                ? ` · ${refCnt > 0n ? `Refund ${parent.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · Bersih ${formatMinor(parent.spendingMinor, parent.currency, parent.exponent)} (dibatasi ${formatMinor("0", parent.currency, parent.exponent)})` : ""}`
                                : ""}
                            </small>
                          </th>
                          <td className={BigInt(clamped) === 0n ? "insight-zero-muted" : ""}>
                            {money(clamped)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {natures.length > 0 && (
            <div className="u-table-section">
              <h4 className="u-table-title">Pengeluaran per sifat efektif{only}</h4>
              <div className="u-table-wrap">
                <table className="u-table" aria-label="Ringkasan pengeluaran per sifat efektif">
                  <thead>
                    <tr>
                      <th scope="col">Sifat efektif</th>
                      <th scope="col">Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {natures.map((nature) => {
                      const rawSpend = BigInt(nature.spendingMinor);
                      const clamped = clampSpendingMinor(nature.spendingMinor);
                      const refCnt = BigInt(nature.refundCount ?? "0");
                      return (
                        <tr key={nature.key}>
                          <th scope="row">
                            <strong>{nature.name}</strong>
                            <small className="u-cell-sub">
                              {nature.expenseCount}x pengeluaran
                              {(rawSpend < 0n || refCnt > 0n)
                                ? ` · ${refCnt > 0n ? `Refund ${nature.refundCount}x` : "Refund"}${rawSpend < 0n ? ` · Bersih ${formatMinor(nature.spendingMinor, nature.currency, nature.exponent)} (dibatasi ${formatMinor("0", nature.currency, nature.exponent)})` : ""}`
                                : ""}
                            </small>
                          </th>
                          <td className={BigInt(clamped) === 0n ? "insight-zero-muted" : ""}>
                            {money(clamped)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="insight-note insight-activity-meta">
        <span>
          Pembanding:{" "}
          {["custom", "last_7_days", "last_30_days"].includes(periodKind)
            ? "Interval sebelumnya dengan jumlah hari yang sama."
            : "Blok kalender sebelumnya secara penuh."}{" "}
          Net = pemasukan − belanja (bukan pertumbuhan total aset).{" "}
          {data.origins.length > 0 && (
            <>
              Sumber pencatatan:{" "}
              {data.origins
                .map((r) => `${originLabel(r.key)} ${formatMinor(r.spendingMinor, currency, summary.exponent)}`)
                .join(" · ")}
              . Setiap transaksi dihitung sekali; proposal otomatisasi belum dikonfirmasi tidak dihitung.{" "}
            </>
          )}
        </span>
        <span className="insight-transfer-meta">
          Transfer: <ReportMoney value={summary.transferPrincipalMinor} currency={currency} exponent={summary.exponent} suffix="." />
        </span>
      </p>
    </div>
  );
}
