import type { DimensionRow } from "@/lib/analytics/types";
import { signedMoney } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { useMobileViewport } from "../../shared/list/use-mobile-viewport";

export function ReportMoney({
  value,
  currency,
  exponent,
  level = "supporting",
  className = "",
  suffix = "",
}: {
  value: string;
  currency: string;
  exponent: number;
  level?: "hero" | "summary" | "entity" | "row" | "supporting";
  className?: string;
  suffix?: string;
}) {
  const text = formatMinor(value, currency, exponent) + suffix;
  return <FinancialAmount value={text} level={level} as="span" className={`insight-money ${className}`} />;
}

export function ReportMetricRow({
  label,
  value,
  currency,
  exponent,
  sub,
}: {
  label: string;
  value: string;
  currency: string;
  exponent: number;
  sub?: string;
}) {
  const valBig = BigInt(value);
  const tone =
    valBig < 0n
      ? "insight-negative"
      : label.startsWith("P/L") && valBig > 0n
        ? "insight-positive"
        : valBig === 0n
          ? "insight-zero-muted"
          : "";
  return (
    <tr>
      <th scope="row">
        <strong>{label}</strong>
        {sub && <small className="u-cell-sub">{sub}</small>}
      </th>
      <td className={tone}>
        <ReportMoney value={value} currency={currency} exponent={exponent} />
      </td>
    </tr>
  );
}

export function AccountMutationTable({ rows }: { rows: DimensionRow[] }) {
  const mobile = useMobileViewport();
  if (!rows.length) return <p className="insight-note">Belum ada aktivitas tercatat pada periode ini.</p>;

  if (mobile) {
    return (
      <div className="u-table-wrap" tabIndex={0} role="region" aria-label="Tabel rincian mutasi per akun">
        <table className="u-table" aria-label="Rincian mutasi per akun">
          <thead>
            <tr>
              <th scope="col">Akun</th>
              <th scope="col">Mutasi bersih</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const inc = BigInt(row.incomeMinor);
              const trfIn = BigInt(row.transferInMinor ?? "0");
              const exp = BigInt(row.spendingMinor);
              const trfOut = BigInt(row.transferPrincipalMinor);
              const netMutation = inc + trfIn - exp - trfOut;
              const hasActivity = inc > 0n || trfIn > 0n || exp > 0n || trfOut > 0n;
              return (
                <tr key={row.key}>
                  <th scope="row">
                    <strong>{row.name}</strong>
                    {row.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                    <small className="u-cell-sub">
                      {hasActivity
                        ? [
                            exp > 0n ? `Belanja ${formatMinor(row.spendingMinor, row.currency, row.exponent)}` : null,
                            inc > 0n ? `Masuk ${formatMinor(row.incomeMinor, row.currency, row.exponent)}` : null,
                            `${row.activityCount}x transaksi`,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : "Tidak ada aktivitas"}
                    </small>
                  </th>
                  <td
                    className={
                      netMutation < 0n
                        ? "insight-negative"
                        : netMutation > 0n
                          ? "insight-positive"
                          : "insight-zero-muted"
                    }
                  >
                    <FinancialAmount
                      as="span"
                      value={signedMoney(netMutation.toString(), row.currency, row.exponent)}
                      className="insight-money"
                    />
                    <small className="u-cell-sub">
                      {inc + trfIn > 0n && exp + trfOut > 0n
                        ? `Masuk ${formatMinor((inc + trfIn).toString(), row.currency, row.exponent)}`
                        : "Mutasi bersih"}
                    </small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="u-table-wrap insight-chart-scroll" tabIndex={0} role="region" aria-label="Tabel rincian mutasi per akun">
      <table className="u-table" aria-label="Rincian mutasi per akun">
        <thead>
          <tr>
            <th scope="col">Akun</th>
            <th scope="col">Transaksi</th>
            <th scope="col">Pemasukan</th>
            <th scope="col">Transfer masuk</th>
            <th scope="col">Belanja &amp; biaya</th>
            <th scope="col">Transfer keluar</th>
            <th scope="col">Mutasi bersih</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const inc = BigInt(row.incomeMinor);
            const trfIn = BigInt(row.transferInMinor ?? "0");
            const exp = BigInt(row.spendingMinor);
            const trfOut = BigInt(row.transferPrincipalMinor);
            const netMutation = inc + trfIn - exp - trfOut;
            return (
              <tr key={row.key}>
                <th scope="row">
                  <strong>{row.name}</strong>
                  {row.archived && <em className="ui-chip" data-tone="neutral">Diarsipkan</em>}
                </th>
                <td className="insight-zero-muted">{row.activityCount}x</td>
                <td className={inc === 0n ? "insight-zero-muted" : "insight-positive"}>
                  <ReportMoney value={row.incomeMinor} currency={row.currency} exponent={row.exponent} />
                </td>
                <td className={trfIn === 0n ? "insight-zero-muted" : "insight-positive"}>
                  <ReportMoney value={row.transferInMinor ?? "0"} currency={row.currency} exponent={row.exponent} />
                </td>
                <td className={exp === 0n ? "insight-zero-muted" : "insight-negative"}>
                  <ReportMoney value={row.spendingMinor} currency={row.currency} exponent={row.exponent} />
                </td>
                <td className={trfOut === 0n ? "insight-zero-muted" : ""}>
                  <ReportMoney value={row.transferPrincipalMinor} currency={row.currency} exponent={row.exponent} />
                </td>
                <td
                  className={
                    netMutation < 0n
                      ? "insight-negative"
                      : netMutation > 0n
                        ? "insight-positive"
                        : "insight-zero-muted"
                  }
                >
                  <FinancialAmount
                    as="span"
                    value={signedMoney(netMutation.toString(), row.currency, row.exponent)}
                    className="insight-money"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
