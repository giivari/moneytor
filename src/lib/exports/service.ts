import type { AnyActivityKind } from "@/lib/finance/types";
import "server-only";
import { requireOwnerSession } from "@/lib/auth/session";
import { database } from "@/lib/db/pool";
import { stripAssetMetaTags } from "@/lib/domain/asset-terms";
import { computeCreditBills, isCreditAsset, isReceivableAsset } from "@/lib/domain/credit";
import { formatMinor, minorToInput } from "@/lib/finance/format";
import { listActivities } from "@/lib/finance/service";
import { listImportBatches } from "@/lib/imports/service";
import { investmentSnapshot } from "@/lib/investments/read";
import { periodEndToLastDay } from "@/lib/planning/period";
import { listPlanning } from "@/lib/planning/repository";
import { listAssets } from "@/lib/repositories/assets";
import { listCatalog } from "@/lib/repositories/catalogs";
import {
  toCsvDocument,
  toStatementPdfBuffer,
  toXlsxBuffer,
} from "./format";
import { currencyLabelSuffix, formatCurrencyTotals, sumByCurrency } from "./summary";

export { commitWorkbookAccountMigration, previewWorkbookAccountMigration } from "./workbook-migration";

export type ExportDatasetKind = "transactions" | "assets" | "investments" | "planning";
export type ExportFileFormat = "csv" | "xlsx" | "pdf";

type PreparedDataset = {
  baseFileName: string;
  sheetName: string;
  title: string;
  subtitle: string;
  summaryItems: { label: string; value: string }[];
  csvHeaders: string[];
  csvRows: (string | number | boolean | null)[][];
  pdfHeaders: string[];
  pdfRows: (string | number | boolean | null)[][];
  rightAlignCols: number[];
};

/** Current calendar day in Asia/Jakarta (file names and defaults must not lag a day between 00:00 and 07:00 WIB). */
function jakartaToday(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Spreadsheet money cell in major units: a number while it is exactly representable, otherwise an exact decimal string. */
function moneyCell(minor: string | bigint, exponent: number): number | string {
  const value = BigInt(minor);
  const magnitude = value < 0n ? -value : value;
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER)) return minorToInput(value.toString(), exponent);
  return exponent === 0 ? Number(value) : Number(value) / 10 ** exponent;
}

async function prepareDataset(kind: ExportDatasetKind): Promise<PreparedDataset> {
  const stamp = jakartaToday();

  if (kind === "transactions") {
    const activities = await listActivities(true);
    const posted = activities.filter((act) => act.status === "posted");
    // Every currency is totalled separately so non-IDR activity is never dropped from the summary.
    const postedIncome = sumByCurrency(posted, (act) => act.kind === "income"
      ? { currency: act.currency, exponent: act.exponent, amountMinor: BigInt(act.baseAmountMinor) } : null);
    // Same definition as the spending_effects view: expense principal, every charge (transfer fees, loan interest, installment top-up
    // interest) and refunds as negatives; the principal of transfer/borrow/repay/adjustment is neither income nor expense.
    const postedExpense = sumByCurrency(posted, (act) => {
      const charges = act.charges.reduce((acc, c) => acc + BigInt(c.amountMinor), 0n);
      const kind = act.kind as AnyActivityKind;
      const amountMinor = (kind === "expense" ? BigInt(act.baseAmountMinor) : kind === "refund" ? -BigInt(act.baseAmountMinor) : 0n) + charges;
      return amountMinor === 0n ? null : { currency: act.currency, exponent: act.exponent, amountMinor };
    });
    const postedTransfer = sumByCurrency(posted, (act) => act.kind === "transfer"
      ? { currency: act.currency, exponent: act.exponent, amountMinor: BigInt(act.baseAmountMinor) } : null);
    const activityCurrencies = sumByCurrency(posted, (act) => ({ currency: act.currency, exponent: act.exponent, amountMinor: 0n }));
    const activitySuffix = currencyLabelSuffix(activityCurrencies);

    const csvHeaders = [
      "Tanggal (WIB)",
      "Jenis",
      "Status",
      "Akun / Sumber",
      "Akun Tujuan",
      "Kategori",
      "Nominal Pokok",
      "Biaya Tambahan",
      "Total Pergerakan",
      "Mata Uang",
      "Otomatisasi",
      "Catatan",
      "Tidak Rutin",
    ];
    const pdfHeaders = [
      "Tanggal",
      "Jenis",
      "Akun / Mutasi",
      "Kategori",
      "Catatan",
      "Status",
      "Total Nominal",
    ];

    const csvRows: (string | number | boolean | null)[][] = [];
    const pdfRows: (string | number | boolean | null)[][] = [];

    for (const act of activities) {
      const chargesSum = act.charges.reduce((acc, c) => acc + BigInt(c.amountMinor), 0n);
      const total = BigInt(act.baseAmountMinor) + chargesSum;
      const typeLabel = ({ income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer", borrow: "Pinjaman cair", repay: "Pelunasan pinjaman",
        refund: "Refund", adjustment: "Penyesuaian saldo" } as Record<string, string>)[act.kind] ?? "Transfer";
      const statusLabel = act.status === "posted" ? "Aktif" : act.status === "voided" ? "Dibatalkan" : "Dikoreksi";
      const accountCol = !act.sourceAssetId ? (act.destinationName ?? "") : (act.sourceName ?? "");
      const toAccountCol = act.sourceAssetId && act.destinationAssetId ? (act.destinationName ?? "") : "";
      const dateStr = new Date(act.occurredAt).toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const sign = act.kind === "expense" ? "-" : act.kind === "income" || (act.kind as AnyActivityKind) === "refund" ? "+" : "";
      const formattedTotal = `${sign}${formatMinor(total.toString(), act.currency, act.exponent)}`;
      const accountFlow = act.sourceAssetId && act.destinationAssetId ? `${act.sourceName ?? ""} -> ${act.destinationName ?? ""}` : accountCol;

      csvRows.push([
        dateStr,
        typeLabel,
        statusLabel,
        accountCol,
        toAccountCol,
        act.categoryName ?? "",
        moneyCell(act.baseAmountMinor, act.exponent),
        moneyCell(chargesSum, act.exponent),
        moneyCell(total, act.exponent),
        act.currency,
        act.recurringRuleName ?? "",
        act.note ?? "",
        act.nonRoutine ? "Ya" : "",
      ]);

      pdfRows.push([
        dateStr,
        typeLabel,
        accountFlow,
        act.categoryName ?? "-",
        act.note || "-",
        statusLabel,
        formattedTotal,
      ]);
    }

    return {
      baseFileName: `moneytor-mutasi-transaksi-${stamp}`,
      sheetName: "Mutasi Transaksi",
      title: "Mutasi & Riwayat Transaksi",
      subtitle: `Total ${activities.length} aktivitas tercatat (termasuk riwayat koreksi/pembatalan)`,
      summaryItems: [
        { label: `Total Pemasukan Aktif${activitySuffix}`, value: formatCurrencyTotals(postedIncome) },
        { label: `Total Pengeluaran Aktif${activitySuffix}`, value: formatCurrencyTotals(postedExpense) },
        { label: `Total Pokok Transfer${activitySuffix}`, value: formatCurrencyTotals(postedTransfer) },
        { label: "Jumlah Aktivitas Tercatat", value: `${activities.length} transaksi` },
      ],
      csvHeaders,
      csvRows,
      pdfHeaders,
      pdfRows,
      rightAlignCols: [6],
    };
  }

  if (kind === "assets") {
    const assets = await listAssets(true);
    const activeCount = assets.filter((a) => a.isActive).length;
    // Same classification as the dashboard: credit lines are debt, not asset balance, and receivables
    // are owed money, not liquid cash. Each currency is totalled separately.
    const activeAssets = assets.filter((a) => a.isActive);
    const totalActive = sumByCurrency(activeAssets, (a) => isCreditAsset(a)
      ? null : { currency: a.currency, exponent: a.exponent, amountMinor: BigInt(a.balanceMinor) });
    const liquidActive = sumByCurrency(activeAssets, (a) => !a.normallyLiquid || isCreditAsset(a) || isReceivableAsset(a)
      ? null : { currency: a.currency, exponent: a.exponent, amountMinor: BigInt(a.balanceMinor) });
    const creditUnpaid = sumByCurrency(activeAssets, (a) => isCreditAsset(a)
      ? { currency: a.currency, exponent: a.exponent, amountMinor: computeCreditBills(a).totalUnpaidMinor } : null);
    const assetSuffix = currencyLabelSuffix(sumByCurrency(activeAssets, (a) => ({ currency: a.currency, exponent: a.exponent, amountMinor: 0n })));

    const csvHeaders = [
      "Nama Aset / Rekening",
      "Penyedia",
      "Jenis Aset",
      "Grup Aset",
      "Mata Uang",
      "Saldo Efektif",
      "Saldo Terformat",
      "Likuid",
      "Dapat Digunakan",
      "Akhiran Rekening",
      "Status",
      "Catatan",
    ];
    const pdfHeaders = [
      "Nama Aset / Rekening",
      "Penyedia",
      "Jenis Aset",
      "Grup Aset",
      "Sifat Dana",
      "Status",
      "Saldo Efektif",
    ];

    const csvRows = assets.map((a) => [
      a.displayName,
      a.providerName ?? "-",
      a.assetTypeName,
      a.assetGroupName ?? "-",
      a.currency,
      moneyCell(a.balanceMinor, a.exponent),
      formatMinor(a.balanceMinor, a.currency, a.exponent),
      a.normallyLiquid ? "Ya" : "Tidak",
      a.normallySpendable ? "Ya" : "Tidak",
      a.safeSuffix ?? "",
      a.isActive ? "Aktif" : "Diarsipkan",
      stripAssetMetaTags(a.note),
    ]);

    const pdfRows = assets.map((a) => [
      a.displayName + (a.safeSuffix ? ` (*${a.safeSuffix})` : ""),
      a.providerName ?? "-",
      a.assetTypeName,
      a.assetGroupName ?? "-",
      a.normallySpendable ? "Dapat digunakan" : a.normallyLiquid ? "Likuid (Cadangan)" : "Non-likuid",
      a.isActive ? "Aktif" : "Diarsipkan",
      formatMinor(a.balanceMinor, a.currency, a.exponent),
    ]);

    return {
      baseFileName: `moneytor-posisi-aset-${stamp}`,
      sheetName: "Posisi Aset",
      title: "Laporan Posisi Aset & Rekening",
      subtitle: `${activeCount} aset aktif dan ${assets.length - activeCount} aset diarsipkan`,
      summaryItems: [
        { label: `Total Saldo Aset Aktif${assetSuffix}`, value: formatCurrencyTotals(totalActive) },
        { label: `Total Dana Likuid${assetSuffix}`, value: formatCurrencyTotals(liquidActive) },
        ...(creditUnpaid.length ? [{ label: "Total Tagihan Kredit Belum Dibayar", value: formatCurrencyTotals(creditUnpaid) }] : []),
        { label: "Aset Aktif", value: `${activeCount} akun` },
        { label: "Aset Diarsipkan", value: `${assets.length - activeCount} akun` },
      ],
      csvHeaders,
      csvRows,
      pdfHeaders,
      pdfRows,
      rightAlignCols: [6],
    };
  }

  if (kind === "investments") {
    const inv = await investmentSnapshot();
    const portfolioById = new Map(inv.portfolios.map((p) => [p.id, p]));
    const instrumentById = new Map(inv.instruments.map((i) => [i.id, i]));
    const investmentTotals = (pick: (total: (typeof inv.totals)[number]) => string) =>
      sumByCurrency(inv.totals, (t) => ({ currency: t.currency, exponent: t.exponent, amountMinor: BigInt(pick(t)) }));
    const marketTotals = investmentTotals((t) => t.marketMinor);
    const investmentSuffix = currencyLabelSuffix(marketTotals);

    const csvHeaders = [
      "Kategori Catatan",
      "Portofolio",
      "Instrumen",
      "Simbol",
      "Mata Uang",
      "Kuantitas Unit",
      "Harga Unit / Pasar",
      "Nilai Perolehan / Pokok",
      "Biaya Transaksi",
      "Nilai Pasar Saat Ini",
      "Laba/Rugi (P/L)",
      "Status",
      "Waktu Pencatatan",
    ];
    const pdfHeaders = [
      "Jenis",
      "Portofolio",
      "Instrumen",
      "Unit",
      "Harga / Unit",
      "Nilai Pokok",
      "Nilai Pasar / P&L",
    ];

    const csvRows: (string | number | boolean | null)[][] = [];
    const pdfRows: (string | number | boolean | null)[][] = [];

    for (const h of inv.holdings) {
      const portfolio = portfolioById.get(h.portfolioId);
      const instrument = instrumentById.get(h.instrumentId);
      const cur = instrument?.currency ?? portfolio?.currency ?? "IDR";
      const exp = instrument?.exponent ?? portfolio?.exponent ?? 0;

      csvRows.push([
        "Kepemilikan (Holding)",
        portfolio?.displayName ?? h.portfolioId,
        instrument?.displayName ?? h.instrumentId,
        instrument?.symbol ?? "",
        cur,
        h.quantity,
        h.price?.price ?? "",
        moneyCell(h.costBasisMinor, exp),
        0,
        h.marketMinor !== null ? moneyCell(h.marketMinor, exp) : "",
        h.unrealizedMinor !== null ? moneyCell(h.unrealizedMinor, exp) : "",
        "Aktif",
        h.price?.asOf ?? "",
      ]);

      pdfRows.push([
        "Holding",
        portfolio?.displayName ?? "-",
        instrument?.displayName ?? "-",
        h.quantity,
        h.price?.price ?? "Belum ada",
        formatMinor(h.costBasisMinor, cur, exp),
        h.marketMinor !== null ? formatMinor(h.marketMinor, cur, exp) : "Belum berharga",
      ]);
    }

    for (const t of inv.trades) {
      const portfolio = portfolioById.get(t.portfolioId);
      const instrument = instrumentById.get(t.instrumentId);
      const exp = instrument?.exponent ?? portfolio?.exponent ?? 0;

      csvRows.push([
        t.kind === "buy" ? "Transaksi Beli" : "Transaksi Jual",
        portfolio?.displayName ?? t.portfolioId,
        instrument?.displayName ?? t.instrumentId,
        instrument?.symbol ?? "",
        t.currency,
        t.quantity,
        t.unitPrice,
        moneyCell(t.grossMinor, exp),
        moneyCell(t.feeMinor, exp),
        "",
        t.realizedMinor !== null ? moneyCell(t.realizedMinor, exp) : "",
        t.status === "posted" ? "Aktif" : t.status === "voided" ? "Dibatalkan" : "Dikoreksi",
        t.occurredAt,
      ]);

      pdfRows.push([
        t.kind === "buy" ? "Beli" : "Jual",
        portfolio?.displayName ?? "-",
        instrument?.displayName ?? "-",
        t.quantity,
        t.unitPrice,
        formatMinor(t.grossMinor, t.currency, exp),
        t.realizedMinor !== null ? formatMinor(t.realizedMinor, t.currency, exp) : t.status,
      ]);
    }

    return {
      baseFileName: `moneytor-investasi-${stamp}`,
      sheetName: "Portofolio Investasi",
      title: "Laporan Portofolio & Riwayat Investasi",
      subtitle: `${inv.holdings.length} kepemilikan instrumen dan ${inv.trades.length} riwayat transaksi`,
      summaryItems: [
        { label: `Nilai Pasar Portofolio${investmentSuffix}`, value: formatCurrencyTotals(marketTotals) },
        { label: `Biaya Perolehan Tersisa${investmentSuffix}`, value: formatCurrencyTotals(investmentTotals((t) => t.costBasisMinor)) },
        { label: `Laba/rugi belum terealisasi${investmentSuffix}`, value: formatCurrencyTotals(investmentTotals((t) => t.unrealizedMinor)) },
        {
          label: "Jumlah Posisi & Transaksi",
          value: `${inv.holdings.length} posisi / ${inv.trades.length} trade`,
        },
      ],
      csvHeaders,
      csvRows,
      pdfHeaders,
      pdfRows,
      rightAlignCols: [3, 4, 5, 6],
    };
  }

  const planning = await listPlanning();
  const csvHeaders = [
    "Kelompok Rencana",
    "Nama Rencana",
    "Mata Uang",
    "Target / Batas / Nominal",
    "Realisasi / Tercakup / Sisa",
    "Mulai / Jatuh Tempo",
    "Berakhir",
    "Status",
    "Aktif",
    "Catatan",
  ];
  const pdfHeaders = [
    "Kelompok",
    "Nama Rencana",
    "Periode / Target Waktu",
    "Status",
    "Realisasi / Progres",
    "Target / Batas Nominal",
  ];

  const csvRows: (string | number | boolean | null)[][] = [];
  const pdfRows: (string | number | boolean | null)[][] = [];

  if (planning.ready) {
    for (const b of planning.budgets) {
      csvRows.push([
        "Anggaran (Budget)",
        b.title,
        b.currency,
        moneyCell(b.limitMinor, b.exponent),
        moneyCell(b.spentMinor, b.exponent),
        b.periodStart,
        periodEndToLastDay(b.periodEnd),
        b.isActive ? "Aktif" : "Diarsipkan",
        b.isActive ? "Ya" : "Tidak",
        b.note ?? "",
      ]);
      pdfRows.push([
        "Anggaran",
        b.title,
        `${b.periodStart} s.d. ${periodEndToLastDay(b.periodEnd)}`,
        b.isActive ? "Aktif" : "Diarsipkan",
        formatMinor(b.spentMinor, b.currency, b.exponent),
        formatMinor(b.limitMinor, b.currency, b.exponent),
      ]);
    }
    for (const g of planning.goals) {
      csvRows.push([
        "Target Tabungan (Goal)",
        g.title,
        g.currency,
        moneyCell(g.targetMinor, g.exponent),
        moneyCell(g.progressMinor, g.exponent),
        g.targetOn ?? "",
        "",
        g.isActive ? "Aktif" : "Diarsipkan",
        g.isActive ? "Ya" : "Tidak",
        g.note ?? "",
      ]);
      pdfRows.push([
        "Target",
        g.title,
        g.targetOn ?? "Tanpa tenggat",
        g.isActive ? "Aktif" : "Diarsipkan",
        formatMinor(g.progressMinor, g.currency, g.exponent),
        formatMinor(g.targetMinor, g.currency, g.exponent),
      ]);
    }
    for (const r of planning.reserves) {
      csvRows.push([
        "Dana Cadangan (Reserve)",
        r.title,
        r.currency,
        moneyCell(r.amountMinor, r.exponent),
        "",
        "",
        "",
        r.isActive ? "Aktif" : "Dilepaskan",
        r.isActive ? "Ya" : "Tidak",
        r.note ?? "",
      ]);
      pdfRows.push([
        "Cadangan",
        r.title,
        r.sourceAssetName ?? `Pool ${r.currency}`,
        r.isActive ? "Disisihkan" : "Dilepaskan",
        "-",
        formatMinor(r.amountMinor, r.currency, r.exponent),
      ]);
    }
    for (const o of planning.obligations) {
      csvRows.push([
        "Kewajiban (Obligation)",
        o.title,
        o.currency,
        moneyCell(o.amountMinor, o.exponent),
        moneyCell(o.uncoveredMinor, o.exponent),
        o.dueOn,
        "",
        o.status === "open" ? "Terbuka" : o.status === "settled" ? "Selesai" : "Dibatalkan",
        o.status === "open" ? "Ya" : "Tidak",
        o.note ?? "",
      ]);
      pdfRows.push([
        "Kewajiban",
        o.title,
        `Jatuh tempo ${o.dueOn}`,
        o.status === "open" ? "Terbuka" : o.status === "settled" ? "Selesai" : "Dibatalkan",
        `Belum tercakup: ${formatMinor(o.uncoveredMinor, o.currency, o.exponent)}`,
        formatMinor(o.amountMinor, o.currency, o.exponent),
      ]);
    }
  }

  return {
    baseFileName: `moneytor-planning-${stamp}`,
    sheetName: "Perencanaan",
    title: "Laporan Perencanaan, Cadangan & Kewajiban",
    subtitle: "Ringkasan anggaran pengeluaran, target tabungan, dana cadangan, dan kewajiban",
    summaryItems: [
      { label: "Batas Anggaran", value: `${planning.ready ? planning.budgets.length : 0} item` },
      { label: "Target Tabungan", value: `${planning.ready ? planning.goals.length : 0} item` },
      { label: "Dana Cadangan", value: `${planning.ready ? planning.reserves.length : 0} item` },
      { label: "Kewajiban Terbuka", value: `${planning.ready ? planning.obligations.filter((o) => o.status === "open").length : 0} item` },
    ],
    csvHeaders,
    csvRows,
    pdfHeaders,
    pdfRows,
    rightAlignCols: [4, 5],
  };
}

export async function exportDatasetFile(
  kind: ExportDatasetKind,
  format: ExportFileFormat = "csv",
): Promise<{ fileName: string; contentType: string; body: Buffer | string }> {
  await requireOwnerSession();
  const prepared = await prepareDataset(kind);

  if (format === "xlsx") {
    const buffer = toXlsxBuffer(prepared.sheetName, prepared.csvHeaders, prepared.csvRows);
    return {
      fileName: `${prepared.baseFileName}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: buffer,
    };
  }

  if (format === "pdf") {
    const buffer = toStatementPdfBuffer({
      title: prepared.title,
      subtitle: prepared.subtitle,
      summaryItems: prepared.summaryItems,
      headers: prepared.pdfHeaders,
      rows: prepared.pdfRows,
      rightAlignCols: prepared.rightAlignCols,
    });
    return {
      fileName: `${prepared.baseFileName}.pdf`,
      contentType: "application/pdf",
      body: buffer,
    };
  }

  return {
    fileName: `${prepared.baseFileName}.csv`,
    contentType: "text/csv; charset=utf-8",
    body: toCsvDocument(prepared.csvHeaders, prepared.csvRows),
  };
}

export async function exportFullSnapshotJson(): Promise<{ fileName: string; payload: Record<string, unknown> }> {
  await requireOwnerSession();
  const stamp = jakartaToday();
  const [
    currenciesRes,
    providers,
    paymentNetworks,
    assetTypes,
    assetGroups,
    transactionCategories,
    chargeTypes,
    instrumentTypes,
    assets,
    activities,
    investments,
    planning,
    importBatches,
  ] = await Promise.all([
    database().query<{ code: string; display_name: string; minor_unit_exponent: number; is_active: boolean }>(
      "SELECT code, display_name, minor_unit_exponent, is_active FROM currencies ORDER BY code",
    ),
    listCatalog("providers", true),
    listCatalog("paymentNetworks", true),
    listCatalog("assetTypes", true),
    listCatalog("assetGroups", true),
    listCatalog("transactionCategories", true),
    listCatalog("chargeTypes", true),
    listCatalog("instrumentTypes", true),
    listAssets(true),
    listActivities(true),
    // Backup keeps the complete append-only price history; screens only need current quotes.
    investmentSnapshot(undefined, { priceHistory: true }),
    listPlanning(),
    listImportBatches(null),
  ]);

  return {
    fileName: `moneytor-snapshot-${stamp}.json`,
    payload: {
      schemaVersion: "moneytor.export.v1",
      exportedAt: new Date().toISOString(),
      currencies: currenciesRes.rows.map((r) => ({
        code: r.code,
        displayName: r.display_name,
        exponent: r.minor_unit_exponent,
        isActive: r.is_active,
      })),
      catalogs: {
        providers,
        paymentNetworks,
        assetTypes,
        assetGroups,
        transactionCategories,
        chargeTypes,
        instrumentTypes,
      },
      assets,
      activities,
      investments: {
        totals: investments.totals,
        portfolios: investments.portfolios,
        instruments: investments.instruments,
        holdings: investments.holdings,
        trades: investments.trades,
        prices: investments.prices,
      },
      planning: planning.ready
        ? {
            budgets: planning.budgets,
            goals: planning.goals,
            reserves: planning.reserves,
            obligations: planning.obligations,
          }
        : null,
      importBatches,
    },
  };
}
