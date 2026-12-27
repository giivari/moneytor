import type { ReactNode } from "react";
import { ArrowsLeftRight, CheckCircle, Question, WarningCircle } from "@phosphor-icons/react";
import { formatMinor, formatSignedMinor } from "@/lib/finance/format";
import type { SyncDraftRecord } from "@/lib/sync/types";
import { BusyLabel } from "../shared/ui/busy-label";
import { CategoryMark } from "../shared/ui/category-mark";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { ICON_SM } from "../shared/ui/icon-size";

const dayFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" });
/** Tanggal WIB, misalnya "24 Des". */
export const draftDay = (iso: string) => dayFormat.format(new Date(iso));

/** "skipped": dilewati, masih bisa diurungkan. "sending": sedang dikirim. "leaving": sudah tersimpan, barisnya menutup. */
export type DraftRowState = "skipped" | "sending" | "leaving";

/** Nominal draft selalu termasuk biaya adminnya, di daftar maupun di riwayat. */
export function DraftAmount({ draft }: { draft: Pick<SyncDraftRecord, "kind" | "amountMinor" | "feeMinor" | "currency" | "exponent"> }) {
  const { kind, currency, exponent } = draft;
  const minor = (BigInt(draft.amountMinor) + BigInt(draft.feeMinor)).toString();
  if (kind === "transfer") return <FinancialAmount value={formatMinor(minor, currency, exponent)} level="entity" className="sync-draft-amount" />;
  const isIncome = kind === "income";
  return <FinancialAmount value={formatSignedMinor(isIncome ? minor : `-${minor}`, currency, exponent)} level="entity" className={`sync-draft-amount ${isIncome ? "pnl-positive" : "pnl-negative"}`} />;
}

const Needed = ({ children }: { children: ReactNode }) => <span className="list-warn"><WarningCircle size={14} weight="fill" aria-hidden="true" />{children}</span>;
/** Ikon kategori utamanya; tanda tanya bila kategorinya belum dikenali. */
export const DraftMark = ({ kind, rootId }: { kind: SyncDraftRecord["kind"]; rootId: string | undefined }) => <CategoryMark rootId={kind === "transfer" ? null : rootId} unset={kind === "transfer" ? ArrowsLeftRight : Question} />;

/** Satu draft satu baris. Menekan baris membuka form; tombol Catat hanya ada bila akun dan kategorinya sudah lengkap. Di ponsel Lewati dan Ubah ada di dalam form. */
export function SyncDraftRow({ draft, accountName, categoryName, categoryRootId, complete, state, recorded, busy, disabled, onOpen, onRecord, onSkip, onUndo, onEdit }: {
  draft: SyncDraftRecord;
  accountName: string | undefined;
  categoryName: string | undefined;
  categoryRootId: string | undefined;
  complete: boolean;
  state: DraftRowState | undefined;
  /** Baru saja tercatat; "Ubah" membuka transaksinya. */
  recorded: boolean;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onRecord: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onEdit: () => void;
}) {
  const transfer = draft.kind === "transfer";
  const needs = [...(!accountName || transfer ? ["akun"] : []), ...(!transfer && !categoryName ? ["kategori"] : [])];
  const mark = <DraftMark kind={draft.kind} rootId={categoryRootId} />;
  return (
    <li className="sync-draft-item" id={`sync-draft-${draft.id}`} data-leaving={state === "leaving" || undefined}>
      {recorded ? (
        <div className="sync-draft-skipped" data-recorded>
          {mark}
          <span className="sync-draft-done">
            <strong className="sync-draft-cut">{draft.merchantName}</strong>
            <span><CheckCircle size={ICON_SM} weight="fill" aria-hidden="true" /> Tercatat</span>
          </span>
          <DraftAmount draft={draft} />
          <button type="button" className="finance-secondary" autoFocus aria-label={`Ubah ${draft.merchantName}`} disabled={state !== undefined} onClick={onEdit}>Ubah</button>
        </div>
      ) : state ? (
        <div className="sync-draft-skipped">
          <span className="sync-draft-cut" id={`sync-draft-skipped-${draft.id}`}><strong>{draft.merchantName}</strong> dilewati</span>
          <button type="button" className="finance-secondary" autoFocus aria-describedby={`sync-draft-skipped-${draft.id}`} disabled={state !== "skipped"} onClick={onUndo}>Urungkan</button>
        </div>
      ) : (
        <div className="sync-draft-row">
          {mark}
          <button type="button" className="sync-draft-open" title={draft.merchantName} disabled={disabled} onClick={onOpen}><span className="sync-draft-cut">{draft.merchantName}</span></button>
          <DraftAmount draft={draft} />
          {/* Sempit: satu baris keterangan. Lebar: kolom sendiri-sendiri (sync.css). */}
          <span className="sync-draft-line">
            {needs.length > 0 && <Needed>Pilih {needs.join(", ")}</Needed>}
            <span className="sync-draft-cut">{[draftDay(draft.occurredAt), transfer ? "Transfer" : categoryName, accountName].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="sync-draft-account">
            {accountName && <span className="sync-draft-cut" title={accountName}>{accountName}{transfer && " →"}</span>}
            {(!accountName || transfer) && <Needed>Pilih akun</Needed>}
          </span>
          <span className="sync-draft-category">
            {transfer ? "Transfer" : categoryName ? <span className="sync-draft-cut" title={categoryName}>{categoryName}</span> : <Needed>Pilih kategori</Needed>}
          </span>
          <span className="sync-draft-date">{draftDay(draft.occurredAt)}</span>
          <span className="sync-row-actions">
            <button type="button" className="row-action sync-draft-skip" aria-label={`Lewati ${draft.merchantName}`} disabled={busy || state !== undefined} onClick={onSkip}>Lewati</button>
            {complete && <button type="button" className="row-action sync-draft-skip" aria-label={`Ubah ${draft.merchantName}`} disabled={disabled} onClick={onOpen}>Ubah</button>}
            <button type="button" className="finance-secondary" aria-label={`${complete ? "Catat" : "Lengkapi"} ${draft.merchantName}`} disabled={disabled} onClick={complete ? onRecord : onOpen}>
              <BusyLabel busy={busy} busyText="Mencatat…">{complete ? "Catat" : "Lengkapi"}</BusyLabel>
            </button>
          </span>
        </div>
      )}
    </li>
  );
}
