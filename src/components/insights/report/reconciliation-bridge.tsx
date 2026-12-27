import type { FinancialMeasures, InvestmentFlows } from "@/lib/analytics/types";
import { computeReconciliationBridge } from "@/lib/analytics/cashflow-metrics";
import { signedMoney } from "@/lib/analytics/presentation";
import { FinancialAmount } from "../../shared/ui/financial-amount";

type Line = { label: string; /** Positif masuk, negatif keluar. */ minor: bigint; plain?: boolean; note?: string };

/** Satu kartu, dua sisi: yang mengubah kekayaan, dan semua uang yang lewat rekening (termasuk transfer, utang, dan investasi). */
export function InsightsReconciliationBridge({ summary, flows, currency, exponent }: {
  summary: FinancialMeasures; flows?: InvestmentFlows; currency: string; exponent: number;
}) {
  const bridge = computeReconciliationBridge(summary, flows);
  const sides: { title: string; about: string; lines: Line[]; parts: Line[] }[] = [
    {
      title: "Yang mengubah kekayaan", about: "Pemasukan dan belanja sungguhan. Belanja sudah dikurangi refund dan termasuk biaya serta pajak.",
      lines: [{ label: "Pemasukan", minor: bridge.incomeMinor }, { label: "Belanja dan biaya", minor: -bridge.spendingMinor }, { label: "Selisih", minor: bridge.netMinor }], parts: [],
    },
    {
      title: "Yang lewat rekening", about: "Semua uang yang masuk dan keluar rekening, termasuk yang hanya berpindah tempat.",
      lines: [{ label: "Total uang masuk", minor: bridge.totalKasMasukBruto }, { label: "Total uang keluar", minor: -bridge.totalKasKeluarBruto }, { label: "Perubahan kas", minor: bridge.selisihKasRekening }],
      parts: [
        { label: "Transfer antar akun dan talangan", minor: bridge.transferPrincipal, plain: true, note: "Dihitung di masuk dan keluar" },
        { label: "Pinjaman cair", minor: bridge.debtBorrowed, note: "Bukan pemasukan" },
        { label: "Pelunasan pokok utang", minor: -bridge.debtRepaid, note: "Bunganya termasuk biaya" },
        { label: "Pembelian investasi", minor: -bridge.invBuy, note: "Menjadi aset" },
        { label: "Penjualan investasi", minor: bridge.invSell },
      ].filter((line) => line.minor !== 0n),
    },
  ];
  const value = ({ minor, plain }: Line) => <FinancialAmount as="span" className={plain || minor === 0n ? "" : minor < 0n ? "insight-negative" : "insight-positive"}
    value={plain ? signedMoney(minor.toString(), currency, exponent).replace("+", "") : signedMoney(minor.toString(), currency, exponent)} />;
  const row = (line: Line) => <div key={line.label}><dt>{line.label}{line.note && <small>{line.note}</small>}</dt><dd>{value(line)}</dd></div>;
  return (
    <section className="surface insight-panel insight-flows full-only" aria-label="Yang mengubah kekayaan dan yang lewat rekening">
      {sides.map((side) => (
        <div key={side.title}>
          <header className="insight-card-head"><h2 title={side.about}>{side.title}</h2></header>
          <dl>{side.lines.map(row)}</dl>
          {side.parts.length > 0 && <details className="insight-inline-detail"><summary>Uang yang hanya berpindah</summary><p className="insight-note">{side.about}</p><dl>{side.parts.map(row)}</dl></details>}
        </div>
      ))}
    </section>
  );
}
