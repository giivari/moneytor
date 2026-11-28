"use client";

import type { FinanceAsset } from "@/lib/finance/types";
import { formatMinor } from "@/lib/finance/format";
import { receivablesSummary } from "@/lib/domain/home-briefing";
import { receivableAccounts } from "@/lib/domain/credit-overview";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { AssetDetail } from "../shared/ui/entity-details";
import { Amount, Card, Chip, toneOf } from "../shared/ui/ui";
import { InspectorRow, InspectorRowButton } from "../shared/ui/inspector";
import { SettleReceivableButton } from "../pay-bill-button";

const provider = (asset: FinanceAsset) => asset.providerName ?? asset.assetTypeName;

export function Receivables({ assets, currencies }: { assets: FinanceAsset[]; currencies: string[] }) {
  const lists = currencies
    .map((currency) => ({
      currency,
      items: receivableAccounts(assets, currency),
      summary: receivablesSummary(assets, currency),
    }))
    .filter((list) => list.items.length);

  if (!lists.length) {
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
          <Card
            key={currency}
            title={`Split Bill & Piutang Teman · ${currency}`}
            meta={`${summary.openCount} belum lunas · ${formatMinor(
              summary.totalMinor,
              currency,
              exponent
            )}`}
          >
            <ul className="ui-rows">
              {items.map(({ asset, status }) => {
                const mark = resolveProviderMark(asset.providerName, asset.displayName, "teal");
                return (
                  <InspectorRow
                    key={asset.id}
                    id={`asset:${asset.id}`}
                    title={asset.displayName}
                    subtitle="Rincian piutang & talangan"
                    detail={<AssetDetail asset={asset} />}
                    className="ui-row credit-receivable-row"
                  >
                    <div className="credit-facility-identity">
                      <ProviderBrandMark mark={mark} size="sm" />
                      <div className="ui-row-copy">
                        <InspectorRowButton>
                          <strong>{asset.displayName}</strong>
                        </InspectorRowButton>
                        <small>
                          {[provider(asset), asset.isActive ? null : "Diarsipkan"]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                    </div>
                    <Chip tone={status === "lunas" ? "positive" : "warning"}>
                      {status === "lunas" ? "Lunas" : "Menunggu"}
                    </Chip>
                    <Amount
                      value={formatMinor(asset.balanceMinor, asset.currency, asset.exponent)}
                      tone={toneOf(BigInt(asset.balanceMinor))}
                    />
                    {asset.isActive && BigInt(asset.balanceMinor) > 0n && (
                      <SettleReceivableButton
                        assetId={asset.id}
                        name={asset.displayName}
                        exponent={asset.exponent}
                        amountMinor={asset.balanceMinor}
                      />
                    )}
                  </InspectorRow>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
