import { ArrowsLeftRight, DotsThree } from "@phosphor-icons/react";
import type { DimensionRow } from "@/lib/analytics/types";
import { plotPercent, wholePercent } from "@/lib/analytics/presentation";
import { formatMinor } from "@/lib/finance/format";
import { FinancialAmount } from "../../shared/ui/financial-amount";
import { CategoryMark, categoryLook, Mark, type CategoryTint } from "../../shared/ui/category-mark";
import { ICON_SM } from "../../shared/ui/icon-size";
import type { ReactNode } from "react";

const MAX_ROWS = 6;
type Bar = { key: string; name: string; mark: ReactNode; tint?: CategoryTint; minor: bigint };

/**
 * Belanja per kategori utama: ikon dan nama, batang, nominal, persen. Warnanya mengikuti kategori, tetapi tidak pernah berdiri sendiri.
 * `rows` sudah termasuk biaya dan refund transaksinya; sisanya sampai `totalMinor` adalah biaya di luar belanja, misalnya biaya transfer.
 */
export function InsightsComposition({ rows, totalMinor, currency, exponent }: {
  rows: DimensionRow[]; totalMinor: string; currency: string; exponent: number;
}) {
  const listed: Bar[] = rows.filter((row) => BigInt(row.spendingMinor) > 0n).map((row) => ({
    key: row.key, name: `${row.name}${row.archived ? " · Diarsipkan" : ""}`, minor: BigInt(row.spendingMinor),
    mark: <CategoryMark rootId={row.id} />, tint: row.id ? categoryLook(row.id)[1] : undefined,
  }));
  const other = BigInt(totalMinor) - rows.reduce((sum, row) => sum + BigInt(row.spendingMinor), 0n);
  if (other > 0n) listed.push({ key: "__other_charges", name: "Biaya di luar belanja", minor: other, mark: <Mark><ArrowsLeftRight size={ICON_SM} /></Mark> });
  listed.sort((a, b) => (a.minor === b.minor ? a.key.localeCompare(b.key) : a.minor > b.minor ? -1 : 1));
  const total = listed.reduce((sum, row) => sum + row.minor, 0n), rest = listed.length > MAX_ROWS ? listed.slice(MAX_ROWS - 1) : [];
  const shown: Bar[] = rest.length ? [...listed.slice(0, MAX_ROWS - 1), {
    key: "__rest", name: `Lainnya (${rest.length})`, minor: rest.reduce((sum, row) => sum + row.minor, 0n), mark: <Mark><DotsThree size={ICON_SM} /></Mark>,
  }] : listed;
  if (!shown.length) return <p className="insight-empty">Belum ada belanja untuk dikelompokkan menurut kategori.</p>;
  const largest = shown.reduce((max, row) => (row.minor > max ? row.minor : max), 0n);
  return (
    <ul className="insight-categories">
      {shown.map((row) => (
        <li key={row.key}>
          {row.mark}
          <span className="insight-category-name list-cut" title={row.name}>{row.name}</span>
          <span className="insight-category-bar" data-tint={row.tint} aria-hidden="true"><span style={{ width: `${plotPercent(row.minor, largest)}%` }} /></span>
          <FinancialAmount value={formatMinor(row.minor, currency, exponent)} />
          <small>{wholePercent(row.minor, total)}</small>
        </li>
      ))}
    </ul>
  );
}
