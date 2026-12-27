import { AppLink as Link } from "../layout/app-link";
import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor, shortRefCode } from "@/lib/finance/format";
import { computeCreditBills, isReceivableAsset } from "@/lib/domain/credit";
import { accountTypeText } from "@/lib/domain/receivables";
import { installmentContracts, type CreditStatus } from "@/lib/domain/credit-overview";
import { formatBpsRate, parseAssetTerms } from "@/lib/domain/asset-terms";
import { DetailPanel } from "./detail-panel";
import { InspectorFacts } from "./inspector-facts";
import { RepayDebtButton, SettleReceivableButton } from "../../pay-bill-button";
import { Amount, Chip, monthLabel, shortDate, toneOf } from "./ui";

/** Inspector bodies for each entity, rendered on the server and handed to InspectorRow. */

export const creditStatusLabel: Record<CreditStatus, { label: string; tone: "negative" | "warning" | "positive" | "neutral" }> = {
  tagihan: { label: "Tagihan berjalan", tone: "negative" },
  cicilan: { label: "Cicilan berjalan", tone: "warning" },
  lunas: { label: "Lunas", tone: "positive" },
  "lebih-bayar": { label: "Lebih bayar", tone: "positive" },
};

export function CreditDetail({ asset, link = true }: { asset: FinanceAsset; link?: boolean }) {
  const bills = computeCreditBills(asset);
  const money = (value: bigint) => formatMinor(value, asset.currency, asset.exponent);
  const contracts = installmentContracts(asset);
  const currentPeriod = bills.currentDueIso.slice(0, 7);
  const owes = bills.totalUnpaidMinor > 0n;

  return (
    <DetailPanel
      caption="Sisa seluruh utang"
      amount={money(bills.totalUnpaidMinor)}
      tone={owes ? "pnl-negative" : ""}
      link={link ? <Link href="/credit" className="text-link">Buka Kredit</Link> : undefined}
      facts={[
        { label: `Tagihan ${shortDate(bills.currentDueIso)}`, value: money(bills.currentBillMinor) },
        { label: `Tagihan ${shortDate(bills.nextDueIso)}`, value: money(bills.nextBillMinor) },
        ...(bills.availableLimitMinor !== null ? [{ label: "Sisa limit", value: money(bills.availableLimitMinor) }] : []),
        { label: "Cetak / jatuh tempo", value: `Tgl ${bills.cutoffDay} / tgl ${bills.dueDay}` },
        ...(asset.isActive ? [] : [{ label: "Status", value: "Diarsipkan" }]),
      ]}
      action={asset.isActive && owes ? <RepayDebtButton assetId={asset.id} name={asset.displayName} exponent={asset.exponent} amountMinor={bills.totalUnpaidMinor.toString()} /> : undefined}
      fold={{ label: contracts.length > 0 ? "Limit, saldo, dan jadwal cicilan" : "Limit, saldo, dan rincian lain", content: <>
        <InspectorFacts
          items={[
            { label: "Saldo tercatat", value: <Amount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} tone={toneOf(BigInt(asset.balanceMinor))} /> },
            { label: "Cicilan bulan berikutnya", value: <Amount value={money(bills.laterBillMinor)} /> },
            ...(bills.overpaidMinor > 0n ? [{ label: "Lebih bayar", value: <Amount value={money(bills.overpaidMinor)} tone="positive" /> }] : []),
            ...(bills.limitMinor > 0n ? [{ label: "Limit", value: <Amount value={money(bills.limitMinor)} /> }] : []),
            { label: "Nomor akun di moneytor", value: shortRefCode("KRD", asset.id) },
          ]}
        />
        {contracts.map((contract) => (
          <section key={contract.activityId} className="inspector-section">
            <h3>Cicilan {contract.count} bulan · {monthLabel(contract.firstPeriod)} – {monthLabel(contract.lastPeriod)}</h3>
            <ol className="inspector-schedule">
              {contract.rows.map((row) => (
                <li key={row.seq}>
                  <span>
                    {row.seq}. {monthLabel(row.period)}
                    {BigInt(row.interestMinor) > 0n
                      ? ` (Pokok ${money(BigInt(row.principalMinor))} + Bunga ${money(BigInt(row.interestMinor))})`
                      : ""}
                  </span>
                  {row.period < currentPeriod ? <Chip tone="neutral">Lewat</Chip> : <Chip tone="info">Akan ditagih</Chip>}
                  <Amount value={money(BigInt(row.principalMinor) + BigInt(row.interestMinor))} />
                </li>
              ))}
            </ol>
          </section>
        ))}
        {contracts.length > 0 && <p className="ui-muted inspector-note">Status bayar tiap bulan dihitung dari saldo akun, bukan dari jadwal.</p>}
      </> }}
    />
  );
}

export function AssetDetail({ asset, link = "/assets" }: { asset: FinanceAsset; link?: string | null }) {
  const money = (value: string) => formatMinor(value, asset.currency, asset.exponent);
  const terms = parseAssetTerms(asset.note);
  const receivable = isReceivableAsset(asset);

  return (
    <DetailPanel
      caption={receivable ? "Sisa piutang" : "Saldo tercatat"}
      amount={money(asset.balanceMinor)}
      tone={BigInt(asset.balanceMinor) < 0n ? "pnl-negative" : ""}
      link={link ? <Link href={link} className="text-link">Buka Aset</Link> : undefined}
      facts={[
        { label: "Jenis", value: accountTypeText(asset) },
        ...(terms.adminFeeMinor > 0n ? [{ label: "Biaya admin", value: `${money(terms.adminFeeMinor.toString())}/bln` }] : []),
        { label: "Bisa dipakai belanja", value: asset.normallySpendable && !receivable ? "Ya" : "Tidak" },
        ...(asset.isActive ? [] : [{ label: "Status", value: "Diarsipkan" }]),
      ]}
      action={asset.isActive && receivable && BigInt(asset.balanceMinor) > 0n ? <SettleReceivableButton assetId={asset.id} name={asset.displayName} exponent={asset.exponent} amountMinor={asset.balanceMinor} /> : undefined}
      fold={{ label: "Saldo awal, bunga, dan rincian lain", content: <InspectorFacts
        items={[
          { label: "Saldo awal", value: <Amount value={money(asset.openingMinor)} /> },
          { label: "Suku bunga tahunan", value: terms.interestRateBps > 0 ? `${formatBpsRate(terms.interestRateBps)} (pajak ${formatBpsRate(terms.interestTaxBps)})` : "Tanpa bunga" },
          { label: "Penyedia", value: asset.providerName || "—" },
          { label: "Dana likuid", value: asset.normallyLiquid ? "Ya" : "Tidak" },
          { label: "Nomor akun di moneytor", value: shortRefCode("AKN", asset.id) },
        ]}
      /> }}
    />
  );
}
