"use client";

import { formatMinor } from "@/lib/finance/format";
import { installmentContracts, type CreditFacility } from "@/lib/domain/credit-overview";
import { CreditDetail } from "../shared/ui/entity-details";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { Amount, monthLabel } from "../shared/ui/ui";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";

export function Installments({ facilities }: { facilities: CreditFacility[] }) {
  const contracts = facilities.flatMap((facility) =>
    installmentContracts(facility.asset).map((contract) => ({ facility, contract }))
  );
  if (!contracts.length) {
    return (
      <section className="ui-card ui-empty">
        <h2>Belum ada cicilan terjadwal</h2>
        <p>
          Pembelian cicilan dari Catat (Pengeluaran dari akun kredit, dengan tenor) membuat jadwal di sini. Seluruh pokok dan bunganya sudah dibukukan saat pembelian.
        </p>
      </section>
    );
  }
  return (
    <section className="mutasi-list" aria-label="Kontrak cicilan aktif">
      <h2 className="list-band phone-only">Kontrak cicilan aktif<span>Total</span></h2>
      <div className="list-head credit-contract-head wide-only" aria-hidden="true">
        <span>Kartu</span>
        <span>Tenor</span>
        <span>Periode</span>
        <span>Tagihan per bulan</span>
        <span>Total kontrak</span>
      </div>
      <ul className="list-rows">
        {contracts.map(({ facility, contract }) => {
          const { asset } = facility;
          const money = (value: bigint) => formatMinor(value, asset.currency, asset.exponent);
          return (
            <InspectorRow
              key={`${asset.id}:${contract.activityId}`}
              id={`credit:${asset.id}`}
              title={asset.displayName}
              subtitle="Rincian fasilitas kredit"
              detail={<CreditDetail asset={asset} link={false} />}
              className="list-row credit-contract-row"
            >
              <ProviderBrandMark mark={resolveProviderMark(asset.providerName, asset.displayName, "coral")} />
              <div className="credit-name">
                <InspectorRowButton className="list-cut"><strong title={asset.displayName}>{asset.displayName}</strong></InspectorRowButton>
                <small className="list-cut phone-only">{contract.upcomingCount} dari {contract.count} bulan lagi · {money(contract.monthlyMinor)}/bln</small>
              </div>
              <span className="wide-only">{contract.upcomingCount ? `${contract.upcomingCount} dari ${contract.count} bulan lagi` : `${contract.count} bulan, sudah lewat`}</span>
              <span className="wide-only">{monthLabel(contract.firstPeriod)} – {monthLabel(contract.lastPeriod)}</span>
              <span className="wide-only"><Amount value={money(contract.monthlyMinor)} /></span>
              <Amount value={money(contract.totalMinor)} />
            </InspectorRow>
          );
        })}
      </ul>
      <p className="ui-muted ui-card-body credit-note">
        Status bayar tiap bulan dihitung dari saldo akun kredit, bukan dari jadwal.
      </p>
    </section>
  );
}
