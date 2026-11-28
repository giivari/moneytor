"use client";

import { formatMinor } from "@/lib/finance/format";
import { installmentContracts, type CreditFacility } from "@/lib/domain/credit-overview";
import { CreditDetail } from "../shared/ui/entity-details";
import { Amount, Card, Chip, monthLabel } from "../shared/ui/ui";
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
    <Card title="Kontrak cicilan aktif" meta={`${contracts.length} kontrak berjalan`}>
      <div className="credit-contract-head" aria-hidden="true">
        <span>Fasilitas Kredit</span>
        <span>Tenor</span>
        <span>Periode Kontrak</span>
        <span>Tagihan / Bln</span>
        <span>Total Kontrak</span>
      </div>
      <ul className="ui-rows">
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
              className="credit-contract-row"
            >
              <div className="ui-row-copy">
                <InspectorRowButton>
                  <strong>{asset.displayName}</strong>
                </InspectorRowButton>
                <small>
                  {contract.upcomingCount
                    ? `${contract.upcomingCount} bulan tersisa di jadwal`
                    : "Seluruh bulan sudah lewat"}
                </small>
              </div>
              <span className="credit-contract-tenor">
                <Chip tone="warning">{contract.count} bulan</Chip>
              </span>
              <span className="credit-contract-period">
                {monthLabel(contract.firstPeriod)} – {monthLabel(contract.lastPeriod)}
              </span>
              <Amount value={money(contract.monthlyMinor)} />
              <Amount value={money(contract.totalMinor)} level="entity" />
            </InspectorRow>
          );
        })}
      </ul>
      <p className="ui-muted ui-card-body credit-note">
        Status bayar tiap bulan dihitung dari saldo akun kredit, bukan dari jadwal.
      </p>
    </Card>
  );
}
