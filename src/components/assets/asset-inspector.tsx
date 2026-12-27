"use client";

import { useRouter } from "next/navigation";
import { isEmoneyAccount } from "@/lib/domain/asset-classification";
import {
  estimateAssetMonthlyYield,
  formatAdminScheduleLabel,
  formatBpsRate,
  formatInterestCycleLabel,
  parseAssetTerms,
  stripAssetMetaTags,
} from "@/lib/domain/asset-terms";
import { isReceivableAsset } from "@/lib/domain/credit";
import { accountTypeText } from "@/lib/domain/receivables";
import type { TransactionPreset } from "@/lib/domain/transaction-preset";
import { formatMinor, formatSignedMinor, shortRefCode } from "@/lib/finance/format";
import type { FinanceAsset } from "@/lib/finance/types";
import { AppLink } from "../shared/layout/app-link";
import { DetailPanel } from "../shared/ui/detail-panel";
import { useInspector } from "../shared/ui/inspector";
import { InspectorFacts } from "../shared/ui/inspector-facts";
import { Amount } from "../shared/ui/ui";
import { useFormMode } from "../shared/ui/use-form-mode";
import { afterBackLayer, usesBackLayer } from "../shared/ui/use-back-layer";

const BALANCE_PAGE = "/transactions/balance";

export const topUpPreset = (asset: FinanceAsset): TransactionPreset => ({ kind: "transfer", destinationId: asset.id, note: `Top-Up ${asset.displayName}` });
/** Piutang yang masih punya sisa. */
export const canSettle = (asset: FinanceAsset) => asset.isActive && isReceivableAsset(asset) && BigInt(asset.balanceMinor) > 0n;

/** Yang jarang dibaca: saldo awal, bunga, dan keterangan akun. */
function AccountDetails({ asset }: { asset: FinanceAsset }) {
  const terms = parseAssetTerms(asset.note);
  const estimate = estimateAssetMonthlyYield(BigInt(asset.balanceMinor), terms);
  const money = (value: string | bigint) => formatMinor(value, asset.currency, asset.exponent);
  const note = stripAssetMetaTags(asset.note);
  const earns = terms.interestRateBps > 0, pays = terms.adminFeeMinor > 0n;
  return (
    <InspectorFacts
      items={[
        { label: "Saldo awal", value: <Amount value={money(asset.openingMinor)} /> },
        { label: "Suku bunga tahunan", value: earns ? `${formatBpsRate(terms.interestRateBps)} (pajak ${formatBpsRate(terms.interestTaxBps)})` : "Tanpa bunga" },
        ...(earns ? [
          { label: "Jadwal cair bunga", value: formatInterestCycleLabel(terms.interestCycle, terms.interestDay) },
          { label: "Perkiraan bunga bersih", value: <Amount value={`+${money(estimate.netInterestMonthlyMinor)}/bln`} tone="positive" /> },
        ] : []),
        ...(pays ? [{ label: "Jadwal biaya admin", value: formatAdminScheduleLabel(terms.adminDay) }] : []),
        ...(earns && pays ? [{ label: "Bunga dikurangi admin", value: <Amount value={`${formatSignedMinor(estimate.netAfterAdminMonthlyMinor, asset.currency, asset.exponent)}/bln`} /> }] : []),
        { label: "Penyedia", value: asset.providerName || "—" },
        { label: "Dana likuid", value: asset.normallyLiquid ? "Ya" : "Tidak" },
        ...(note ? [{ label: "Catatan", value: note }] : []),
        { label: "Nomor akun di moneytor", value: shortRefCode("AKN", asset.id) },
      ]}
    />
  );
}

/** Di ponsel panel ini punya entri riwayat sendiri: tutup dulu, baru pindah, supaya Kembali langsung ke daftar akun. */
function BalanceLink() {
  const router = useRouter();
  const { close } = useInspector();
  return (
    <AppLink className="text-link" href={BALANCE_PAGE} onClick={(event) => {
      if (!usesBackLayer() || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      close();
      afterBackLayer(() => router.push(BALANCE_PAGE));
    }}>Cocokkan saldo</AppLink>
  );
}

export type AssetActions = Readonly<Record<"onEdit" | "onTerms" | "onHistory" | "onCorrect" | "onTopUp" | "onSettle" | "onRestore", (asset: FinanceAsset) => void>>;

/** Isi panel rincian satu akun, susunannya sama dengan rincian transaksi. */
export function AssetInspector({ asset, onEdit, onTerms, onHistory, onCorrect, onTopUp, onSettle, onRestore }: AssetActions & { asset: FinanceAsset }) {
  const { close } = useInspector();
  const phone = useFormMode() === "phone";
  const terms = parseAssetTerms(asset.note);
  const money = (value: string | bigint) => formatMinor(value, asset.currency, asset.exponent);
  const leave = (next: (asset: FinanceAsset) => void) => () => { close(); next(asset); };
  const receivable = isReceivableAsset(asset), history = { label: "Riwayat transaksi", onClick: leave(onHistory) };
  return (
    <DetailPanel
      notice={!asset.isActive && <p className="ui-notice" data-tone="neutral">Akun ini diarsipkan. Riwayatnya tetap tersimpan.</p>}
      caption={receivable ? "Sisa piutang" : "Saldo tercatat"}
      amount={money(asset.balanceMinor)}
      tone={BigInt(asset.balanceMinor) < 0n ? "pnl-negative" : ""}
      link={receivable || !asset.isActive ? undefined : <BalanceLink />}
      facts={[
        { label: "Jenis", value: accountTypeText(asset) },
        ...(asset.safeSuffix ? [{ label: "Nomor", value: `•••• ${asset.safeSuffix}` }] : []),
        ...(terms.adminFeeMinor > 0n ? [{ label: "Biaya admin", value: `${money(terms.adminFeeMinor)}/bln` }] : []),
        { label: "Bisa dipakai belanja", value: asset.normallySpendable && !receivable ? "Ya" : "Tidak" },
      ]}
      {...(asset.isActive ? {
        primary: { label: "Ubah akun", onClick: leave(onEdit) },
        secondary: [
          ...(isEmoneyAccount(asset) ? [{ label: "Top-Up", onClick: leave(onTopUp) }] : []),
          ...(canSettle(asset) ? [{ label: "Terima pelunasan", onClick: leave(onSettle) }] : []),
          history,
        ],
        quiet: [{ label: "Koreksi saldo awal", onClick: leave(onCorrect) }, ...(receivable || phone ? [] : [{ label: "Atur bunga dan admin", onClick: leave(onTerms) }])],
      } : {
        primary: { label: "Pulihkan akun", onClick: leave(onRestore) },
        secondary: [history],
        quiet: [{ label: "Riwayat saldo awal", onClick: leave(onCorrect) }],
      })}
      fold={{ label: "Saldo awal, bunga, dan rincian lain", content: <AccountDetails asset={asset} /> }}
    />
  );
}
