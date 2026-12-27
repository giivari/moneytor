"use client";

import { CalendarBlank, CaretRight, CheckCircle, Plus, WarningCircle } from "@phosphor-icons/react";
import type { FinanceAsset } from "@/lib/finance/types";
import { dayKey } from "@/lib/finance/day-label";
import { formatMinor } from "@/lib/finance/format";
import { creditUtilizationPercent } from "@/lib/domain/credit";
import { billPayment, type CreditFacility } from "@/lib/domain/credit-overview";
import { dueText } from "@/lib/domain/home-tasks";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { Mark } from "../shared/ui/category-mark";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { CreditDetail, creditStatusLabel } from "../shared/ui/entity-details";
import { Amount, Chip, shortDate } from "../shared/ui/ui";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { PayBillButton } from "../pay-bill-button";
import { ICON_SM } from "../shared/ui/icon-size";

/** Jatuh tempo sedekat ini ditandai. */
const SOON_DAYS = 14;
const DAY_MS = 86_400_000;
const provider = (asset: FinanceAsset) => asset.providerName ?? asset.assetTypeName;
const dueSoon = (dueIso: string, today: string) => Date.parse(dueIso) - Date.parse(today) <= SOON_DAYS * DAY_MS;

function PayButton({ facility, brief = false }: { facility: CreditFacility; brief?: boolean }) {
  const { asset } = facility, payment = billPayment(facility);
  if (!payment) return null;
  return <PayBillButton assetId={asset.id} name={asset.displayName} exponent={asset.exponent} amountMinor={payment.amountMinor.toString()} dueIso={payment.dueIso} label={brief ? "Bayar" : undefined} />;
}

/** Satu fasilitas satu baris. Tanggal cetak, tagihan berikutnya, dan Lunasi utang ada di rinciannya. */
function FacilityRow({ facility, today }: { facility: CreditFacility; today: string }) {
  const { asset, bills, status } = facility;
  const money = (value: bigint) => formatMinor(value, asset.currency, asset.exponent);
  const payment = billPayment(facility), used = creditUtilizationPercent(bills.totalUnpaidMinor, bills.limitMinor);
  const state = creditStatusLabel[status], number = asset.safeSuffix ? `••••\u00a0${asset.safeSuffix}` : "";
  const settled = status === "lunas" || status === "lebih-bayar";
  const limit = bills.availableLimitMinor;
  return (
    <InspectorRow id={`credit:${asset.id}`} title={asset.displayName} subtitle="Rincian fasilitas kredit" detail={<CreditDetail asset={asset} link={false} />} className="list-row credit-row">
      <ProviderBrandMark mark={resolveProviderMark(asset.providerName, asset.displayName, "coral")} />
      <div className="credit-name">
        <InspectorRowButton className="list-cut"><strong title={asset.displayName}>{asset.displayName}</strong></InspectorRowButton>
        <small className="wide-only">{number || provider(asset)}</small>
        <small className="list-cut phone-only">{[asset.isActive ? "" : "Diarsipkan", number, settled ? state.label : "", limit !== null ? `Sisa limit ${money(limit)}` : provider(asset)].filter(Boolean).join(" · ")}</small>
      </div>
      <span className="credit-due wide-only">
        {payment ? <>{shortDate(payment.dueIso)} {dueSoon(payment.dueIso, today)
          ? <Chip tone={dueText(payment.dueIso, today).tone}><WarningCircle size={12} weight="fill" aria-hidden="true" />{dueText(payment.dueIso, today).text}</Chip>
          : <small>{dueText(payment.dueIso, today).text}</small>}</>
          : <Chip tone={asset.isActive ? state.tone : "neutral"}>{settled && <CheckCircle size={12} weight="fill" aria-hidden="true" />}{asset.isActive ? state.label : "Diarsipkan"}</Chip>}
      </span>
      <span className="credit-bill wide-only"><Amount value={money(payment?.amountMinor ?? 0n)} /></span>
      <span className="credit-limit wide-only">
        {limit !== null && used !== null ? <>
          <span><Amount value={money(limit)} level="supporting" /><small>{used.toLocaleString("id-ID")}% terpakai</small></span>
          <span className="ui-meter" data-tone={used >= 90 ? "negative" : undefined} role="img" aria-label={`Terpakai ${used.toLocaleString("id-ID")}% dari limit ${money(bills.limitMinor)}`}><span style={{ width: `${Math.min(100, used)}%` }} /></span>
        </> : <small>Limit belum diatur</small>}
      </span>
      <span className="credit-debt"><Amount value={money(bills.overpaidMinor > 0n ? bills.overpaidMinor : bills.totalUnpaidMinor)} tone={bills.overpaidMinor > 0n ? "positive" : ""} /></span>
      <span className="credit-action wide-only"><PayButton facility={facility} /></span>
      <CaretRight className="phone-only" size={ICON_SM} aria-hidden="true" />
    </InspectorRow>
  );
}

/** Ponsel: tagihan yang terbuka, dari yang paling dekat. Di laptop tombolnya ada di baris kartunya. */
function BillsToPay({ facilities, today }: { facilities: CreditFacility[]; today: string }) {
  const bills = facilities.flatMap((facility) => { const payment = billPayment(facility); return payment ? [{ facility, payment }] : []; })
    .sort((a, b) => a.payment.dueIso.localeCompare(b.payment.dueIso));
  if (!bills.length) return null;
  return (
    <section className="mutasi-list phone-only" aria-label="Perlu dibayar">
      <h2 className="list-band">Perlu dibayar</h2>
      <ul className="list-rows">
        {bills.map(({ facility, payment }) => {
          const { asset } = facility, due = dueText(payment.dueIso, today), soon = dueSoon(payment.dueIso, today);
          return <li className="list-row credit-bill-row" key={asset.id}>
            <Mark><CalendarBlank size={ICON_SM} /></Mark>
            <span className="list-copy">
              <span className="list-line"><strong>Tagihan {asset.displayName}</strong><Amount value={formatMinor(payment.amountMinor, asset.currency, asset.exponent)} /></span>
              <small className="list-cut">{soon ? <span className="list-warn"><WarningCircle size={14} weight="fill" aria-hidden="true" />{due.text}</span> : due.text} · {shortDate(payment.dueIso)}</small>
            </span>
            <PayButton facility={facility} brief />
          </li>;
        })}
      </ul>
    </section>
  );
}

export function Facilities({ facilities, onAddCredit }: { facilities: CreditFacility[]; onAddCredit: () => void }) {
  const active = facilities.filter((item) => item.asset.isActive), archived = facilities.filter((item) => !item.asset.isActive);
  const today = dayKey(new Date());

  if (!facilities.length) {
    return (
      <section className="ui-card ui-empty">
        <h2>Belum ada akun kredit</h2>
        <p>
          Tambahkan kartu kredit atau fasilitas PayLater untuk memantau tanggal cetak tagihan, jatuh tempo, sisa limit, dan cicilan bulanan Anda di sini.
        </p>
        <button type="button" className="finance-secondary" onClick={onAddCredit}>
          <Plus size={ICON_SM} weight="bold" aria-hidden="true" />
          <span>Tambah Kredit / PayLater</span>
        </button>
      </section>
    );
  }

  return (
    <div className="credit-stack">
      <BillsToPay facilities={active} today={today} />
      {active.length > 0 && <section className="mutasi-list" aria-label="Kartu dan PayLater">
        <div className="list-head credit-head wide-only" aria-hidden="true"><span>Kartu</span><span>Jatuh tempo</span><span>Tagihan</span><span>Sisa limit dan terpakai</span><span>Sisa utang</span><span /></div>
        <h2 className="list-band phone-only">Kartu &amp; PayLater<span>Sisa utang</span></h2>
        <ul className="list-rows">{active.map((facility) => <FacilityRow key={facility.asset.id} facility={facility} today={today} />)}</ul>
      </section>}
      {archived.length > 0 && <section className="mutasi-list" aria-label="Diarsipkan">
        <h2 className="list-band">Diarsipkan<small>Sisa utangnya tetap dihitung</small></h2>
        <ul className="list-rows">{archived.map((facility) => <FacilityRow key={facility.asset.id} facility={facility} today={today} />)}</ul>
      </section>}
    </div>
  );
}
