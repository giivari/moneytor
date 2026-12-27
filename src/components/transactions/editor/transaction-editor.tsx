"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CaretDown, Info, X } from "@phosphor-icons/react";
import { isDedicatedCategory } from "@/lib/domain/catalog";
import {
  CREDIT_REMINDER_NOTE_PREFIX,
  calculateCreditInstallmentPlan,
  formatShortDueIso,
  isAfterCutoffDay,
  isCreditAsset,
  nextMonthlyDueDayIso,
  parseCreditMeta,
} from "@/lib/domain/credit";
import {
  editableInstallmentCharges,
  installmentEditDefaults,
  installmentPurchaseRequest,
  installmentTopUpRequest,
} from "@/lib/domain/credit-purchase";
import { buildEditorDraft, presetAccounts, type TransactionPreset } from "@/lib/domain/transaction-preset";
import { financeRequest, requestJson } from "@/lib/finance/client";
import { draftRecordError } from "@/lib/sync/draft-form";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { ActivityDraft, AdjustmentReason, AnyActivityKind, FinanceActivity } from "@/lib/finance/types";
import { useFinanceFeedback, useMutationPending } from "../../shared/ui/finance-feedback";
import { FinanceOptionsStatus, invalidateFinanceOptions, useFinanceDialog, useFinanceOptions } from "../../shared/ui/finance-form-hooks";
import { ICON_SM } from "../../shared/ui/icon-size";
import { afterBackLayer, BackLayer } from "../../shared/ui/use-back-layer";
import { BusyLabel } from "../../shared/ui/busy-label";
import { NON_ROUTINE_HINT, NON_ROUTINE_LABEL, SwitchRow } from "../../shared/ui/switch-row";
import { OptionalChargesEditor, type ChargeEditorRow } from "../../shared/ui/optional-charges-editor";
import { keepsAccountRole, resolveEditorAccounts, type RequiredAccountChoice } from "./account-selection";
import { CategoryCombobox, NO_CATEGORY } from "./category-combobox";
import { CreditInstallmentFields } from "./credit-installment-fields";
import { describeEntryDate } from "./entry-date";
import { AccountRow, AmountField, DateRow, SelectRow } from "./entry-rows";
import { allowedKindsOf, KIND_LABELS, KindPicker } from "./kind-picker";
import { cachedLastUsed, lastUsedAccounts, loadLastUsed, NOTHING_USED, rememberLastUsed, withLatest, type LastUsed } from "./last-used";
import {
  computeBalanceAfter,
  computeSplitBreakdown,
  computeTransferFeeAmounts,
  computeTransferFeeSummaryHint,
  localDate,
  safeOccurredAtIso,
  type SplitFriendRow,
  type TransferFeeMode,
} from "./payload-builders";
import { DateSheet, ExtraSheet, KindSheet, MoreSheet, SheetRow, type PhoneExtra, type PhoneSheet } from "./phone-tools";
import { RefundOriginPicker } from "./refund-origin-picker";
import { originProblem, refundableMinor, type OwnRefund } from "./refund-origin-rules";
import { SplitBillFields } from "./split-bill-fields";
import { TransferFeeFields } from "./transfer-fee-fields";
import { useFormMode } from "../../shared/ui/use-form-mode";
import { useVisibleHeight } from "../../shared/ui/use-visible-height";

const EMPTY_SPLIT: SplitFriendRow[] = [{ id: "f-1", name: "", amount: "" }];
const ADJUSTMENT_REASONS: Partial<Record<AdjustmentReason, string>> = {
  reconciliation: "Samakan saldo",
  opening_debt: "Saldo awal utang",
};

export type SavedEditorActivity = {
  activityId: string;
  kind: AnyActivityKind;
  categoryId?: string;
};

export function TransactionEditor({
  onClose,
  initial,
  preset,
  requireAccountChoice,
  draftId,
  onSaved,
  onSkip,
  layered = false,
}: {
  onClose: () => void;
  initial?: FinanceActivity;
  preset?: TransactionPreset;
  /** Email drafts: accounts must be chosen, never prefilled by a guess. The refunded expense is always chosen, in every form. */
  requireAccountChoice?: RequiredAccountChoice;
  /** Email drafts: the idempotency key of every posting, the same key "Catat" uses, so one draft is recorded once. */
  draftId?: string;
  /** Runs after the posting. When it fails, only this step is repeated; the posting is not. */
  onSaved?: (saved: SavedEditorActivity) => Promise<void> | void;
  /** Email drafts: "Lewati" on phones, where the list row has no room for it. */
  onSkip?: () => void;
  /** Dibuka dari halaman ponsel lain (`FormSheet`): tombol Kembali menutup form ini dulu, bukan halaman di bawahnya. */
  layered?: boolean;
}) {
  const { refresh, reportActivity } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const replay = useRef<{ payload: string; key: string; reminderKey: string } | null>(null);
  // Kunci idempotensi tetap per payload untuk split bill (1 atau banyak teman) dalam satu transaksi atomik.
  const splitReplay = useRef<{ payload: string; key: string } | null>(null);
  // Transaksinya sudah tercatat, tetapi draftnya belum ditandai: tombol simpan hanya mengulang langkah ini.
  const resume = useRef<(() => Promise<void>) | null>(null);
  const [unmarked, setUnmarked] = useState(false);
  const { options, optionsError, retry, reload } = useFinanceOptions();
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  // `touched`: ada isian yang akan hilang bila form ditutup. `leaving`: pertanyaannya sedang tampil.
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const focusBeforeLeaving = useRef<HTMLElement | null>(null);
  // "Simpan & catat lagi": `round` bertambah setiap kali form dikosongkan untuk transaksi berikutnya.
  const repeat = useRef(false);
  const [round, setRound] = useState(0);
  useVisibleHeight(dialog);
  // Susunannya saja yang berbeda per lebar layar; isian, aturan, dan cara menyimpannya sama.
  const mode = useFormMode();
  const phone = mode === "phone";
  const hasBackLayer = layered && phone;
  /** Naik setiap kali Kembali ditekan tetapi form tetap terbuka: lapisannya dipasang lagi. */
  const [backs, setBacks] = useState(0);
  const [sheet, setSheet] = useState<PhoneSheet | null>(null);
  // Ponsel: setelah Simpan ditekan, baris yang belum diisi berwarna kuning dan membawa pesannya sampai diisi.
  const [checked, setChecked] = useState(false);
  const [explained, setExplained] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const { pending, begin, finish } = useMutationPending();
  const [kind, setKind] = useState<AnyActivityKind>(initial?.kind ?? preset?.kind ?? "expense");
  const [amount, setAmount] = useState(initial ? minorToInput(initial.baseAmountMinor, initial.exponent) : preset?.amount ?? "");
  const [accountId, setAccountId] = useState(initial ? initial.sourceAssetId ?? initial.destinationAssetId ?? "" : presetAccounts(preset, kind).accountId);
  const [destinationId, setDestinationId] = useState(initial ? initial.destinationAssetId ?? "" : presetAccounts(preset, kind).destinationId);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? preset?.categoryId ?? "");
  // Kosong berarti belum dipilih; "Tanpa kategori" harus dipilih dengan sengaja.
  const [withoutCategory, setWithoutCategory] = useState(Boolean(initial && !initial.categoryId));
  const [occurredAt, setOccurredAt] = useState(localDate(initial?.occurredAt ?? preset?.occurredAt));
  const [note, setNote] = useState(initial?.note ?? preset?.note ?? "");
  const [refundOfActivityId, setRefundOfActivityId] = useState(initial?.refundOfActivityId ?? preset?.refundOfActivityId ?? "");
  const [adjustmentReason, setAdjustmentReason] = useState<AdjustmentReason>(initial?.adjustmentReason ?? "reconciliation");
  const [adjustmentDirection, setAdjustmentDirection] = useState<"increase" | "decrease">(
    (initial ? initial.kind === "adjustment" && initial.sourceAssetId : preset?.flow === "out") ? "decrease" : "increase",
  );
  const [repayInterest, setRepayInterest] = useState(
    initial?.kind === "repay" && initial.charges[0] ? minorToInput(initial.charges[0].amountMinor, initial.exponent) : "",
  );
  const [interestShown, setInterestShown] = useState(Boolean(repayInterest));
  const [refundOrigin, setRefundOrigin] = useState<FinanceActivity | null>(null);
  const [ownRefund, setOwnRefund] = useState<OwnRefund>(null);
  // Nominal yang diisikan dari sisa asalnya, bukan diketik: tidak menyaring daftar, dan ikut berganti bila asalnya diganti.
  const [filledAmount, setFilledAmount] = useState(preset?.refundOfActivityId ? preset.amount ?? "" : "");

  // Correcting an installment purchase or top-up starts from its stored tenor and monthly interest.
  const initialInstallment = initial?.kind === "expense" || initial?.kind === "transfer" ? installmentEditDefaults(initial.creditInstallments) : initial?.creditInstallments ? installmentEditDefaults(initial.creditInstallments) : null;
  // The fee of a stored top-up holds the interest of every month; only the rest is the owner's own transfer fee.
  const storedTopUpInterest = initialInstallment && initial?.kind === "transfer" ? BigInt(initialInstallment.interestFlatMinor) * BigInt(initialInstallment.tenorMonths) : 0n;
  const storedOwnFee = initial?.kind === "transfer" && initial.charges[0] ? BigInt(initial.charges[0].amountMinor) - storedTopUpInterest : 0n;
  const [tenorMonths, setTenorMonths] = useState<number>(initialInstallment?.tenorMonths ?? 1);
  const [interestMode, setInterestMode] = useState<"percent" | "flat_minor">(initialInstallment?.interestMode ?? "percent");
  const [interestValue, setInterestValue] = useState<string>(
    initialInstallment && initial ? minorToInput(initialInstallment.interestFlatMinor, initial.exponent) : "");
  const [cycleOverride, setCycleOverride] = useState<"auto" | "current" | "next">("auto");
  const [charges, setCharges] = useState<ChargeEditorRow[]>(
    initial?.kind === "expense" ? (initialInstallment ? editableInstallmentCharges(initial.charges) : initial.charges).map((charge) => ({
      id: charge.id, typeId: charge.typeId, amount: minorToInput(charge.amountMinor, initial.exponent),
    })) : []);
  const initialTransferFee =
    initial?.kind === "transfer" && storedOwnFee > 0n
      ? minorToInput(storedOwnFee.toString(), initial.exponent)
      : preset?.kind === "transfer" && preset.fee
        ? preset.fee
        : "";
  const [fee, setFee] = useState(initialTransferFee);
  const [chargesEnabled, setChargesEnabled] = useState(initial?.kind === "expense"
    && (initialInstallment ? editableInstallmentCharges(initial.charges) : initial.charges).length > 0);
  const [feeEnabled, setFeeEnabled] = useState(Boolean(initialTransferFee));
  const seededPresetFeeRef = useRef(false);
  const [feeMode, setFeeMode] = useState<TransferFeeMode>("addon");
  const [deductedFee, setDeductedFee] = useState("");

  const [nonRoutine, setNonRoutine] = useState(Boolean((initial?.kind === "expense" || initial?.kind === "income") && initial.nonRoutine));
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitFriends, setSplitFriends] = useState<SplitFriendRow[]>(EMPTY_SPLIT);
  const [splitMode, setSplitMode] = useState<"custom" | "equal">("custom");

  const accountChoiceRequired = Boolean(requireAccountChoice);
  // Awal Catat: akun yang terakhir dipakai untuk jenis ini. Kategori selalu dipilih sendiri. Koreksi memakai data aslinya, draft email dipilih sendiri.
  const usesLastUsed = !initial && !accountChoiceRequired;
  const assets = options?.assets;
  const [lastUsedByKind, setLastUsedByKind] = useState<Partial<Record<AnyActivityKind, LastUsed>>>({});
  const lastUsed = lastUsedByKind[kind] ?? cachedLastUsed(kind) ?? NOTHING_USED;
  const refreshed = useRef(new Set<AnyActivityKind>());
  useEffect(() => {
    if (!assets || refreshed.current.has(kind)) return;
    let current = true;
    loadLastUsed(kind, assets)
      .then((value) => {
        refreshed.current.add(kind);
        const before = cachedLastUsed(kind);
        rememberLastUsed(kind, value);
        // Riwayat dimuat ulang tiap form dibuka, tetapi akun yang sudah tampil tidak boleh berganti sendiri.
        if (current) setLastUsedByKind((previous) => ({ ...previous, [kind]: before?.accountId ? { ...value, accountId: before.accountId, destinationId: before.destinationId } : value }));
      })
      // Tanpa riwayat, akun tetap kosong dan dipilih sendiri.
      .catch(() => undefined);
    return () => { current = false; };
  }, [assets, kind]);
  const defaults = usesLastUsed ? lastUsedAccounts(lastUsed, assets ?? [], presetAccounts(preset, kind).destinationId || undefined) : null;
  const {
    active,
    requiresLiabilityPrimary,
    primaryPool,
    effectivePrimaryPool,
    account,
    currency,
    exponent,
    effectiveDestinationOptions,
    destination,
    accountEmptyReason,
    destinationEmptyReason,
  } = resolveEditorAccounts({ assets: assets ?? [], kind, adjustmentReason, accountId: accountId || defaults?.accountId || "", destinationId: destinationId || defaults?.destinationId || "", savedAccountId: initial?.sourceAssetId ?? initial?.destinationAssetId,
    accountUses: lastUsed.accountUses, destinationUses: lastUsed.destinationUses, requireAccountChoice });
  function changeKind(next: AnyActivityKind) {
    // A receiving account must not silently become the paying one (or the reverse) in a draft.
    if (accountChoiceRequired && !keepsAccountRole(kind, next)) {
      setAccountId("");
      setDestinationId("");
    }
    // Di Catat, setiap jenis dimulai dari akun yang terakhir dipakai untuk jenis itu.
    if (usesLastUsed) {
      const placed = presetAccounts(preset, next);
      setAccountId(placed.accountId);
      setDestinationId(placed.destinationId);
    }
    setKind(next);
  }
  function selectKind(next: AnyActivityKind) {
    if (next === kind) return;
    setChecked(false);
    changeKind(next);
    setSplitEnabled(false);
    setCategoryId("");
    setWithoutCategory(false);
  }
  const categories =
    options?.catalogs.transactionCategories.filter(
      (item) => item.appliesTo === kind && (!isDedicatedCategory(item) || item.id === initial?.categoryId),
    ) ?? [];
  const chargeTypes = useMemo(
    () => options?.catalogs.chargeTypes.filter((item) => item.systemKey !== "transfer_fee") ?? [],
    [options?.catalogs.chargeTypes],
  );

  useEffect(() => {
    if (seededPresetFeeRef.current || initial || preset?.kind !== "expense" || !preset.fee || !chargeTypes.length) {
      return;
    }
    const adminCharge =
      chargeTypes.find((item) => item.systemKey === "admin_fee" || item.systemKey === "service_fee") ?? chargeTypes[0];
    if (!adminCharge) return;
    seededPresetFeeRef.current = true;
    setChargesEnabled(true);
    setCharges([{ id: "preset-fee", typeId: adminCharge.id, amount: preset.fee }]);
  }, [chargeTypes, initial, preset?.fee, preset?.kind]);

  // Asal yang sudah ditentukan (koreksi, tombol "Catat refund"): rinciannya dari versi terakhir pengeluaran itu, setua apa pun.
  const givenOrigin = initial?.refundOfActivityId ?? preset?.refundOfActivityId;
  const refundedBefore = initial?.kind === "refund" ? initial.baseAmountMinor : null;
  useEffect(() => {
    if (!givenOrigin) return;
    let current = true;
    requestJson<{ item: FinanceActivity }>(`/api/finance/activities/${givenOrigin}`, { cache: "no-store" })
      .then(({ item }) => {
        if (!current) return;
        setRefundOrigin((picked) => picked ?? item);
        if (refundedBefore) setOwnRefund({ originId: item.id, amountMinor: refundedBefore });
      })
      // Tanpa rinciannya, pilihan tetap tersimpan dan server yang memeriksa sisanya.
      .catch(() => undefined);
    return () => { current = false; };
  }, [givenOrigin, refundedBefore]);
  const amountMinor = (() => { try { return amount.trim() ? BigInt(inputToMinor(amount, exponent)) : null; } catch { return null; } })();
  const refundProblem = kind === "refund" && refundOrigin ? originProblem(refundOrigin, currency, amountMinor, ownRefund, (minor) => formatMinor(minor, currency, exponent)) : null;
  function pickRefundOrigin(item: FinanceActivity) {
    touch();
    setRefundOrigin(item);
    setRefundOfActivityId(item.id);
    if (!amount.trim() || amount === filledAmount) {
      const left = minorToInput(refundableMinor(item, ownRefund).toString(), item.exponent);
      setAmount(left);
      setFilledAmount(left);
    }
  }
  /** Pengeluaran asalnya tidak ada di catatan: uangnya tetap masuk ke akun yang sama, sebagai pemasukan. */
  function recordRefundAsIncome() {
    touch();
    setChecked(false);
    setAccountId(account?.id ?? "");
    setKind("income");
    setCategoryId("");
    setWithoutCategory(false);
    setRefundOrigin(null);
    setRefundOfActivityId("");
    if (amount === filledAmount) setAmount("");
    if (!phone) requestAnimationFrame(() => amountRef.current?.focus());
  }

  const isDebtScheduleApplicable =
    kind === "borrow" || (kind === "adjustment" && adjustmentReason === "opening_debt");
  const isCreditPurchase =
    (!initial || Boolean(initialInstallment)) &&
    (kind === "expense" || (kind === "transfer" && Boolean(destination && !isCreditAsset(destination)))) &&
    Boolean(account && isCreditAsset(account));
  const creditMeta = parseCreditMeta(account?.note);
  const dueDay = creditMeta.dueDay;
  const cutoffDay = creditMeta.cutoffDay;

  const previewOccurredAtIso = safeOccurredAtIso(occurredAt) ?? new Date().toISOString();
  const autoAfterCutoff = isAfterCutoffDay(previewOccurredAtIso, cutoffDay, dueDay);
  const targetCycle: "current" | "next" =
    cycleOverride === "auto" ? (autoAfterCutoff ? "next" : "current") : cycleOverride;

  const currentDueShort = formatShortDueIso(nextMonthlyDueDayIso(dueDay, 0));
  const nextDueShort = formatShortDueIso(nextMonthlyDueDayIso(dueDay, 1));

  let creditPlan: ReturnType<typeof calculateCreditInstallmentPlan> | null = null;
  if ((isCreditPurchase || (isDebtScheduleApplicable && tenorMonths > 1)) && amount.trim()) {
    try {
      const principalMinorStr = inputToMinor(amount, exponent);
      const parsedPercent =
        !isDebtScheduleApplicable && interestMode === "percent" && interestValue.trim()
          ? Number(interestValue.trim().replace(",", "."))
          : 0;
      const parsedFlatMinor =
        !isDebtScheduleApplicable && interestMode === "flat_minor" && interestValue.trim()
          ? inputToMinor(interestValue.trim(), exponent)
          : "0";
      creditPlan = calculateCreditInstallmentPlan({
        principalMinorStr,
        tenorMonths,
        interestMode: isDebtScheduleApplicable ? "flat_minor" : interestMode,
        interestRatePercent: parsedPercent,
        interestFlatMinorStr: parsedFlatMinor,
      });
    } catch {
      creditPlan = null;
    }
  }

  const transferFeeSummaryHint = computeTransferFeeSummaryHint({
    kind,
    feeEnabled,
    feeMode,
    fee,
    deductedFee,
    amount,
    currency,
    exponent,
  });

  const splitBreakdown = computeSplitBreakdown({
    kind,
    splitEnabled,
    amount,
    splitFriends,
    currency,
    exponent,
  });

  async function finishSaved(saved: SavedEditorActivity | null, rest: () => Promise<void> | void) {
    if (onSaved && saved) {
      try {
        await onSaved(saved);
      } catch (cause) {
        resume.current = () => finishSaved(saved, rest);
        setUnmarked(true);
        refresh();
        throw new Error(`Transaksi sudah tercatat, tetapi draft belum ditandai selesai. ${cause instanceof Error ? cause.message : "Coba lagi."}`);
      }
    }
    await rest();
  }
  const asksBeforeClosing = touched && !unmarked;
  function touch() {
    setTouched(true);
    setLeaving(false);
  }
  function requestClose() {
    if (pending) return;
    if (!asksBeforeClosing) return dialog.current?.close();
    if (!leaving) focusBeforeLeaving.current = document.activeElement as HTMLElement | null;
    setLeaving(true);
  }
  function stay() {
    setLeaving(false);
    (focusBeforeLeaving.current?.isConnected ? focusBeforeLeaving.current : amountRef.current)?.focus();
  }
  /** Menunjukkan hasilnya di barisnya atau lewat pesan kecil. Form dari draft tidak melapor: hasilnya tampil di baris draft itu. */
  function report(id: string, amountMinor: string, options: { detail?: string; formOpen: boolean; editable?: boolean }) {
    if (onSaved || !account) return;
    const name = (kind === "expense" || kind === "income") && categories.find((item) => item.id === categoryId)?.displayName;
    reportActivity({ id, title: name || KIND_LABELS[kind], amount: formatMinor(amountMinor, currency, exponent), result: initial ? "diubah" : "tercatat", detail: options.detail, editable: options.editable }, options);
  }
  const canRepeat = !initial && !onSaved && !preset?.destinationId && !preset?.refundOfActivityId;
  function saveAndRepeat() {
    if (phone ? !readyOnPhone() : !formRef.current?.reportValidity()) return;
    repeat.current = true;
    formRef.current?.requestSubmit();
  }
  /** Setelah tersimpan: tutup, atau kosongkan form. Akun dan tanggal tetap; semua isian milik transaksi tadi dibuang. */
  function done(again: boolean) {
    if (!initial && account) {
      const next = withLatest(lastUsed, { accountId: account.id, destinationId: destination?.id ?? "", categoryId, note });
      rememberLastUsed(kind, next);
      setLastUsedByKind((previous) => ({ ...previous, [kind]: next }));
    }
    if (!again) return onClose();
    // Kunci lama harus dibuang: transaksi kedua yang isinya sama persis bukan pengulangan kiriman pertama.
    replay.current = null;
    splitReplay.current = null;
    setAccountId(account?.id ?? "");
    setDestinationId(destination?.id ?? "");
    setAmount("");
    setCategoryId("");
    setWithoutCategory(false);
    setNote("");
    setRefundOfActivityId("");
    setRefundOrigin(null);
    setFilledAmount("");
    setCharges([]);
    setChargesEnabled(false);
    setFee("");
    setDeductedFee("");
    setFeeMode("addon");
    setFeeEnabled(false);
    setRepayInterest("");
    setInterestShown(false);
    setTenorMonths(1);
    setInterestValue("");
    setInterestMode("percent");
    setCycleOverride("auto");
    setSplitEnabled(false);
    setSplitFriends(EMPTY_SPLIT);
    setSplitMode("custom");
    setNonRoutine(false);
    setTouched(false);
    setChecked(false);
    setRound((value) => value + 1);
  }
  // Kursor di nominal saat form siap dan setiap mulai putaran baru (setelah fieldset aktif lagi).
  const ready = Boolean(options);
  const focusedRound = useRef(-1);
  useEffect(() => {
    if (!ready || pending || focusedRound.current === round) return;
    focusedRound.current = round;
    // Draft yang belum lengkap langsung ke bagian yang kurang.
    ((draftId && formRef.current?.querySelector<HTMLElement>('button[data-needed="true"], [data-needed="true"] :is(select, input)')) || amountRef.current)?.focus();
  }, [ready, pending, round, draftId]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const again = repeat.current;
    repeat.current = false;
    if (phone && !resume.current && !readyOnPhone()) return;
    if (!begin()) return; setError("");
    try {
      if (resume.current) return await resume.current();
      const occurredAtIso = safeOccurredAtIso(occurredAt);
      if (!occurredAtIso) throw new Error("Isi waktu transaksi yang valid.");
      if (!account) throw new Error(accountChoiceRequired ? "Pilih akun dulu." : active.length ? "Pilih akun dulu." : "Buat aset terlebih dahulu.");
      if ((kind === "transfer" || kind === "borrow" || kind === "repay") && !destination) {
        throw new Error("Pilih dua aset aktif dengan mata uang yang sama.");
      }
      if (requiresLiabilityPrimary && account.assetClass !== "liability") {
        throw new Error("Pilih akun kewajiban (liability) untuk transaksi ini.");
      }
      if (kind === "repay" && destination?.assetClass !== "liability") {
        throw new Error("Pilih akun kewajiban (liability) sebagai tujuan pelunasan.");
      }
      if (kind === "refund" && !refundOfActivityId) {
        throw new Error("Pilih pengeluaran asal yang di-refund.");
      }
      if (refundProblem) throw new Error(refundProblem);
      if ((kind === "expense" || kind === "income") && !categoryId && !withoutCategory) throw new Error("Pilih kategori dulu.");
      const rawPrincipalMinor = inputToMinor(amount, exponent);
      const parsedPercent =
        !isDebtScheduleApplicable && interestMode === "percent" && interestValue.trim()
          ? Number(interestValue.trim().replace(",", "."))
          : 0;
      const parsedFlatMinor =
        !isDebtScheduleApplicable && interestMode === "flat_minor" && interestValue.trim()
          ? inputToMinor(interestValue.trim(), exponent)
          : "0";

      const hasDebtSchedule = isDebtScheduleApplicable && tenorMonths > 1;
      const plan = isCreditPurchase || hasDebtSchedule
        ? calculateCreditInstallmentPlan({
            principalMinorStr: rawPrincipalMinor,
            tenorMonths,
            interestMode: isDebtScheduleApplicable ? "flat_minor" : interestMode,
            interestRatePercent: parsedPercent,
            interestFlatMinorStr: parsedFlatMinor,
          })
        : null;

      if (splitEnabled && !initial && kind === "expense") {
        const validFriends = splitFriends.filter(
          (f) => f.amount.trim() && BigInt(inputToMinor(f.amount.trim(), exponent)) > 0n
        );
        if (validFriends.length > 0) {
          const splitCharges = (chargesEnabled ? charges : []).map((charge) => ({
            typeId: charge.typeId,
            amountMinor: inputToMinor(charge.amount, exponent),
          }));
          const totalBayarBig = BigInt(rawPrincipalMinor);
          const totalFriendsTalangan = validFriends.reduce(
            (sum, f) => sum + BigInt(inputToMinor(f.amount.trim(), exponent)),
            0n
          );
          if (totalFriendsTalangan > totalBayarBig) {
            throw new Error("Total talangan tidak boleh melebihi jumlah pembayaran.");
          }

          const splits = validFriends.map((f) => ({
            reimbursedMinor: inputToMinor(f.amount.trim(), exponent),
            person: f.name.trim() || undefined,
          }));
          const splitPayload = JSON.stringify({
            amount,
            accountId: account.id,
            categoryId,
            occurredAt,
            note,
            splitCharges,
            splits,
            nonRoutine,
          });
          if (splitReplay.current?.payload !== splitPayload) {
            splitReplay.current = { payload: splitPayload, key: draftId ?? crypto.randomUUID() };
          }
          const splitResult = await financeRequest<{
            personalActivityId: string | null;
            transferActivityId: string;
            receivableAssetId: string;
            receivableCreated: boolean;
            transfers?: { transferActivityId: string; receivableAssetId: string; receivableCreated: boolean }[];
          }>("split-bill", {
            idempotencyKey: splitReplay.current.key,
            sourceAssetId: account.id,
            totalMinor: rawPrincipalMinor,
            occurredAt: occurredAtIso,
            categoryId: categoryId || undefined,
            charges: splitCharges.length ? splitCharges : undefined,
            note: note.trim() || undefined,
            splits,
            nonRoutine: nonRoutine || undefined,
          });
          if (splitResult.receivableCreated) {
            invalidateFinanceOptions();
          }
          await finishSaved({
            activityId: splitResult.personalActivityId ?? splitResult.transferActivityId,
            kind: "expense",
            categoryId: categoryId || undefined,
          }, () => {
            refresh();
            // Tanpa bagian sendiri yang tercatat hanya talangannya, dan itu tidak dibuka lewat "Ubah".
            report(splitResult.personalActivityId ?? splitResult.transferActivityId, rawPrincipalMinor, {
              detail: `· talangan ${validFriends.length} teman`, formOpen: again, editable: splitResult.personalActivityId !== null,
            });
            done(again);
          });
          return;
        }
      }

      let finalAmountMinor = rawPrincipalMinor;
      let finalTransferFeeMinor: string | undefined = undefined;
      // Installment top-up: the destination gets the full principal now and the ledger carries principal plus the
      // interest of every month; the server splits it into one installment row per due month of the credit account.
      const isInstallmentTopUp = kind === "transfer" && isCreditPurchase && Boolean(plan) && tenorMonths > 1;

      if (kind === "transfer") {
        const transferPrincipalMinor = rawPrincipalMinor;
        const { addonFeeBig, deductedFeeBig } = computeTransferFeeAmounts({
          feeEnabled,
          feeMode,
          fee,
          deductedFee,
          exponent,
        });

        if (deductedFeeBig > 0n && deductedFeeBig >= BigInt(transferPrincipalMinor)) {
          throw new Error("Biaya potong di tujuan tidak boleh melebihi atau sama dengan nominal transaksi.");
        }

        finalAmountMinor = (BigInt(transferPrincipalMinor) - deductedFeeBig).toString();

        // Interest of every month is booked now, like an installment purchase; the schedule rows only split the bill.
        const creditInterest = isCreditPurchase && plan ? BigInt(installmentTopUpRequest(plan, tenorMonths).transferFeeMinor) : 0n;
        const totalFee = addonFeeBig + deductedFeeBig + creditInterest;
        if (totalFee > 0n) {
          finalTransferFeeMinor = totalFee.toString();
        }
      }
      // Installment purchase: what is posted now and what the server schedules for the later months.
      const interestChargeTypeId = options?.catalogs.chargeTypes.find((item) => item.systemKey === "installment_interest")?.id;
      const loanInterestChargeTypeId = options?.catalogs.chargeTypes.find((item) => item.systemKey === "loan_interest")?.id;
      const purchase = kind === "expense" && isCreditPurchase && plan && tenorMonths > 1
        ? installmentPurchaseRequest(plan, tenorMonths, interestChargeTypeId)
        : null;
      if (kind === "expense") finalAmountMinor = purchase ? purchase.amountMinor : plan ? plan.firstMonthTotalMinor : rawPrincipalMinor;

      const postedAmountMinor = finalAmountMinor;

      const effectiveNote =
        isCreditPurchase && tenorMonths > 1
          ? isInstallmentTopUp
            ? `${note.trim() || account.displayName} (Dicicil ${tenorMonths}x · tagihan 1/${tenorMonths})`
            : `${note.trim() || account.displayName} (Dicicil ${tenorMonths}x)`
          : note;

      const repayInterestMinor =
        kind === "repay" && repayInterest.trim() ? inputToMinor(repayInterest.trim(), exponent) : "0";
      const expenseCharges =
        kind === "expense"
          ? [
              ...(chargesEnabled ? (purchase ? editableInstallmentCharges(charges, interestChargeTypeId) : charges) : []).map((charge) => ({
                typeId: charge.typeId,
                amountMinor: inputToMinor(charge.amount, exponent),
              })),
              ...(purchase?.charges ?? []),
            ]
          : undefined;

      const draft: ActivityDraft = buildEditorDraft({
        kind,
        amountMinor: postedAmountMinor,
        occurredAt: occurredAtIso,
        note: effectiveNote,
        primaryAssetId: account.id,
        destinationAssetId: destination?.id,
        categoryId: categoryId || undefined,
        transferFeeMinor: finalTransferFeeMinor,
        expenseCharges,
        repayInterestMinor,
        loanInterestChargeTypeId,
        refundOfActivityId,
        adjustmentReason,
        adjustmentDirection,
        // Koreksi mengirim tandanya juga saat dilepas; tanpa itu server meneruskan tanda transaksi lama.
        nonRoutine: nonRoutine || (initial?.nonRoutine ? false : undefined),
      });
      const payload = JSON.stringify({ id: initial?.id, draft, tenorMonths: isCreditPurchase || hasDebtSchedule ? tenorMonths : 1, targetCycle });
      if (replay.current?.payload !== payload) replay.current = { payload, key: draftId ?? crypto.randomUUID(), reminderKey: draftId ?? crypto.randomUUID() };
      // The server assigns a credit outflow to the next billing cycle in the same database transaction as
      // the posting, using the authoritative ledger impact and the freshly locked account note.
      const savedResult = (await financeRequest(initial ? "replace" : "post", {
        id: initial?.id,
        draft,
        idempotencyKey: replay.current.key,
        // The effective cycle (automatic or manual override) is stored with the activity so a later void or
        // correction releases exactly what this posting deferred.
        ...(isCreditPurchase || hasDebtSchedule ? { creditCycle: targetCycle } : {}),
        ...(purchase
          ? { creditInstallments: purchase.creditInstallments }
          : (isCreditPurchase || hasDebtSchedule) && plan && tenorMonths > 1
            ? {
                creditInstallments: {
                  count: tenorMonths,
                  principalMinor: plan.monthlyPrincipalMinor,
                  interestMinor: isDebtScheduleApplicable ? "0" : plan.monthlyInterestMinor,
                },
              }
            : {}),
      })) as { id?: string };

      const reminderKey = replay.current.reminderKey;
      await finishSaved(!initial && savedResult?.id ? {
        activityId: savedResult.id,
        kind,
        categoryId: kind === "expense" || kind === "income" ? categoryId || undefined : undefined,
      } : null, async () => {
        // Reminders were created with the original purchase; a correction does not add a second set.
        if (!initial && isCreditPurchase && plan && plan.futureInstallmentsMinor.length > 0) {
          const startOffset = targetCycle === "next" ? 2 : 1;
          const labelBase = note.trim() || categories.find((c) => c.id === categoryId)?.displayName || account.displayName;
          const installments = plan.futureInstallmentsMinor.map((amt, idx) => ({
            title: `Cicilan ${idx + 2}/${tenorMonths} · ${account.displayName} (${labelBase})`.slice(0, 120),
            amountMinor: amt,
            dueOn: nextMonthlyDueDayIso(dueDay, idx + startOffset),
            // The amount is already inside the credit account's schedule for that month; the prefix keeps the
            // reminder out of the planning totals so it is not counted twice.
            note: `${CREDIT_REMINDER_NOTE_PREFIX} cicilan ini sudah termasuk tagihan ${account.displayName} jatuh tempo ${formatShortDueIso(nextMonthlyDueDayIso(dueDay, idx + startOffset))}. Total ${tenorMonths}x = ${formatMinor(plan.grandTotalMinor, currency, exponent)}.`.slice(0, 500),
          }));
          await requestJson("/api/planning", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save-installments",
              title: `Cicilan ${account.displayName}`,
              currency,
              installments,
              idempotencyKey: reminderKey,
            }),
            cache: "no-store",
          });
        }

        refresh();
        if (savedResult?.id) report(savedResult.id, rawPrincipalMinor, {
          detail: initial || !isCreditPurchase ? undefined
            : `· ${tenorMonths > 1 ? `cicilan ${tenorMonths}x, mulai ` : ""}tagihan ${targetCycle === "next" ? nextDueShort : currentDueShort}`,
          formOpen: again,
        });
        done(again);
      });
    } catch (cause) { setError(draftId ? draftRecordError(cause, "Transaksi gagal disimpan.") : cause instanceof Error ? cause.message : "Transaksi gagal disimpan."); }
    finally { finish(); }
  }

  const isPair = kind === "transfer" || kind === "borrow" || kind === "repay";
  const isCategorized = kind === "expense" || kind === "income";
  const canSplit = kind === "expense" && !initial;
  const routineSwitch = <SwitchRow label={NON_ROUTINE_LABEL} hint={NON_ROUTINE_HINT} checked={nonRoutine} onChange={(checked) => { touch(); setNonRoutine(checked); }} />;
  const balanceAfter = initial || unmarked ? null : computeBalanceAfter({
    kind, account, destination, adjustmentReason, adjustmentDirection, amount,
    extras: kind === "expense" && chargesEnabled ? charges.map((charge) => charge.amount)
      : kind === "transfer" && feeEnabled && feeMode !== "deducted" ? [fee]
        : kind === "repay" ? [repayInterest] : [],
  });
  const accountLabel = kind === "transfer" ? "Dari" : kind === "repay" ? "Bayar dari" : kind === "refund" ? "Masuk ke" : requiresLiabilityPrimary ? "Akun utang" : "Akun";

  const isBlank = (text: string) => !text.trim();
  const incompleteCharges = kind === "expense" && chargesEnabled && charges.some((charge) => !charge.typeId || isBlank(charge.amount));
  const incompleteSplit = canSplit && splitEnabled && splitFriends.some((friend) => isBlank(friend.amount));
  /** Bagian yang harus diisi, hanya ditampilkan di ponsel setelah Simpan ditekan. Aturannya sama dengan `required` di laptop. */
  const lacking: Partial<Record<"amount" | "category" | "account" | "destination" | "refund" | "date" | "charges" | "split", string>> = {
    ...(isBlank(amount) && { amount: "Isi nominal dulu." }),
    ...(isCategorized && !categoryId && !withoutCategory && { category: "Pilih kategori dulu." }),
    ...(!account && { account: "Pilih akun dulu." }),
    ...(isPair && !destination && { destination: "Pilih akun dulu." }),
    ...(kind === "refund" && !refundOfActivityId && { refund: "Pilih pengeluaran asal dulu." }),
    ...(refundProblem && { refund: refundProblem }),
    ...(!safeOccurredAtIso(occurredAt) && { date: "Pilih tanggal dulu." }),
    ...(incompleteCharges && { charges: "Lengkapi jenis dan nominal biayanya." }),
    ...(incompleteSplit && { split: "Isi nominal setiap teman." }),
  };
  const missing: typeof lacking = phone && checked ? lacking : {};
  function readyOnPhone(): boolean {
    if (!Object.keys(lacking).length) return true;
    repeat.current = false;
    setChecked(true);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[data-needed="true"]:is(button), [data-needed="true"] :is(input, select)')?.focus());
    return false;
  }
  const noAccountReason = accountEmptyReason ?? (requiresLiabilityPrimary && primaryPool.length === 0 ? "Belum ada akun utang. Tambahkan dulu di halaman Aset." : null);
  const category = isCategorized && <CategoryCombobox key={`${kind}:${round}`} kind={kind} items={categories} history={lastUsed.categoryUses}
    layout={mode === "wide" ? "pane" : phone ? "below" : "over"} message={missing.category} onPickedByKeyboard={() => submitRef.current?.focus()}
    value={categoryId || (withoutCategory ? NO_CATEGORY : "")} savedName={initial?.categoryId === categoryId ? initial?.categoryName : null}
    needed={(Boolean(draftId) || Boolean(missing.category)) && !categoryId && !withoutCategory} onCreated={() => void reload()}
    onChange={(value) => { touch(); setWithoutCategory(value === NO_CATEGORY); setCategoryId(value === NO_CATEGORY ? "" : value); }} />;
  const refundRow = kind === "refund" && <RefundOriginPicker key={round} layout={mode === "wide" ? "pane" : phone ? "page" : "over"} value={refundOfActivityId} origin={refundOrigin} own={ownRefund}
    currency={currency} exponent={exponent} accountId={account?.id} needMinor={amount === filledAmount || !amountMinor ? null : amountMinor}
    needed={(Boolean(draftId) || Boolean(missing.refund)) && !refundOfActivityId} message={missing.refund} onPick={pickRefundOrigin} onPickedByKeyboard={() => submitRef.current?.focus()}
    onRecordAsIncome={allowedKindsOf(preset?.allowedKinds).includes("income") ? recordRefundAsIncome : undefined} />;
  const reasonRows = <>
    {kind === "adjustment" && <SelectRow label="Alasan" value={adjustmentReason} placeholder="Pilih alasan" onChange={(value) => setAdjustmentReason(value as AdjustmentReason)}
      shown={<strong>{ADJUSTMENT_REASONS[adjustmentReason] ?? adjustmentReason}</strong>}>
      <option value="reconciliation">{ADJUSTMENT_REASONS.reconciliation}</option>
      <option value="opening_debt">{ADJUSTMENT_REASONS.opening_debt}</option>
    </SelectRow>}
    {kind === "adjustment" && adjustmentReason === "reconciliation" && <SelectRow label="Arah" value={adjustmentDirection} placeholder="Pilih arah"
      onChange={(value) => setAdjustmentDirection(value as "increase" | "decrease")} shown={<strong>{adjustmentDirection === "increase" ? "Tambah saldo" : "Kurangi saldo"}</strong>}>
      <option value="increase">Tambah saldo</option>
      <option value="decrease">Kurangi saldo</option>
    </SelectRow>}
  </>;
  const accountRow = <AccountRow label={accountLabel} account={account} options={effectivePrimaryPool} needed={(Boolean(draftId) && !account) || Boolean(missing.account)} message={missing.account} onChange={setAccountId}
    emptyReason={noAccountReason} />;
  const otherSideRows = <>
    {isPair && <AccountRow label={kind === "repay" ? "Utang" : kind === "borrow" ? "Masuk ke" : "Ke"} account={destination} options={effectiveDestinationOptions} needed={(Boolean(draftId) && !destination) || Boolean(missing.destination)} message={missing.destination}
      onChange={setDestinationId} emptyReason={destinationEmptyReason} />}
    {mode !== "wide" && refundRow}
  </>;
  const extras: Record<PhoneExtra, React.ReactNode> = {
    credit: (isCreditPurchase || isDebtScheduleApplicable) && (
      <CreditInstallmentFields
        tenorMonths={tenorMonths}
        cycleOverride={cycleOverride}
        cutoffDay={cutoffDay}
        autoAfterCutoff={autoAfterCutoff}
        currentDueShort={currentDueShort}
        nextDueShort={nextDueShort}
        targetCycle={targetCycle}
        isDebtScheduleApplicable={isDebtScheduleApplicable}
        interestValue={interestValue}
        interestMode={interestMode}
        currency={currency}
        exponent={exponent}
        creditPlan={creditPlan}
        onTenorChange={setTenorMonths}
        onCycleOverrideChange={setCycleOverride}
        onInterestValueChange={setInterestValue}
        onInterestModeChange={setInterestMode}
      />
    ),
    fee: kind === "transfer" && feeEnabled && (
      <TransferFeeFields
        currency={currency}
        feeEnabled={feeEnabled}
        feeMode={feeMode}
        fee={fee}
        deductedFee={deductedFee}
        transferFeeSummaryHint={transferFeeSummaryHint}
        onFeeEnabledChange={setFeeEnabled}
        onFeeModeChange={setFeeMode}
        onFeeChange={setFee}
        onDeductedFeeChange={setDeductedFee}
      />
    ),
    charges: kind === "expense" && chargesEnabled && <OptionalChargesEditor enabled={chargesEnabled} onEnabledChange={(enabled) => { if (!enabled) setSheet(null); setChargesEnabled(enabled); }}
      rows={charges} onChange={setCharges} chargeTypes={chargeTypes} maxRows={20} onChargeTypeCreated={() => void reload()} />,
    interest: kind === "repay" && interestShown && (
      <label className="field">
        <span>Bunga pinjaman ({currency}, opsional)</span>
        <input inputMode="decimal" value={repayInterest} onChange={(event) => setRepayInterest(event.target.value)} placeholder="0" />
        <small className="finance-hint">Pokok mengurangi saldo utang; bunga pinjaman tercatat sebagai beban biaya.</small>
      </label>
    ),
    split: canSplit && splitEnabled && (
      <SplitBillFields
        amount={amount}
        currency={currency}
        exponent={exponent}
        splitMode={splitMode}
        splitFriends={splitFriends}
        splitBreakdown={splitBreakdown}
        onSplitModeChange={setSplitMode}
        onSplitFriendsChange={setSplitFriends}
        onCancelSplit={() => { setSheet(null); setSplitEnabled(false); setSplitFriends(EMPTY_SPLIT); }}
      />
    ),
  };
  const money = (minor: string) => formatMinor(minor, currency, exponent);
  const moneyOf = (sum: () => bigint) => { try { return money(sum().toString()); } catch { return "Periksa nominal"; } };
  const total = (texts: readonly string[]) => moneyOf(() => texts.filter((text) => !isBlank(text)).reduce((sum, text) => sum + BigInt(inputToMinor(text, exponent)), 0n));
  /** Ringkasan isian tambahan di layar utama ponsel; mengetuknya membuka halamannya. */
  const extraSummary: Record<PhoneExtra, { label: string; value: string }> = {
    credit: { label: isDebtScheduleApplicable ? "Jadwal bayar" : "Pembayaran", value: `${tenorMonths === 1 ? "Bayar penuh" : `Cicilan ${tenorMonths}x`} · tagihan ${targetCycle === "next" ? nextDueShort : currentDueShort}` },
    fee: { label: "Biaya transfer", value: moneyOf(() => computeTransferFeeAmounts({ feeEnabled, feeMode, fee, deductedFee, exponent }).totalFeeBig) },
    charges: { label: "Biaya tambahan", value: total(charges.map((charge) => charge.amount)) },
    interest: { label: "Bunga pinjaman", value: total([repayInterest]) },
    split: { label: "Split bill", value: `${splitFriends.length} teman · ${total(splitFriends.map((friend) => friend.amount))}` },
  };
  const openExtra = sheet !== null && sheet in extras ? sheet as PhoneExtra : null;
  /** Halaman yang ditinggalkan kosong tidak meninggalkan baris kosong di layar utama. */
  function closeExtra() {
    setSheet(null);
    if (openExtra === "fee" && isBlank(fee) && (feeMode !== "both" || isBlank(deductedFee))) setFeeEnabled(false);
    if (openExtra === "interest" && isBlank(repayInterest)) setInterestShown(false);
    if (openExtra === "charges") {
      const filled = charges.filter((charge) => charge.typeId || !isBlank(charge.amount));
      setCharges(filled);
      if (!filled.length) setChargesEnabled(false);
    }
    if (openExtra === "split") {
      const filled = splitFriends.filter((friend) => !isBlank(friend.name) || !isBlank(friend.amount));
      setSplitFriends(filled.length ? filled : EMPTY_SPLIT);
      if (!filled.length) setSplitEnabled(false);
    }
  }
  // Isian tambahan yang belum dibuka: tombol di bawah form, atau di balik "Opsi lain" di ponsel.
  const extraActions = [
    kind === "transfer" && !feeEnabled && { key: "fee" as const, label: "Biaya transfer", open: () => setFeeEnabled(true) },
    kind === "expense" && !chargesEnabled && { key: "charges" as const, label: "Biaya tambahan", open: () => {
      if (!charges.length) setCharges([{ id: crypto.randomUUID(), typeId: "", amount: "" }]);
      setChargesEnabled(true);
    } },
    kind === "repay" && !interestShown && { key: "interest" as const, label: "Bunga pinjaman", open: () => setInterestShown(true) },
    canSplit && !splitEnabled && { key: "split" as const, label: "Split bill", open: () => setSplitEnabled(true) },
  ].filter((item) => item !== false);
  const canChangeKind = allowedKindsOf(preset?.allowedKinds).some((item) => item !== kind);
  const savedLine = balanceAfter
    ? <p className="entry-after"><span>Saldo {balanceAfter.name} sesudahnya</span><strong>{balanceAfter.amount}</strong></p>
    : null;

  const dateText = describeEntryDate(occurredAt, localDate());

  return <dialog ref={dialog} className="finance-dialog transaction-dialog" aria-labelledby="transaction-editor-title"
    onCancel={(event) => { if (event.target === event.currentTarget && (pending || asksBeforeClosing)) { event.preventDefault(); requestClose(); } }}
    onKeyDown={(event) => {
      // Chrome menutup dialog pada Esc kedua walau `cancel` dicegah; mencegah tombolnya berlaku selalu.
      if (event.key !== "Escape" || !(pending || asksBeforeClosing)) return;
      event.preventDefault();
      if (leaving) stay(); else requestClose();
    }}>
    {hasBackLayer && <BackLayer key={backs} onBack={() => { if (pending || asksBeforeClosing) setBacks(backs + 1); requestClose(); }} />}
    <div className="dialog-heading">
      {phone && !initial && <button type="button" className="entry-kind-button" aria-haspopup="dialog" aria-label={`Jenis transaksi: ${KIND_LABELS[kind]}${canChangeKind ? ", ganti" : ""}`}
        disabled={!options || !canChangeKind || pending || unmarked} onClick={() => setSheet("kind")}><strong>{KIND_LABELS[kind]}</strong>{canChangeKind && <CaretDown size={ICON_SM} aria-hidden="true" />}</button>}
      <h2 id="transaction-editor-title" className={phone && !initial ? "sr-only" : undefined}>{initial ? "Ubah transaksi" : preset?.sourceLabel ? "Konfirmasi transaksi" : "Catat transaksi"}</h2>
      {initial && <button className="icon-button entry-about" type="button" aria-label="Apa yang terjadi saat transaksi diubah" aria-expanded={explained} aria-controls="transaction-editor-about"
        onClick={() => setExplained(!explained)}><Info size={ICON_SM} /></button>}
      <button className="icon-button" type="button" onClick={requestClose} aria-label="Tutup" disabled={pending}><X size={ICON_SM} /></button></div>
    {!options ? <FinanceOptionsStatus error={optionsError} retry={retry} /> : <form ref={formRef} noValidate={phone} onSubmit={save} onChange={touch} aria-busy={pending}><fieldset className="finance-fieldset" disabled={pending}>
      <div className="entry-panels" data-two={(mode === "wide" && (isCategorized || kind === "refund")) || undefined} inert={unmarked}>
        <div className="entry-body">
          {initial && <p id="transaction-editor-about" className="finance-hint" hidden={!explained}>Catatan lama dibalik, lalu penggantinya disimpan. Riwayat lama tetap tersedia.</p>}
          {!initial && preset?.sourceLabel && <p className="finance-hint">{preset.sourceLabel}</p>}
          {!effectivePrimaryPool.length && !accountChoiceRequired && <p className="finance-hint">Buat akun di halaman Aset sebelum mencatat transaksi.</p>}
          {!phone && <KindPicker kind={kind} allowedKinds={preset?.allowedKinds} onSelectKind={selectKind} />}
          <AmountField label="Nominal" currency={currency} exponent={exponent} value={amount} message={missing.amount} inputRef={amountRef} onChange={(value) => { touch(); setAmount(value); }} />

          {phone ? <>
            <div className="entry-rows entry-list">
              {initial && <SheetRow label="Jenis" value={KIND_LABELS[kind]} onClick={() => setSheet("kind")} />}
              {category}{reasonRows}{accountRow}{otherSideRows}
              <SheetRow label="Tanggal" value={dateText && `${dateText.title}, ${dateText.time}`} message={missing.date} onClick={() => setSheet("date")} />
              <label className="entry-row">
                <span className="entry-label">Catatan</span>
                <input className="entry-text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Boleh kosong" maxLength={1000} autoComplete="off" enterKeyHint="done" />
              </label>
              {(Object.keys(extras) as PhoneExtra[]).filter((key) => extras[key]).map((key) => (
                <SheetRow key={key} label={extraSummary[key].label} value={extraSummary[key].value} message={key === "charges" || key === "split" ? missing[key] : undefined} onClick={() => setSheet(key)} />
              ))}
              {isCategorized && nonRoutine && <SheetRow label={NON_ROUTINE_LABEL} value="Ya" onClick={() => setSheet("more")} />}
              {(extraActions.length > 0 || canRepeat || isCategorized) && <SheetRow label="Opsi lain" onClick={() => setSheet("more")} />}
              {onSkip && !unmarked && <button type="button" className="entry-row" onClick={() => { onClose(); onSkip(); }}><span className="entry-label">Lewati draft ini</span></button>}
            </div>
            {savedLine}
          </> : <div className="entry-rows">
            {reasonRows}{accountRow}{otherSideRows}
            {mode === "middle" && category}
            <DateRow value={occurredAt} dayShortcut={!draftId} onChange={(value) => { touch(); setOccurredAt(value); }} />
            <label className="entry-row">
              <span className="entry-label">Catatan</span>
              <input className="entry-text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Boleh kosong" maxLength={1000} autoComplete="off" />
            </label>
          </div>}

          {!phone && Object.entries(extras).map(([key, fields]) => <Fragment key={key}>{fields}</Fragment>)}
          {!phone && isCategorized && nonRoutine && <div className="entry-rows">{routineSwitch}</div>}
          {!phone && <div className="entry-more">
            {extraActions.map((item) => <button type="button" key={item.label} className="entry-chip" onClick={item.open}>+ {item.label}</button>)}
            {isCategorized && !nonRoutine && <button type="button" className="entry-chip" title={NON_ROUTINE_HINT} onClick={() => { touch(); setNonRoutine(true); }}>+ {NON_ROUTINE_LABEL}</button>}
          </div>}
        </div>
        {mode === "wide" && (category || refundRow)}
      </div>
      {phone && sheet === "kind" && <KindSheet kind={kind} allowedKinds={preset?.allowedKinds} onClose={() => setSheet(null)} onPick={(next) => { setSheet(null); selectKind(next); }} />}
      {phone && sheet === "more" && <MoreSheet onClose={() => setSheet(null)}>
        {extraActions.map((item) => <button type="button" key={item.key} className="category-page-row" data-more="true" onClick={() => { item.open(); setSheet(item.key); }}>{item.label}</button>)}
        {isCategorized && routineSwitch}
        {canRepeat && <button type="button" className="category-page-row" disabled={pending || !active.length} onClick={() => { setSheet(null); afterBackLayer(saveAndRepeat); }}>Simpan &amp; catat lagi</button>}
      </MoreSheet>}
      {phone && sheet === "date" && <DateSheet value={occurredAt} onClose={() => setSheet(null)} onChange={(value) => { touch(); setOccurredAt(value); }} />}
      {phone && openExtra && extras[openExtra] && <ExtraSheet key={openExtra} title={extraSummary[openExtra].label} onClose={closeExtra}>{extras[openExtra]}</ExtraSheet>}

      <div className="entry-foot">
        {error && <p className="finance-error" role="alert">{error}</p>}
        {leaving ? <div className="entry-leave" role="alertdialog" aria-labelledby="transaction-leave-title">
          <p id="transaction-leave-title"><strong>Buang isian ini?</strong> Yang sudah diisi belum disimpan.</p>
          <div className="entry-actions">
            <button type="button" className="finance-danger" onClick={onClose}>Buang</button>
            <button type="button" className="button-primary" autoFocus onClick={stay}>Lanjut mengisi</button>
          </div>
        </div> : <>
          {!phone && savedLine}
          <div className="entry-actions">
            {canRepeat && !phone && <button type="button" className="finance-secondary" disabled={pending || !active.length} onClick={saveAndRepeat}>Simpan &amp; catat lagi</button>}
            <button ref={submitRef} type="submit" className="button-primary" disabled={pending || !active.length} aria-busy={pending}>
              <BusyLabel busy={pending} busyText={initial ? "Memperbarui..." : "Menyimpan..."}>{unmarked ? "Tandai selesai" : "Simpan"}</BusyLabel>
            </button>
          </div>
        </>}
      </div>
    </fieldset></form>}
  </dialog>;
}
