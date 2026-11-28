"use client";

import type { FinancialHealthRatios } from "@/lib/analytics/cashflow-metrics";
import type { insightsCurrency } from "@/lib/analytics/presentation";
import { dayLabel, percentageLabel, plotPercent } from "@/lib/analytics/presentation";
import { formatShortDueIso } from "@/lib/domain/credit";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { SectionHeading } from "../../shared/ui/section-heading";

type CreditAndBillsData = ReturnType<typeof insightsCurrency>["creditAndBills"];

type CreditFacilityCardProps = {
  cb: CreditAndBillsData;
  opSpending: bigint;
  opIncome: bigint;
  liquidMinor: bigint | null;
  ratios: FinancialHealthRatios;
  mobile: boolean;
  money: (val: string | bigint) => string;
};

export function CreditFacilityCard({
  cb,
  opSpending,
  opIncome,
  liquidMinor,
  ratios,
  mobile,
  money,
}: CreditFacilityCardProps) {
  const facilities = cb?.facilities ?? [];
  const creditSpend = BigInt(cb?.creditSpendingMinor ?? "0");
  const cashSpend = cb ? BigInt(cb.cashSpendingMinor) : opSpending;
  const creditRepay = BigInt(cb?.creditRepaymentMinor ?? "0");
  const currentCycleBills = BigInt(cb?.currentCycleBillsMinor ?? "0");
  const nextCycleBills = BigInt(cb?.nextCycleBillsMinor ?? "0");
  const limitedFacilities = facilities.filter((f) => f.availableLimitMinor !== null && BigInt(f.limitMinor) > 0n);
  const totalAvailableLimit = limitedFacilities.reduce((sum, f) => sum + BigInt(f.availableLimitMinor ?? "0"), 0n);
  const { totalDebt, debtToIncomeBps, debtToLiquidBps, cashCoverageBps } = ratios;

  return (
    <section className="surface insight-panel insight-credit-card" aria-label="Fasilitas Kredit">
      <SectionHeading
        title="Fasilitas Kredit"
        helper="Pemakaian limit, siklus jatuh tempo, dan pelunasan akun kredit."
      />

      <div className="insight-compact-kpis">
        <div>
          <span>Belanja Kas / Debit</span>
          <strong>
            <FinancialAmount as="span" value={money(cashSpend)} className="insight-money" />
          </strong>
        </div>
        <div>
          <span>Belanja via Kredit</span>
          <strong className={creditSpend > 0n ? "insight-negative" : ""}>
            <FinancialAmount as="span" value={money(creditSpend)} className="insight-money" />
          </strong>
          {cb && BigInt(cb.creditExpenseCount) > 0n && <small>{cb.creditExpenseCount}x transaksi</small>}
        </div>
        <div>
          <span>Pelunasan Kredit</span>
          <strong className={creditRepay > 0n ? "insight-positive" : ""}>
            <FinancialAmount as="span" value={money(creditRepay)} className="insight-money" />
          </strong>
          {cb && BigInt(cb.creditRepaymentCount) > 0n && <small>{cb.creditRepaymentCount}x pelunasan</small>}
        </div>
      </div>

      <div className="insight-credit-ratios-strip">
        <div className="insight-credit-ratio-box">
          <span className="insight-ratio-label">Beban thd Pemasukan (DTI)</span>
          <strong
            className={
              debtToIncomeBps !== null && debtToIncomeBps > 3000n
                ? "insight-negative"
                : "insight-positive"
            }
          >
            {debtToIncomeBps !== null ? percentageLabel(debtToIncomeBps.toString()) : "—"}
          </strong>
          <small className="u-cell-sub">
            {opIncome > 0n
              ? `Kewajiban ${money(totalDebt)} dari pemasukan ${money(opIncome)} (Aman < 30%)`
              : "Belum ada pemasukan pada periode ini"}
          </small>
        </div>
        <div className="insight-credit-ratio-box">
          <span className="insight-ratio-label">Beban thd Dana Kas Likuid</span>
          <strong
            className={
              debtToLiquidBps !== null && debtToLiquidBps > 10000n
                ? "insight-negative"
                : "insight-positive"
            }
          >
            {debtToLiquidBps !== null ? percentageLabel(debtToLiquidBps.toString()) : "—"}
          </strong>
          <small className="u-cell-sub">
            {liquidMinor !== null && liquidMinor > 0n
              ? totalDebt > 0n
                ? `Kas saat ini (${money(liquidMinor)}) menutup ${percentageLabel(cashCoverageBps?.toString() ?? "0")} kewajiban`
                : "Tidak ada beban kredit aktif"
              : "Data saldo kas likuid belum tersedia"}
          </small>
        </div>
      </div>

      {facilities.length > 0 && (
        <div className="u-table-wrap insight-table-gap">
          {mobile ? (
            <table className="u-table" aria-label="Daftar fasilitas kredit">
              <thead>
                <tr>
                  <th scope="col">Fasilitas &amp; limit</th>
                  <th scope="col">Tagihan</th>
                </tr>
              </thead>
              <tbody>
                {facilities.map((fac) => {
                  const curBill = BigInt(fac.currentBillMinor);
                  const nextBill = BigInt(fac.nextBillMinor);
                  const unpaid = BigInt(fac.totalUnpaidMinor);
                  const limit = BigInt(fac.limitMinor);
                  const usedPct = limit > 0n ? plotPercent(unpaid, limit) : 0;
                  return (
                    <tr key={fac.id}>
                      <th scope="row">
                        <strong>{fac.name}</strong>
                        {!fac.isActive && <em className="u-pill">Diarsipkan</em>}
                        <small className="u-cell-sub">
                          {fac.availableLimitMinor !== null && limit > 0n
                            ? `Sisa limit ${money(fac.availableLimitMinor)} (plafon ${usedPct}%)`
                            : "Bebas tagihan"}
                        </small>
                      </th>
                      <td className={curBill > 0n ? "insight-negative" : "insight-positive"}>
                        {curBill > 0n ? (
                          <FinancialAmount as="span" value={money(curBill)} />
                        ) : (
                          "Lunas"
                        )}
                        <small className="u-cell-sub">
                          {formatShortDueIso(fac.currentDueIso)}
                          {nextBill > 0n ? ` · Depan: ${money(nextBill)}` : ""}
                        </small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {facilities.length > 1 && (
                <tfoot>
                  <tr>
                    <th scope="row">Total {facilities.length} fasilitas kredit</th>
                    <td className={currentCycleBills > 0n ? "insight-negative" : "insight-positive"}>
                      {currentCycleBills > 0n ? (
                        <FinancialAmount as="span" value={money(currentCycleBills)} />
                      ) : (
                        "Lunas"
                      )}
                      {nextCycleBills > 0n && (
                        <small className="u-cell-sub">Depan: {money(nextCycleBills)}</small>
                      )}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            <table className="u-table" aria-label="Daftar fasilitas kredit">
              <thead>
                <tr>
                  <th scope="col">Fasilitas</th>
                  <th scope="col">Sisa limit</th>
                  <th scope="col">Tagihan terdekat</th>
                  <th scope="col">Periode depan</th>
                </tr>
              </thead>
              <tbody>
                {facilities.map((fac) => {
                  const curBill = BigInt(fac.currentBillMinor);
                  const nextBill = BigInt(fac.nextBillMinor);
                  const unpaid = BigInt(fac.totalUnpaidMinor);
                  const limit = BigInt(fac.limitMinor);
                  const usedPct = limit > 0n ? plotPercent(unpaid, limit) : 0;
                  const facIncomeBps = opIncome > 0n && unpaid > 0n ? (unpaid * 10000n) / opIncome : null;
                  const facLiquidBps =
                    liquidMinor !== null && liquidMinor > 0n && unpaid > 0n ? (unpaid * 10000n) / liquidMinor : null;
                  return (
                    <tr key={fac.id}>
                      <th scope="row">
                        <strong>{fac.name}</strong>
                        {!fac.isActive && <em className="u-pill">Diarsipkan</em>}
                        <small className="u-cell-sub">
                          {facIncomeBps !== null
                            ? `${percentageLabel(facIncomeBps.toString())} pemasukan`
                            : ""}
                          {facIncomeBps !== null && facLiquidBps !== null ? " · " : ""}
                          {facLiquidBps !== null
                            ? `${percentageLabel(facLiquidBps.toString())} kas likuid`
                            : ""}
                          {facIncomeBps === null && facLiquidBps === null
                            ? limit > 0n
                              ? `Plafon terpakai ${usedPct}%`
                              : "Bebas tagihan"
                            : ""}
                        </small>
                      </th>
                      <td className="insight-zero-muted">
                        {fac.availableLimitMinor !== null && limit > 0n ? (
                          <>
                            <FinancialAmount as="span" value={money(fac.availableLimitMinor)} />
                            <small className="u-cell-sub">
                              dari {money(limit)} (plafon {usedPct}%)
                            </small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={curBill > 0n ? "insight-negative" : "insight-positive"}>
                        {curBill > 0n ? <FinancialAmount as="span" value={money(curBill)} /> : "Lunas"}
                        <small className="u-cell-sub">{formatShortDueIso(fac.currentDueIso)}</small>
                      </td>
                      <td className={nextBill === 0n ? "insight-zero-muted" : ""}>
                        <FinancialAmount as="span" value={money(nextBill)} />
                        <small className="u-cell-sub">{formatShortDueIso(fac.nextDueIso)}</small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {facilities.length > 1 && (
                <tfoot>
                  <tr>
                    <th scope="row">Total {facilities.length} fasilitas kredit</th>
                    <td className="insight-zero-muted">
                      {limitedFacilities.length > 0 ? (
                        <FinancialAmount as="span" value={money(totalAvailableLimit)} />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={currentCycleBills > 0n ? "insight-negative" : "insight-positive"}>
                      {currentCycleBills > 0n ? <FinancialAmount as="span" value={money(currentCycleBills)} /> : "Lunas"}
                    </td>
                    <td className={nextCycleBills === 0n ? "insight-zero-muted" : ""}>
                      <FinancialAmount as="span" value={money(nextCycleBills)} />
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>
      )}

      <p className="insight-note insight-card-footer">
        {totalDebt > 0n ? (
          <>
            Kewajiban kredit aktif{" "}
            <FinancialAmount as="span" value={money(totalDebt)} className="insight-money" />
            . Rasio beban utang: <strong>{debtToIncomeBps !== null ? percentageLabel(debtToIncomeBps.toString()) : "—"}</strong>{" "}
            dari pemasukan · <strong>{debtToLiquidBps !== null ? percentageLabel(debtToLiquidBps.toString()) : "—"}</strong>{" "}
            dari kas likuid.
          </>
        ) : (
          <>Tidak ada tagihan kredit berjalan atau pinjaman aktif pada periode ini.</>
        )}
      </p>
    </section>
  );
}

type BillsObligationsCardProps = {
  cb: CreditAndBillsData;
  money: (val: string | bigint) => string;
};

export function BillsObligationsCard({ cb, money }: BillsObligationsCardProps) {
  const billCatSpend = BigInt(cb?.billCategorySpendingMinor ?? "0");
  const billCatCount = cb?.billCategoryCount ?? "0";
  const billCategories = cb?.billCategories ?? [];
  const openObs = cb?.obligations ?? [];
  const openObsTotal = BigInt(cb?.openObligationsMinor ?? "0");
  const settledObsCount = cb?.settledInPeriodCount ?? 0;
  const settledObsTotal = BigInt(cb?.settledInPeriodMinor ?? "0");

  return (
    <section className="surface insight-panel insight-bills-card" aria-label="Tagihan dan Kewajiban">
      <SectionHeading
        title="Tagihan & Kewajiban"
        helper="Kewajiban jatuh tempo di Rencana serta realisasi belanja kategori tagihan & utilitas."
      />

      {(openObs.length > 0 || settledObsCount > 0) && (
        <div className="u-table-wrap">
          <table className="u-table" aria-label="Kewajiban aktif dan tagihan belum lunas">
            <thead>
              <tr>
                <th scope="col">Kewajiban Rencana</th>
                <th scope="col">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {openObs.slice(0, 5).map((ob) => (
                <tr key={ob.id}>
                  <th scope="row">
                    <strong>{ob.title}</strong>
                    <small className="u-cell-sub">
                      {ob.labelName} · Jatuh tempo {dayLabel(ob.dueOn)}
                    </small>
                  </th>
                  <td className="insight-negative">
                    <FinancialAmount as="span" value={money(ob.amountMinor)} />
                  </td>
                </tr>
              ))}
              {settledObsCount > 0 && (
                <tr>
                  <th scope="row">
                    <strong>Kewajiban dilunasi periode ini</strong>
                    <small className="u-cell-sub">{settledObsCount} kewajiban selesai</small>
                  </th>
                  <td className="insight-positive">
                    <FinancialAmount as="span" value={money(settledObsTotal)} />
                  </td>
                </tr>
              )}
            </tbody>
            {openObs.length > 1 && (
              <tfoot>
                <tr>
                  <th scope="row">Total kewajiban belum lunas</th>
                  <td className="insight-negative">
                    <FinancialAmount as="span" value={money(openObsTotal)} />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {billCatSpend > 0n && (
        <div className={`u-table-wrap${openObs.length > 0 || settledObsCount > 0 ? " insight-table-gap" : ""}`}>
          <table className="u-table" aria-label="Realisasi pengeluaran kategori tagihan dan utilitas">
            <thead>
              <tr>
                <th scope="col">Tagihan &amp; utilitas tercatat</th>
                <th scope="col">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {billCategories.length > 0 ? (
                billCategories.map((cat) => (
                  <tr key={cat.key}>
                    <th scope="row">
                      <strong>{cat.name}</strong>
                      {cat.archived && <em className="u-pill">Diarsipkan</em>}
                      <small className="u-cell-sub">{cat.expenseCount}x transaksi</small>
                    </th>
                    <td>
                      <FinancialAmount as="span" value={money(cat.spendingMinor)} />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <th scope="row">
                    <strong>Kategori tagihan &amp; utilitas</strong>
                    <small className="u-cell-sub">{billCatCount}x transaksi</small>
                  </th>
                  <td>
                    <FinancialAmount as="span" value={money(billCatSpend)} />
                  </td>
                </tr>
              )}
            </tbody>
            {billCategories.length > 1 && (
              <tfoot>
                <tr>
                  <th scope="row">Total tagihan &amp; utilitas</th>
                  <td>
                    <FinancialAmount as="span" value={money(billCatSpend)} />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      <p className="insight-note insight-card-footer">
        {openObsTotal > 0n || billCatSpend > 0n ? (
          <>
            Total kewajiban terbuka &amp; tagihan tercatat{" "}
            <FinancialAmount as="span" value={money(openObsTotal + billCatSpend)} className="insight-money" />.
          </>
        ) : (
          <>Semua kewajiban operasional &amp; tagihan tercatat telah terlunasi.</>
        )}
      </p>
    </section>
  );
}
