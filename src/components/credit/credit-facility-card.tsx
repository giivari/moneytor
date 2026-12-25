"use client";

import { Plus } from "@phosphor-icons/react";
import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor } from "@/lib/finance/format";
import { creditUtilizationPercent } from "@/lib/domain/credit";
import { billPayment, type CreditFacility } from "@/lib/domain/credit-overview";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { CreditDetail, creditStatusLabel } from "../shared/ui/entity-details";
import { Amount, Card, Chip, shortDate } from "../shared/ui/ui";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { PayBillButton, RepayDebtButton } from "../pay-bill-button";
import { ICON_SM } from "../shared/ui/icon-size";

const provider = (asset: FinanceAsset) => asset.providerName ?? asset.assetTypeName;

function FacilityCard({ facility }: { facility: CreditFacility }) {
  const { asset, bills, status } = facility;
  const money = (value: bigint) => formatMinor(value, asset.currency, asset.exponent);
  const state = creditStatusLabel[status];
  const payment = billPayment(facility);
  const used = creditUtilizationPercent(bills.totalUnpaidMinor, bills.limitMinor);
  const mark = resolveProviderMark(asset.providerName, asset.displayName, "coral");

  return (
    <InspectorRow
      as="div"
      id={`credit:${asset.id}`}
      title={asset.displayName}
      subtitle="Rincian fasilitas kredit"
      detail={<CreditDetail asset={asset} link={false} />}
      className="ui-card credit-facility"
    >
      <header className="credit-facility-header">
        <div className="credit-facility-identity">
          <ProviderBrandMark mark={mark} />
          <div className="ui-row-copy">
            <InspectorRowButton>
              <strong>{asset.displayName}</strong>
            </InspectorRowButton>
            <small>
              {provider(asset)}
              {asset.safeSuffix ? ` · •••• ${asset.safeSuffix}` : ""}
            </small>
          </div>
        </div>
        <Chip tone={state.tone}>{state.label}</Chip>
      </header>

      <div className="credit-facility-cycle-row">
        <span className="credit-facility-cycle">
          Cetak tgl {bills.cutoffDay} · Jatuh tempo tgl {bills.dueDay}
        </span>
      </div>

      {bills.availableLimitMinor !== null && used !== null && (
        <div className="credit-facility-limit">
          <div>
            <span>Sisa limit</span>
            <Amount value={money(bills.availableLimitMinor)} level="entity" />
          </div>
          <div
            className="ui-meter"
            data-tone={used >= 90 ? "negative" : undefined}
            role="img"
            aria-label={`Terpakai ${used.toLocaleString("id-ID")}% dari limit`}
          >
            <span style={{ width: `${Math.min(100, used)}%` }} />
          </div>
          <small>
            Limit <Amount value={money(bills.limitMinor)} />
          </small>
        </div>
      )}

      <dl className="credit-facility-bills">
        <div>
          <dt>Tagihan {shortDate(bills.currentDueIso)}</dt>
          <dd>
            <Amount
              value={money(bills.currentBillMinor)}
              level="entity"
              tone={bills.currentBillMinor > 0n ? "negative" : ""}
            />
          </dd>
        </div>
        <div>
          <dt>Tagihan {shortDate(bills.nextDueIso)}</dt>
          <dd>
            <Amount value={money(bills.nextBillMinor)} level="entity" />
          </dd>
        </div>
      </dl>

      {(payment || (asset.isActive && bills.totalUnpaidMinor > 0n)) && (
        <div className="credit-facility-actions">
          {payment && (
            <PayBillButton
              assetId={asset.id}
              name={asset.displayName}
              exponent={asset.exponent}
              amountMinor={payment.amountMinor.toString()}
              dueIso={payment.dueIso}
            />
          )}
          {asset.isActive && bills.totalUnpaidMinor > 0n && (
            <RepayDebtButton
              assetId={asset.id}
              name={asset.displayName}
              exponent={asset.exponent}
              amountMinor={bills.totalUnpaidMinor.toString()}
            />
          )}
        </div>
      )}

      <footer className="credit-facility-footer">
        <span>{bills.overpaidMinor > 0n ? "Lebih bayar" : "Sisa seluruh utang"}</span>
        <Amount
          value={money(bills.overpaidMinor > 0n ? bills.overpaidMinor : bills.totalUnpaidMinor)}
          tone={
            bills.overpaidMinor > 0n
              ? "positive"
              : bills.totalUnpaidMinor > 0n
              ? "negative"
              : ""
          }
        />
      </footer>
    </InspectorRow>
  );
}

export function Facilities({
  facilities,
  onAddCredit,
}: {
  facilities: CreditFacility[];
  onAddCredit: () => void;
}) {
  const active = facilities.filter((item) => item.asset.isActive);
  const archived = facilities.filter((item) => !item.asset.isActive);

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
      <div className="credit-grid">
        {active.map((facility) => (
          <FacilityCard key={facility.asset.id} facility={facility} />
        ))}
      </div>
      {archived.length > 0 && (
        <Card title="Diarsipkan" meta="Sisa utangnya tetap dihitung sebagai kewajiban">
          <ul className="ui-rows">
            {archived.map(({ asset, bills }) => (
              <InspectorRow
                key={asset.id}
                id={`credit:${asset.id}`}
                title={asset.displayName}
                subtitle="Rincian fasilitas kredit"
                detail={<CreditDetail asset={asset} link={false} />}
                className="ui-row"
              >
                <div className="ui-row-copy">
                  <InspectorRowButton>
                    <strong>{asset.displayName}</strong>
                  </InspectorRowButton>
                  <small>{provider(asset)}</small>
                </div>
                <Amount
                  value={formatMinor(bills.totalUnpaidMinor, asset.currency, asset.exponent)}
                  tone={bills.totalUnpaidMinor > 0n ? "negative" : ""}
                />
              </InspectorRow>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
