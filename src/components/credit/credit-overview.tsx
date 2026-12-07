"use client";

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import type { financeSnapshot } from "@/lib/finance/summary";
import { formatMinor } from "@/lib/finance/format";
import { sortNamed } from "@/lib/list-order";
import { creditBillsDue, receivablesSummary } from "@/lib/domain/home-briefing";
import { creditFacilities, creditTotals } from "@/lib/domain/credit-overview";
import { PageHeading, shortDate } from "../shared/ui/ui";
import { PageTabs } from "../shared/layout/page-tabs";
import { ExcelStatusBar } from "../shared/layout/excel-status-bar";
import { ICON_SM } from "../shared/ui/icon-size";
import { CreateCreditFacilityDialog } from "./create-credit-facility-dialog";
import { Facilities } from "./credit-facility-card";
import { Installments } from "./credit-installments-table";
import { Receivables } from "./receivables-section";

type Snapshot = Awaited<ReturnType<typeof financeSnapshot>>;

export function CreditOverview({ snapshot }: { snapshot: Snapshot }) {
  const [creatingCredit, setCreatingCredit] = useState(false);
  const { assets, throughDay } = snapshot;
  const facilities = creditFacilities(assets);
  const horizon = shortDate(throughDay);
  const relevant = sortNamed(
    snapshot.currencies,
    (entry) => entry.currency,
    (entry) => entry.currency
  ).filter(
    (entry) =>
      facilities.some((item) => item.asset.currency === entry.currency) ||
      receivablesSummary(assets, entry.currency).totalMinor !== 0n ||
      assets.some((asset) => asset.currency === entry.currency && asset.assetClass === "receivable")
  );

  const primary = relevant[0] ?? snapshot.currencies[0];
  const pCurr = primary?.currency ?? "IDR";
  const pExp = primary?.exponent ?? 0;

  const totalReceivablesBig = relevant.reduce(
    (sum, entry) => sum + BigInt(receivablesSummary(assets, entry.currency).totalMinor),
    0n
  );
  const totalBillsBig = relevant.reduce((sum, entry) => sum + BigInt(entry.creditDebtMinor), 0n);
  const totalDebtBig = relevant.reduce((sum, entry) => sum + BigInt(entry.liabilitiesMinor), 0n);

  const heading = (
    <PageHeading
      title="Kredit & Talangan"
      summary={
        <>
          <span>
            Tagihan Berjalan: <strong>{formatMinor(totalBillsBig.toString(), pCurr, pExp)}</strong>
          </span>
          <span aria-hidden="true">|</span>
          <span>
            Piutang Teman:{" "}
            <strong>{formatMinor(totalReceivablesBig.toString(), pCurr, pExp)}</strong>
          </span>
        </>
      }
      actions={
        <button
          type="button"
          className="button-primary"
          onClick={() => setCreatingCredit(true)}
        >
          <Plus size={ICON_SM} weight="bold" aria-hidden="true" />
          <span>Tambah Kredit / PayLater</span>
        </button>
      }
    />
  );

  const compactSummaryStrip =
    relevant.length > 0 ? (
      <div className="credit-currencies" data-tour="credit-summary">
        {relevant.map((entry) => {
          const money = (value: string | bigint) =>
            formatMinor(value, entry.currency, entry.exponent);
          const totals = creditTotals(assets, entry.currency, throughDay);
          const nearest = creditBillsDue(assets, entry.currency, throughDay).nearest;
          const receivables = receivablesSummary(assets, entry.currency);
          return (
            <section
              className="credit-summary-strip"
              key={entry.currency}
              aria-label={`Ringkasan kredit ${entry.currency}`}
            >
              <div className="credit-summary-cell">
                <span className="credit-summary-label">Sisa seluruh utang ({entry.currency})</span>
                <strong className="credit-summary-val pnl-negative">
                  {money(entry.liabilitiesMinor)}
                </strong>
                <small className="credit-summary-sub">
                  {totals.facilityCount} fasilitas · termasuk cicilan
                </small>
              </div>
              <div className="credit-summary-cell">
                <span className="credit-summary-label">Tagihan s.d. {horizon}</span>
                <strong className="credit-summary-val">{money(entry.creditDebtMinor)}</strong>
                <small className="credit-summary-sub">
                  {nearest
                    ? `${shortDate(nearest.dueIso)} · ${nearest.names.join(", ")}`
                    : "Tidak ada tagihan 30 hari"}
                </small>
              </div>
              <div className="credit-summary-cell">
                <span className="credit-summary-label">Sisa limit</span>
                <strong className="credit-summary-val">{money(totals.availableLimitMinor)}</strong>
                <small className="credit-summary-sub">
                  {totals.limitKnownCount
                    ? `Dari ${totals.limitKnownCount} fasilitas aktif`
                    : "Limit belum diatur"}
                </small>
              </div>
              <div className="credit-summary-cell">
                <span className="credit-summary-label">Piutang terbuka</span>
                <strong className="credit-summary-val pnl-positive">
                  {money(receivables.totalMinor)}
                </strong>
                <small className="credit-summary-sub">
                  {receivables.openCount
                    ? `${receivables.openCount} akun menunggu pelunasan`
                    : "Tidak ada piutang terbuka"}
                </small>
              </div>
            </section>
          );
        })}
      </div>
    ) : undefined;

  return (
    <div className="page credit-page">
      <PageTabs
        label="Tampilan Kredit & Talangan"
        heading={heading}
        shared={compactSummaryStrip}
        tabs={[
          {
            id: "kredit",
            label: "Kredit & PayLater",
            panel: (
              <Facilities
                facilities={facilities}
                onAddCredit={() => setCreatingCredit(true)}
              />
            ),
          },
          { id: "cicilan", label: "Cicilan", panel: <Installments facilities={facilities} /> },
          {
            id: "piutang",
            label: "Piutang & talangan",
            panel: (
              <Receivables
                assets={assets}
                currencies={relevant.map((entry) => entry.currency)}
              />
            ),
          },
        ]}
      />

      <ExcelStatusBar
        rowCount={facilities.length}
        totalIn={formatMinor(totalReceivablesBig.toString(), pCurr, pExp)}
        totalOut={formatMinor(totalBillsBig.toString(), pCurr, pExp)}
        customNetLabel="Total Seluruh Utang"
        customNetValue={formatMinor(totalDebtBig.toString(), pCurr, pExp)}
        isNetNegative={totalDebtBig > 0n}
      />

      {creatingCredit && (
        <CreateCreditFacilityDialog onClose={() => setCreatingCredit(false)} />
      )}
    </div>
  );
}
