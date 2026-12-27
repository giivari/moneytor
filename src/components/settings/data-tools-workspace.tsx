"use client";

import { ArrowsLeftRight, ChartLineUp, Database, DownloadSimple, FileCsv, FilePdf, FileXls, Target, Wallet, type Icon } from "@phosphor-icons/react";
import { PageHeader } from "@/components/shared/layout/page-header";
import { Mark } from "../shared/ui/category-mark";
import { ICON_SM } from "../shared/ui/icon-size";
import { Kpis } from "../shared/ui/kpis";
import type { ExportDatasetKind } from "@/lib/exports/service";
import { useExportDownload } from "../shared/ui/export-download";

const EXPORT_DATASETS: {
  kind: ExportDatasetKind;
  title: string;
  icon: Icon;
  description: string;
}[] = [
  {
    kind: "transactions",
    title: "Transaksi",
    icon: ArrowsLeftRight,
    description: "Semua transaksi dengan biaya, kategori, dan status koreksinya.",
  },
  {
    kind: "assets",
    title: "Aset",
    icon: Wallet,
    description: "Semua akun dengan penyedia, kelompok, dan saldonya sekarang.",
  },
  {
    kind: "investments",
    title: "Investasi",
    icon: ChartLineUp,
    description: "Kepemilikan, harga terakhir, untung rugi, dan riwayat beli jual.",
  },
  {
    kind: "planning",
    title: "Rencana",
    icon: Target,
    description: "Batas pengeluaran, target, cadangan, dan kewajiban.",
  },
];

const FORMATS = [
  { format: "pdf", name: "PDF", Icon: FilePdf },
  { format: "xlsx", name: "Excel", Icon: FileXls },
  { format: "csv", name: "CSV", Icon: FileCsv },
] as const;

export function DataToolsWorkspace({
  counts,
}: {
  counts: { assets: number; activities: number; holdings: number; providers: number };
}) {
  const { pending, error, download } = useExportDownload();
  return (
    <div className="page import-page settings-page data-tools-page" aria-busy={pending}>
      <PageHeader title="Ekspor data" summary={<Kpis sets={[{ id: "data", name: "Jumlah data", figures: [
        { label: "Transaksi", value: String(counts.activities), plain: true },
        { label: "Akun", value: String(counts.assets), plain: true },
        { label: "Posisi investasi", value: String(counts.holdings), plain: true },
        { label: "Penyedia", value: String(counts.providers), plain: true },
      ] }]} />} />

      {error && <p className="finance-error" role="alert">{error}</p>}

      <section className="surface export-list" aria-label="Laporan per modul">
        <h2 className="list-band">Laporan per modul</h2>
        <div className="list-rows">
          {EXPORT_DATASETS.map((item) => (
            <div className="list-row export-row" data-row key={item.kind}>
              <Mark><item.icon size={ICON_SM} aria-hidden="true" /></Mark>
              <span className="list-copy">
                <strong className="list-cut">{item.title}</strong>
                <small className="list-cut" title={item.description}>{item.description}</small>
              </span>
              <span className="export-formats" role="group" aria-label={`Format unduhan ${item.title}`}>
                {FORMATS.map(({ format, name, Icon: FormatIcon }) => (
                  <a key={format} href={`/api/exports/download?type=${item.kind}&format=${format}`} download onClick={download} className="finance-secondary" aria-label={`Unduh ${item.title} sebagai ${name}`}>
                    <FormatIcon size={ICON_SM} aria-hidden="true" />
                    <span>{name}</span>
                  </a>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="surface export-list" aria-label="Snapshot JSON">
        <h2 className="list-band">Snapshot JSON</h2>
        <div className="list-row export-row" data-row>
          <Mark><Database size={ICON_SM} aria-hidden="true" /></Mark>
          <span className="list-copy">
            <strong className="list-cut">Snapshot data Moneytor</strong>
            <small className="list-cut"><code>moneytor.export.v1</code></small>
          </span>
          <span className="export-formats">
            <a href="/api/exports/download?type=snapshot" download onClick={download} className="finance-secondary">
              <DownloadSimple size={ICON_SM} aria-hidden="true" /> <span>Unduh JSON</span>
            </a>
          </span>
        </div>
        <p className="finance-hint export-note">
          Berisi katalog, akun, semua transaksi, investasi beserta riwayat harga, rencana, dan daftar impor. Belum
          berisi aturan otomatisasi, pengaturan sumber email, dan jadwal cicilan, jadi jangan dijadikan satu-satunya
          cadangan.
        </p>
      </section>
    </div>
  );
}
