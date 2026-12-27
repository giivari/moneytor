"use client";

import { useEffect, useState } from "react";
import { PencilSimple, X } from "@phosphor-icons/react";
import {
  estimateAssetMonthlyYield,
  formatAdminScheduleLabel,
  formatBpsRate,
  formatInterestCycleLabel,
  parseAssetTerms,
  stripAssetMetaTags,
} from "@/lib/domain/asset-terms";
import {
  computeCreditBills,
  CREDIT_STATUS_LABEL,
  creditAccountStatus,
  formatShortDueIso,
  isCreditAsset,
  isReceivableAsset,
} from "@/lib/domain/credit";
import { accountTypeText } from "@/lib/domain/receivables";
import { installmentContracts } from "@/lib/domain/credit-overview";
import { resolveProviderMark } from "@/lib/domain/provider-marks";
import { activityNote } from "@/lib/finance/activity-title";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import type { AssetClass, AssetDetailInfo, FinanceAsset } from "@/lib/finance/types";
import { AppLink } from "../shared/layout/app-link";
import { ProviderBrandMark } from "../shared/ui/provider-brand-mark";
import { useFinanceDialog } from "../shared/ui/finance-form-hooks";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { monthLabel } from "../shared/ui/ui";

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  asset: "Aset",
  liability: "Kewajiban",
  receivable: "Piutang",
};

function recentActivityKindLabel(
  kind: string,
  direction: "in" | "out",
  counterpartyName: string | null,
  categoryName: string | null,
): { fallbackTitle: string; kindLabel: string } {
  switch (kind) {
    case "transfer":
      return {
        fallbackTitle:
          direction === "in"
            ? `Transfer dari ${counterpartyName ?? "akun lain"}`
            : `Transfer ke ${counterpartyName ?? "akun lain"}`,
        kindLabel: direction === "in" ? "Transfer masuk" : "Transfer keluar",
      };
    case "borrow":
      return {
        fallbackTitle: counterpartyName ? `Pinjaman (${counterpartyName})` : "Pinjaman",
        kindLabel: "Pinjam",
      };
    case "repay":
      return {
        fallbackTitle: counterpartyName ? `Pelunasan (${counterpartyName})` : "Pelunasan",
        kindLabel: "Lunas",
      };
    case "refund":
      return {
        fallbackTitle: categoryName ? `Refund · ${categoryName}` : "Refund pengeluaran",
        kindLabel: categoryName ? `Refund · ${categoryName}` : "Refund",
      };
    case "adjustment":
      return {
        fallbackTitle: "Penyesuaian",
        kindLabel: "Penyesuaian",
      };
    case "income":
      return {
        fallbackTitle: categoryName || "Pemasukan",
        kindLabel: categoryName ?? "Pemasukan",
      };
    default:
      return {
        fallbackTitle: categoryName || "Pengeluaran",
        kindLabel: categoryName ?? "Pengeluaran",
      };
  }
}

export function AssetDetailDialog({
  asset,
  onClose,
  onEdit,
  onCorrectOpening,
  onPayBill,
  onSettleReceivable,
}: {
  asset: FinanceAsset;
  onClose: () => void;
  onEdit: () => void;
  onCorrectOpening: () => void;
  onPayBill?: () => void;
  onSettleReceivable?: () => void;
}) {
  const dialog = useFinanceDialog(onClose);
  const [detail, setDetail] = useState<AssetDetailInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    requestJson<AssetDetailInfo>(`/api/finance/asset-detail?id=${encodeURIComponent(asset.id)}`, {
      cache: "no-store",
    })
      .then((data) => {
        if (active) {
          setDetail(data);
          setLoading(false);
        }
      })
      .catch((cause) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Detail akun belum dapat dimuat.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [asset.id]);

  const isCredit = isCreditAsset(asset);
  const isReceivable = isReceivableAsset(asset);
  const mark = resolveProviderMark(
    asset.providerName,
    asset.displayName,
    isCredit ? "coral" : isReceivable ? "teal" : asset.normallySpendable ? "blue" : asset.normallyLiquid ? "cyan" : "violet",
  );
  const terms = parseAssetTerms(asset.note);
  const cleanNote = stripAssetMetaTags(asset.note);
  const bills = computeCreditBills(asset);
  const hasBill = bills.totalUnpaidMinor > 0n;
  const contracts = isCredit ? installmentContracts(asset) : [];
  const installmentRows = asset.creditInstallments ?? [];

  const balanceBig = BigInt(asset.balanceMinor);
  const openingBig = BigInt(asset.openingMinor);
  const yieldEst = estimateAssetMonthlyYield(balanceBig, terms);

  const money = (val: string | bigint) => formatMinor(val, asset.currency, asset.exponent);
  const headerSubtitle = [
    ASSET_CLASS_LABEL[asset.assetClass],
    asset.providerName,
    isReceivable ? null : asset.assetTypeName,
    asset.safeSuffix ? `•••• ${asset.safeSuffix}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <dialog
      ref={dialog}
      className="finance-dialog asset-detail-dialog"
      aria-labelledby="asset-detail-title"
    >
      <div className="dialog-heading asset-detail-heading">
        <div className="asset-detail-identity">
          <ProviderBrandMark mark={mark} />
          <div>
            <h2 id="asset-detail-title">{asset.displayName}</h2>
            <small className="finance-hint">{!asset.isActive ? "Diarsipkan" : isCredit ? "Fasilitas kredit" : isReceivable ? "Piutang" : "Akun"}</small>
            {headerSubtitle && <p className="asset-detail-subtitle">{headerSubtitle}</p>}
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Tutup"
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </div>

      <div className="asset-detail-hero">
        {isCredit ? (
          <>
            <div className="asset-detail-hero-main">
              <span>Total kewajiban belum lunas</span>
              <strong className={`financial-value financial-value--summary ${hasBill ? "pnl-negative" : "pnl-positive"}`}>
                {hasBill ? money(bills.totalUnpaidMinor) : CREDIT_STATUS_LABEL[creditAccountStatus(bills)]}
              </strong>
            </div>
            <div className="asset-detail-hero-pair">
              <div>
                <span>Tagihan terdekat ({formatShortDueIso(bills.currentDueIso)})</span>
                <strong className={bills.currentBillMinor > 0n ? "pnl-negative" : "pnl-positive"}>
                  {bills.currentBillMinor > 0n ? money(bills.currentBillMinor) : "Lunas"}
                </strong>
              </div>
              <div>
                <span>
                  {bills.availableLimitMinor !== null
                    ? "Sisa limit tersedia"
                    : `Periode depan (${formatShortDueIso(bills.nextDueIso)})`}
                </span>
                <strong>
                  {bills.availableLimitMinor !== null
                    ? money(bills.availableLimitMinor)
                    : money(bills.nextBillMinor)}
                </strong>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="asset-detail-hero-main">
              <span>Saldo tercatat saat ini</span>
              <strong className="financial-value financial-value--summary">{money(balanceBig)}</strong>
            </div>
            <div className="asset-detail-hero-pair">
              <div>
                <span>Saldo awal efektif</span>
                <strong>{money(openingBig)}</strong>
              </div>
              <div>
                <span>Kelas akun</span>
                <strong>{ASSET_CLASS_LABEL[asset.assetClass]}</strong>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="asset-detail-section">
        <h3 className="u-table-title">Profil &amp; ketentuan akun</h3>
        <div className="u-table-wrap">
          <table className="u-table" aria-label="Profil dan ketentuan akun">
            <tbody>
              <tr>
                <th scope="row">
                  <strong>Kelas akun</strong>
                </th>
                <td>{ASSET_CLASS_LABEL[asset.assetClass]}</td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Klasifikasi</strong>
                </th>
                <td>
                  {accountTypeText(asset)}
                  {asset.assetGroupName && !isReceivable ? ` · ${asset.assetGroupName}` : ""}
                </td>
              </tr>
              {(asset.providerName || detail?.paymentNetworkName || asset.safeSuffix) && (
                <tr>
                  <th scope="row">
                    <strong>Penyedia &amp; jaringan</strong>
                  </th>
                  <td>
                    {[
                      asset.providerName,
                      detail?.paymentNetworkName,
                      asset.safeSuffix ? `•••• ${asset.safeSuffix}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                </tr>
              )}
              {isCredit ? (
                <>
                  <tr>
                    <th scope="row">
                      <strong>Siklus tagihan</strong>
                    </th>
                    <td>
                      Cutoff tgl {bills.cutoffDay} · Jatuh tempo tgl {bills.dueDay}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <strong>Limit kredit</strong>
                    </th>
                    <td>
                      {bills.limitMinor > 0n ? (
                        <>
                          {money(bills.limitMinor)}
                          {bills.availableLimitMinor !== null && (
                            <small className="u-cell-sub">
                              Tersedia {money(bills.availableLimitMinor)}
                            </small>
                          )}
                        </>
                      ) : (
                        <span className="asset-muted-val">Tidak dibatasi</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <strong>Tagihan periode depan ({formatShortDueIso(bills.nextDueIso)})</strong>
                    </th>
                    <td>{money(bills.nextBillMinor)}</td>
                  </tr>
                  {bills.laterBillMinor > 0n && (
                    <tr>
                      <th scope="row">
                        <strong>Cicilan periode setelahnya</strong>
                      </th>
                      <td>{money(bills.laterBillMinor)}</td>
                    </tr>
                  )}
                  {bills.overpaidMinor > 0n && (
                    <tr>
                      <th scope="row">
                        <strong>Lebih bayar</strong>
                      </th>
                      <td className="pnl-positive">{money(bills.overpaidMinor)}</td>
                    </tr>
                  )}
                </>
              ) : (
                <>
                  <tr>
                    <th scope="row">
                      <strong>Status likuiditas</strong>
                    </th>
                    <td>
                      {!asset.isActive
                        ? "Diarsipkan"
                        : isReceivable
                          ? "Piutang / Talangan · Bukan kas langsung"
                          : asset.normallySpendable
                            ? "Dana likuid · Dapat digunakan"
                            : asset.normallyLiquid
                              ? "Dana likuid · Cadangan"
                              : "Aset non-likuid"}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <strong>Biaya admin bulanan</strong>
                      {terms.adminFeeMinor > 0n && (
                        <small className="u-cell-sub">
                          Potong {formatAdminScheduleLabel(terms.adminDay)} ·{" "}
                          {terms.autoPostAdminFee && detail?.adminAutomationStatus !== "paused"
                            ? "Otomatis tercatat"
                            : "Pencatatan manual"}
                        </small>
                      )}
                    </th>
                    <td className={terms.adminFeeMinor > 0n ? "pnl-negative" : "asset-muted-val"}>
                      {terms.adminFeeMinor > 0n ? `${money(terms.adminFeeMinor)}/bln` : "Gratis (Rp0)"}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <strong>Bunga simpanan / deposito</strong>
                      {terms.interestRateBps > 0 && (
                        <small className="u-cell-sub">
                          Pajak {formatBpsRate(terms.interestTaxBps)} ·{" "}
                          {formatInterestCycleLabel(terms.interestCycle, terms.interestDay)}
                        </small>
                      )}
                    </th>
                    <td className={terms.interestRateBps > 0 ? "pnl-positive" : "asset-muted-val"}>
                      {terms.interestRateBps > 0
                        ? `${formatBpsRate(terms.interestRateBps)} p.a.`
                        : "Tidak diatur (0%)"}
                    </td>
                  </tr>
                  {(terms.interestRateBps > 0 || terms.adminFeeMinor > 0n) && (
                    <tr>
                      <th scope="row">
                        <strong>Estimasi hasil bersih / bulan</strong>
                        <small className="u-cell-sub">
                          {terms.interestRateBps > 0
                            ? `Bunga bersih +${money(yieldEst.netInterestMonthlyMinor)}${
                                terms.adminFeeMinor > 0n ? ` − admin ${money(terms.adminFeeMinor)}` : ""
                              }`
                            : `Biaya admin rutin ${money(terms.adminFeeMinor)}/bln`}
                        </small>
                      </th>
                      <td
                        className={
                          yieldEst.netAfterAdminMonthlyMinor > 0n
                            ? "pnl-positive"
                            : yieldEst.netAfterAdminMonthlyMinor < 0n
                              ? "pnl-negative"
                              : "asset-muted-val"
                        }
                      >
                        {formatSignedMinor(yieldEst.netAfterAdminMonthlyMinor, asset.currency, asset.exponent)}
                      </td>
                    </tr>
                  )}
                </>
              )}
              {cleanNote && (
                <tr>
                  <th scope="row">
                    <strong>Catatan</strong>
                  </th>
                  <td>{cleanNote}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isCredit && (
        <div className="asset-detail-section">
          <div className="asset-detail-section-head">
            <h3 className="u-table-title">Jadwal cicilan</h3>
            {contracts.length > 0 && (
              <span className="asset-detail-count">{contracts.length} kontrak aktif</span>
            )}
          </div>
          {installmentRows.length > 0 ? (
            <div className="u-table-wrap">
              <table className="u-table" aria-label="Jadwal cicilan kredit">
                <thead>
                  <tr>
                    <th scope="col">Periode &amp; cicilan</th>
                    <th scope="col">Pokok &amp; bunga</th>
                  </tr>
                </thead>
                <tbody>
                  {installmentRows.map((row) => {
                    const rowTotal = BigInt(row.principalMinor) + BigInt(row.interestMinor);
                    return (
                      <tr key={`${row.activityId}-${row.seq}`}>
                        <th scope="row">
                          <strong>
                            {monthLabel(row.period)} · Cicilan ke-{row.seq}
                          </strong>
                          <small className="u-cell-sub">
                            {row.period} · {row.status === "scheduled" ? "Terjadwal" : "Dibatalkan"}
                          </small>
                        </th>
                        <td>
                          <FinancialAmount as="span" value={money(rowTotal)} />
                          <small className="u-cell-sub">
                            Pokok {money(row.principalMinor)} · Bunga {money(row.interestMinor)}
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="finance-hint asset-detail-empty">Belum ada jadwal cicilan pada akun kredit ini.</p>
          )}
        </div>
      )}

      {detail && (
        <div className="asset-detail-section">
          <div className="asset-detail-section-head">
            <h3 className="u-table-title">Ringkasan aktivitas akun</h3>
            <span className="asset-detail-count">{detail.activitySummary.activityCount} aktivitas</span>
          </div>
          <div className="u-table-wrap">
            <table className="u-table" aria-label="Ringkasan aktivitas akun">
              <tbody>
                <tr>
                  <th scope="row">
                    <strong>Pengeluaran bersih</strong>
                    <small className="u-cell-sub">Termasuk biaya pada akun ini, sudah dikurangi refund</small>
                  </th>
                  <td className={BigInt(detail.activitySummary.expenseMinor) > 0n ? "pnl-negative" : BigInt(detail.activitySummary.expenseMinor) < 0n ? "pnl-positive" : ""}>
                    <FinancialAmount as="span" value={money(detail.activitySummary.expenseMinor)} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <strong>Refund diterima</strong>
                    <small className="u-cell-sub">Sudah dikurangkan di pengeluaran bersih</small>
                  </th>
                  <td className={BigInt(detail.activitySummary.refundMinor) > 0n ? "pnl-positive" : ""}>
                    <FinancialAmount as="span" value={money(detail.activitySummary.refundMinor)} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <strong>Transfer keluar</strong>
                    <small className="u-cell-sub">Pokok transfer keluar saja</small>
                  </th>
                  <td>
                    <FinancialAmount as="span" value={money(detail.activitySummary.transferOutMinor)} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <strong>Pemasukan</strong>
                  </th>
                  <td className={BigInt(detail.activitySummary.incomeMinor) > 0n ? "pnl-positive" : ""}>
                    <FinancialAmount as="span" value={money(detail.activitySummary.incomeMinor)} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <strong>Transfer masuk</strong>
                  </th>
                  <td>
                    <FinancialAmount as="span" value={money(detail.activitySummary.transferInMinor)} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="asset-detail-section">
        <div className="asset-detail-section-head">
          <h3 className="u-table-title">Transaksi terakhir</h3>
          {detail && detail.activitySummary.activityCount > 0 && (
            <span className="asset-detail-count">{detail.activitySummary.activityCount} transaksi tercatat</span>
          )}
        </div>
        {loading ? (
          <p className="finance-hint" role="status" aria-live="polite">Memuat riwayat akun…</p>
        ) : error ? (
          <p role="alert" className="finance-error">
            {error}
          </p>
        ) : detail && detail.recentActivities.length > 0 ? (
          <>
            <div className="u-table-wrap">
              <table className="u-table" aria-label="Transaksi terakhir akun">
                <thead>
                  <tr>
                    <th scope="col">Transaksi</th>
                    <th scope="col">Perubahan</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.recentActivities.map((act) => {
                    const shortDate = new Date(act.occurredAt).toLocaleDateString("id-ID", {
                      timeZone: "Asia/Jakarta",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    });
                    const { fallbackTitle, kindLabel } = recentActivityKindLabel(
                      act.kind,
                      act.direction,
                      act.counterpartyName,
                      act.categoryName,
                    );
                    const title = activityNote(act.note) || fallbackTitle;
                    const signedVal =
                      act.direction === "in"
                        ? `+${money(act.amountMinor)}`
                        : `−${money(act.amountMinor)}`;
                    return (
                      <tr key={act.id}>
                        <th scope="row">
                          <strong>{title}</strong>
                          <small className="u-cell-sub">
                            {kindLabel} · {shortDate}
                          </small>
                        </th>
                        <td className={kindLabel === "Penyesuaian" ? "" : act.direction === "in" ? "pnl-positive" : "pnl-negative"}>
                          <FinancialAmount as="span" value={signedVal} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="asset-detail-more">
              <AppLink className="text-link" href="/transactions" onClick={onClose}>
                Lihat semua transaksi di Transactions →
              </AppLink>
            </div>
          </>
        ) : (
          <p className="finance-hint asset-detail-empty">Belum ada transaksi tercatat pada akun ini.</p>
        )}
      </div>

      <div className="finance-actions">
        <button type="button" className="finance-secondary" onClick={() => dialog.current?.close()}>
          Tutup
        </button>
        {!isCredit && (
          <button
            type="button"
            className="finance-secondary"
            onClick={() => {
              onClose();
              onCorrectOpening();
            }}
          >
            {asset.isActive ? "Koreksi saldo awal" : "Riwayat saldo awal"}
          </button>
        )}
        {isCredit && hasBill && asset.isActive && (
          <button
            type="button"
            className="finance-secondary"
            onClick={() => {
              onClose();
              onPayBill?.();
            }}
          >
            Bayar tagihan
          </button>
        )}
        {!isCredit && isReceivable && balanceBig > 0n && asset.isActive && (
          <button
            type="button"
            className="button-primary"
            onClick={() => {
              onClose();
              onSettleReceivable?.();
            }}
          >
            Terima pelunasan
          </button>
        )}
        {asset.isActive && (
          <button
            type="button"
            className={!isCredit && isReceivable && balanceBig > 0n ? "finance-secondary" : "button-primary"}
            onClick={() => {
              onClose();
              onEdit();
            }}
          >
            <PencilSimple size={15} weight="bold" />
            {isCredit ? "Ubah fasilitas" : "Ubah aset"}
          </button>
        )}
      </div>
    </dialog>
  );
}
