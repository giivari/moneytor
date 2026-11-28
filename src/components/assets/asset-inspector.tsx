"use client";

import { PencilSimple, Plus } from "@phosphor-icons/react";
import { isEmoneyAccount } from "@/lib/domain/asset-classification";
import {
  estimateAssetMonthlyYield,
  formatBpsRate,
  formatInterestCycleLabel,
  parseAssetTerms,
} from "@/lib/domain/asset-terms";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { formatMinor, formatSignedMinor, shortRefCode } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import type { InspectorEntry } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount, Chip } from "../shared/ui/ui";

function shortAccountRef(id: string) {
  return shortRefCode("AKN", id);
}

export interface AssetInspectorActions {
  close: () => void;
  setTopUpPreset: (preset: TransactionPreset) => void;
  setViewingAsset: (asset: FinanceAsset) => void;
  setCorrecting: (asset: FinanceAsset) => void;
  setEditing: (asset: FinanceAsset) => void;
}

export function openAssetInspectorEntry(
  asset: FinanceAsset,
  actions: AssetInspectorActions,
  emit: (entry: InspectorEntry, trigger?: HTMLElement | null) => void,
  trigger?: HTMLElement | null,
) {
  const { close, setTopUpPreset, setViewingAsset, setCorrecting, setEditing } = actions;
    const terms = parseAssetTerms(asset.note);
    const yieldEst = estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms);
    const money = (val: string | bigint) => formatMinor(val, asset.currency, asset.exponent);
    const isEmoney = isEmoneyAccount(asset);
    const subtitle = [asset.providerName, asset.assetTypeName].filter(Boolean).join(" · ");

    emit(
      {
        id: `asset:${asset.id}`,
        title: asset.displayName,
        subtitle: subtitle || "Rekening & Aset",
        body: (
          <div className="inspector-cards">
            {/* Kartu 1: Ringkasan Hero Rekening */}
            <section className="inspector-card inspector-card--hero">
              <div className="inspector-card-top">
                <span className="inspector-ref-badge">{shortAccountRef(asset.id)}</span>
                <Chip tone={asset.normallySpendable ? "positive" : "info"}>
                  {isEmoney
                    ? "Kartu E-Money"
                    : asset.normallySpendable
                    ? "Likuid · Siap Pakai"
                    : "Tabungan / Cadangan"}
                </Chip>
              </div>
              <div className="inspector-hero-metric">
                <span className="inspector-hero-caption">Saldo Tercatat Saat Ini</span>
                <div className="inspector-hero-amount">
                  <Amount
                    value={money(asset.balanceMinor)}
                    level="summary"
                    tone={BigInt(asset.balanceMinor) < 0n ? "negative" : "positive"}
                  />
                </div>
              </div>
              <div className="inspector-meta-grid">
                <div>
                  <span className="inspector-meta-label">Institusi / Penyedia</span>
                  <strong className="inspector-meta-value">{asset.providerName || "—"}</strong>
                </div>
                <div>
                  <span className="inspector-meta-label">Jenis &amp; Nomor Ekor</span>
                  <strong className="inspector-meta-value">
                    {asset.assetTypeName}
                    {asset.safeSuffix ? ` · •••• ${asset.safeSuffix}` : ""}
                  </strong>
                </div>
              </div>
            </section>

            {/* Kartu 2: Rincian Bunga, Pajak & Biaya Admin Bulanan */}
            <section className="inspector-card inspector-card--breakdown">
              <h3 className="inspector-card-heading">Rincian Bunga, Pajak &amp; Biaya Admin Bulanan</h3>
              <InspectorFacts
                items={[
                  { label: "Saldo awal tercatat", value: <Amount value={money(asset.openingMinor)} /> },
                  {
                    label: "Suku bunga tahunan",
                    value:
                      terms.interestRateBps > 0
                        ? `${formatBpsRate(terms.interestRateBps)} p.a. (Pajak ${formatBpsRate(terms.interestTaxBps)})`
                        : "0% (Tanpa bunga)",
                  },
                  ...(terms.interestRateBps > 0
                    ? [
                        {
                          label: "Jadwal cair bunga",
                          value: formatInterestCycleLabel(terms.interestCycle, terms.interestDay),
                        },
                        {
                          label: "Estimasi bunga bersih",
                          value: (
                            <Amount
                              value={`+${money(yieldEst.netInterestMonthlyMinor)}/bln`}
                              tone="positive"
                            />
                          ),
                        },
                      ]
                    : []),
                  {
                    label: "Biaya admin bank",
                    value:
                      terms.adminFeeMinor > 0n ? (
                        <Amount value={`−${money(terms.adminFeeMinor)}/bln`} tone="negative" />
                      ) : (
                        "Bebas biaya admin"
                      ),
                  },
                ]}
              />
              {(terms.interestRateBps > 0 || terms.adminFeeMinor > 0n) && (
                <div className="inspector-highlight-box">
                  <span>Dampak Bersih Bulanan (Bunga − Admin)</span>
                  <strong>
                    {formatSignedMinor(
                      yieldEst.netAfterAdminMonthlyMinor,
                      asset.currency,
                      asset.exponent
                    )}
                    /bln
                  </strong>
                </div>
              )}
            </section>

            {/* Kartu 3: Tindakan Rekening */}
            <section className="inspector-card inspector-card--actions">
              <div className="assets-inspector-actions">
                {isEmoney && (
                  <button
                    type="button"
                    className="button-primary"
                    onClick={() => {
                      close();
                      setTopUpPreset({
                        kind: "transfer",
                        destinationId: asset.id,
                        note: `Top-Up ${asset.displayName}`,
                      });
                    }}
                  >
                    <Plus size={14} weight="bold" aria-hidden="true" />
                    <span>Top-Up E-Money</span>
                  </button>
                )}
                <button
                  type="button"
                  className="finance-secondary"
                  onClick={() => {
                    close();
                    setViewingAsset(asset);
                  }}
                >
                  Riwayat &amp; Mutasi Akun
                </button>
                <button
                  type="button"
                  className="finance-secondary"
                  onClick={() => {
                    close();
                    setCorrecting(asset);
                  }}
                >
                  Koreksi Saldo Awal
                </button>
                <button
                  type="button"
                  className="finance-secondary"
                  onClick={() => {
                    close();
                    setEditing(asset);
                  }}
                >
                  <PencilSimple size={14} weight="bold" aria-hidden="true" />
                  <span>Ubah Rekening</span>
                </button>
              </div>
            </section>
          </div>
        ),
      },
      trigger ?? (document.activeElement as HTMLElement | null)
    );
  }
