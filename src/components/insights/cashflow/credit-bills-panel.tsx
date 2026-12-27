"use client";

import { WarningCircle } from "@phosphor-icons/react";
import type { FinancialHealthRatios } from "@/lib/analytics/cashflow-metrics";
import type { insightsCurrency } from "@/lib/analytics/presentation";
import { wholePercent } from "@/lib/analytics/presentation";
import { AppLink } from "../../shared/layout/app-link";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { ICON_SM } from "../../shared/ui/icon-size";

type CreditAndBills = ReturnType<typeof insightsCurrency>["creditAndBills"];
type Money = (value: string | bigint) => string;
/** Batas aman beban kredit terhadap pemasukan, dalam basis poin. */
const SAFE_BPS = 3000n;

const Warn = ({ children }: { children: string }) => <span className="list-warn"><WarningCircle size={ICON_SM} aria-hidden="true" />{children}</span>;

/** Kartu Kredit: berapa belanja lewat kredit, dan seberapa berat tagihannya dibanding pemasukan. */
export function CreditCardSummary({ cb, spendingMinor, incomeMinor, ratios, thisMonth, money }: {
  cb: CreditAndBills; spendingMinor: bigint; incomeMinor: bigint; ratios: FinancialHealthRatios; thisMonth: boolean; money: Money;
}) {
  const spent = BigInt(cb?.creditSpendingMinor ?? "0"), { totalDebt, debtToIncomeBps } = ratios;
  return <section className="surface insight-figure-card" aria-label="Kredit">
    <header className="card-head"><h2>Kredit</h2><AppLink href="/credit" className="text-link">Buka Kredit</AppLink></header>
    <dl className="insight-figure-pair">
      <div><dt>Belanja lewat kredit</dt><dd><FinancialAmount value={money(spent)} /></dd>
        <dd>{spendingMinor > 0n ? `${wholePercent(spent, spendingMinor)} dari belanja ${thisMonth ? "bulan ini" : "periode ini"}` : "Belum ada belanja"}</dd></div>
      <div><dt title="Semua tagihan kredit yang belum dibayar, termasuk cicilan berikutnya">Tagihan kredit</dt><dd><FinancialAmount value={money(totalDebt)} /></dd>
        <dd>{totalDebt === 0n ? "Tidak ada tagihan" : debtToIncomeBps === null ? "Belum ada pemasukan untuk dibandingkan"
          : debtToIncomeBps > SAFE_BPS ? <Warn>{`${wholePercent(totalDebt, incomeMinor)} dari pemasukan, batas aman 30%`}</Warn> : `${wholePercent(totalDebt, incomeMinor)} dari pemasukan, masih aman`}</dd></div>
    </dl>
  </section>;
}

/** Kartu tagihan dari Rencana. Tagihan kartu kredit ada di kartu sebelahnya, jadi tidak dihitung lagi di sini. */
export function BillsSummary({ cb, today, money }: { cb: NonNullable<CreditAndBills>; /** YYYY-MM-DD, zona Jakarta. */ today: string; money: Money }) {
  const count = cb.openObligationsCount, late = (cb.obligations ?? []).filter((item) => item.status === "open" && item.dueOn < today).length;
  return <section className="surface insight-figure-card" aria-label="Tagihan dan kewajiban">
    <header className="card-head"><h2>Tagihan &amp; kewajiban</h2><AppLink href="/planning?view=tagihan" className="text-link">Buka Rencana</AppLink></header>
    <dl className="insight-figure-pair">
      <div><dt>Belum dibayar, di luar kartu kredit</dt><dd><FinancialAmount value={money(cb.openObligationsMinor)} /></dd>
        <dd>{count === 0 ? "Tidak ada tagihan" : late ? <Warn>{`${count} tagihan, ${late} lewat jatuh tempo`}</Warn> : `${count} tagihan, belum ada yang lewat jatuh tempo`}</dd></div>
    </dl>
  </section>;
}
