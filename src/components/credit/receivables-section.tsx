"use client";

import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor } from "@/lib/finance/format";
import { receivablesSummary } from "@/lib/domain/home-briefing";
import { receivableAccounts } from "@/lib/domain/credit-overview";
import { isSettledReceivable, receivableMark, receivablePerson } from "@/lib/domain/receivables";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { AppLink } from "../shared/layout/app-link";
import { AssetDetail } from "../shared/ui/entity-details";
import { Amount, toneOf } from "../shared/ui/ui";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { SettleReceivableButton } from "../pay-bill-button";

/** Hanya yang belum lunas; yang lunas ada di Aset. */
export function Receivables({ assets, currencies }: { assets: FinanceAsset[]; currencies: string[] }) {
  const lists = currencies
    .map((currency) => ({
      currency,
      items: receivableAccounts(assets, currency).filter((item) => item.status === "terbuka"),
      summary: receivablesSummary(assets, currency),
    }))
    .filter((list) => list.items.length);

  if (!lists.length) {
    if (assets.some(isSettledReceivable)) return (
      <section className="ui-card ui-empty">
        <h2>Semua piutang sudah lunas</h2>
        <p>Rincian dan riwayatnya ada di kelompok Piutang di halaman Aset.</p>
        <AppLink className="finance-secondary" href="/assets">Buka Aset</AppLink>
      </section>
    );
    return (
      <section className="ui-card ui-empty">
        <h2>Belum ada piutang</h2>
        <p>
          Split bill dari menu Catat otomatis membuat akun piutang untuk porsi pembayaran teman yang belum diganti.
        </p>
      </section>
    );
  }

  return (
    <div className="credit-stack">
      {lists.map(({ currency, items, summary }) => {
        const exponent = items[0]?.asset.exponent ?? 0;
        return (
          <section className="mutasi-list" key={currency} aria-label={`Piutang ${currency}`}>
            <h2 className="list-band">Piutang{lists.length > 1 && ` · ${currency}`}<span>{summary.openCount} belum lunas · {formatMinor(summary.totalMinor, currency, exponent)}</span></h2>
            <ul className="list-rows">
              {items.map(({ asset }) => {
                const person = receivablePerson(asset);
                const context = [asset.providerName, asset.isActive ? null : "Diarsipkan"].filter(Boolean).join(" · ");
                return (
                  <InspectorRow
                    key={asset.id}
                    id={`asset:${asset.id}`}
                    title={asset.displayName}
                    subtitle="Rincian piutang & talangan"
                    detail={<AssetDetail asset={asset} />}
                    className="list-row credit-receivable-row"
                  >
                    <ProviderBrandMark mark={receivableMark(asset)} />
                    <div className="credit-name">
                      <InspectorRowButton className="list-cut"><strong title={person}>{person}</strong></InspectorRowButton>
                      <small className="list-cut">{context || "Belum dikembalikan"}</small>
                    </div>
                    <Amount value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)} tone={toneOf(BigInt(asset.balanceMinor))} />
                    {asset.isActive && BigInt(asset.balanceMinor) > 0n && <SettleReceivableButton assetId={asset.id} name={asset.displayName}
                      label={<>Terima<span className="wide-only"> pelunasan</span></>} />}
                  </InspectorRow>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
