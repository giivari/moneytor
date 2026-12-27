"use client";

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import type { financeSnapshot } from "@/lib/finance/summary";
import { formatMinor } from "@/lib/finance/format";
import { sortNamed } from "@/lib/list-order";
import { creditBillsDue, receivablesSummary } from "@/lib/domain/home-briefing";
import { creditFacilities, creditTotals } from "@/lib/domain/credit-overview";
import { isReceivableAsset } from "@/lib/domain/credit";
import { isSettledReceivable } from "@/lib/domain/receivables";
import { shortDate } from "../shared/ui/ui";
import type { PageHeaderProps } from "../shared/layout/page-header";
import { PageViews } from "../shared/layout/page-views";
import { ICON_MD } from "../shared/ui/icon-size";
import { Kpis, type KpiSet } from "../shared/ui/kpis";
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
      assets.some((asset) => asset.currency === entry.currency && isReceivableAsset(asset) && !isSettledReceivable(asset))
  );

  const sets: KpiSet[] = relevant.map((entry) => {
    const money = (value: string | bigint) => formatMinor(value, entry.currency, entry.exponent);
    const totals = creditTotals(assets, entry.currency, throughDay), receivables = receivablesSummary(assets, entry.currency);
    const nearest = creditBillsDue(assets, entry.currency, throughDay).nearest;
    return { id: entry.currency, name: `Ringkasan kredit ${entry.currency}`, suffix: relevant.length > 1 ? ` · ${entry.currency}` : "", figures: [
      { label: "Sisa seluruh utang", value: money(entry.liabilitiesMinor), note: `${totals.facilityCount} fasilitas, termasuk cicilan`, about: "Seluruh kewajiban kredit, termasuk cicilan bulan-bulan berikutnya." },
      { label: `Tagihan s.d. ${horizon}`, value: money(entry.creditDebtMinor), about: nearest ? `Paling dekat ${shortDate(nearest.dueIso)}: ${nearest.names.join(", ")}.` : "Tidak ada tagihan sampai tanggal itu." },
      { label: "Sisa limit", value: money(totals.availableLimitMinor), about: totals.limitKnownCount ? `Dari ${totals.limitKnownCount} fasilitas aktif yang limitnya diisi.` : "Limit belum diatur." },
      { label: "Piutang terbuka", value: money(receivables.totalMinor), about: receivables.openCount ? `${receivables.openCount} orang belum mengembalikan.` : "Tidak ada piutang terbuka." },
    ] };
  });
  const heading: PageHeaderProps = {
    title: "Kredit",
    summary: sets.length > 0 && <Kpis tour="credit-summary" sets={sets} />,
    actions: [{ label: "Tambah Kredit / PayLater", icon: <Plus size={ICON_MD} aria-hidden="true" />, onClick: () => setCreatingCredit(true) }],
  };

  return (
    <div className="page credit-page">
      <PageViews
        heading={heading}
        panels={[
          <Facilities key="kartu" facilities={facilities} onAddCredit={() => setCreatingCredit(true)} />,
          <Installments key="cicilan" facilities={facilities} />,
          <Receivables key="piutang" assets={assets} currencies={relevant.map((entry) => entry.currency)} />,
        ]}
      />

      {creatingCredit && (
        <CreateCreditFacilityDialog onClose={() => setCreatingCredit(false)} />
      )}
    </div>
  );
}
