"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { isDedicatedCategory } from "@/lib/domain/catalog";
import {
  CREDIT_REMINDER_NOTE_PREFIX,
  calculateCreditInstallmentPlan,
  formatShortDueIso,
  isAfterCutoffDay,
  isCreditAsset,
  isReceivableAsset,
  nextMonthlyDueDayIso,
  parseCreditMeta,
} from "@/lib/domain/credit";
import {
  editableInstallmentCharges,
  installmentEditDefaults,
  installmentPurchaseRequest,
  installmentTopUpRequest,
} from "@/lib/domain/credit-purchase";
import { buildEditorDraft, pickTransferSource, type TransactionPreset } from "@/lib/domain/transaction-preset";
import { financeRequest, requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { ActivityDraft, AdjustmentReason, AnyActivityKind, FinanceActivity } from "@/lib/finance/types";
import { useFinanceFeedback, useMutationPending } from "../../shared/ui/finance-feedback";
import { FinanceOptionsStatus, invalidateFinanceOptions, useFinanceDialog, useFinanceOptions } from "../../shared/ui/finance-form-hooks";
import { ICON_SM } from "../../shared/ui/icon-size";
import { LoadingIndicator } from "../../shared/ui/loading-indicator";
import { OptionalChargesEditor, type ChargeEditorRow } from "../../shared/ui/optional-charges-editor";
import {
  computeSplitBreakdown,
  computeTransferFeeAmounts,
  computeTransferFeeSummaryHint,
  localDate,
  safeOccurredAtIso,
  type SplitFriendRow,
  type TransferFeeMode,
} from "./payload-builders";
import { StepAmountAccounts } from "./step-amount-accounts";
import { KIND_LABELS, StepKind } from "./step-kind";
import { TransferFeeFields } from "./transfer-fee-fields";

export type SavedEditorActivity = {
  activityId: string;
  kind: AnyActivityKind;
  categoryId?: string;
};

export function TransactionEditor({
  onClose,
  initial,
  preset,
  onSaved,
}: {
  onClose: () => void;
  initial?: FinanceActivity;
  preset?: TransactionPreset;
  onSaved?: (saved: SavedEditorActivity) => Promise<void> | void;
}) {
  const { refresh, notify } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const replay = useRef<{ payload: string; key: string; reminderKey: string } | null>(null);
  // Kunci idempotensi tetap per payload untuk split bill (1 atau banyak teman) dalam satu transaksi atomik.
  const splitReplay = useRef<{ payload: string; key: string } | null>(null);
  const { options, optionsError, retry, reload } = useFinanceOptions();
  const [error, setError] = useState("");
  // Steps: 1 jenis, 2 akun & nominal, 3 opsi lanjutan. All field state lives here, so switching steps loses nothing.
  // A correction or a preset kind (Catat per jenis, Bayar tagihan) starts at step 2.
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(initial || preset?.kind ? 2 : 1);
  function goTo(next: 1 | 2 | 3) {
    const target = step === 1 && next === 3 ? 2 : next;
    // Moving on from step 2 needs its required fields (amount, accounts); moving back never does.
    if (step === 2 && target === 3 && formRef.current && !formRef.current.reportValidity()) return;
    setStep(target);
  }
  const { pending, begin, finish } = useMutationPending();
  const [kind, setKind] = useState<AnyActivityKind>(initial?.kind ?? preset?.kind ?? "expense");
  const [amount, setAmount] = useState(initial ? minorToInput(initial.baseAmountMinor, initial.exponent) : preset?.amount ?? "");
  const [accountId, setAccountId] = useState(initial?.sourceAssetId ?? initial?.destinationAssetId ?? preset?.accountId ?? "");
  const [destinationId, setDestinationId] = useState(initial?.destinationAssetId ?? preset?.destinationId ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? preset?.categoryId ?? "");
  const [occurredAt, setOccurredAt] = useState(localDate(initial?.occurredAt ?? preset?.occurredAt));
  const [note, setNote] = useState(initial?.note ?? preset?.note ?? "");
  const [refundOfActivityId, setRefundOfActivityId] = useState(initial?.refundOfActivityId ?? preset?.refundOfActivityId ?? "");
  const [adjustmentReason, setAdjustmentReason] = useState<AdjustmentReason>(initial?.adjustmentReason ?? "reconciliation");
  const [adjustmentDirection, setAdjustmentDirection] = useState<"increase" | "decrease">(
    initial?.kind === "adjustment" && initial.sourceAssetId ? "decrease" : "increase",
  );
  const [repayInterest, setRepayInterest] = useState(
    initial?.kind === "repay" && initial.charges[0] ? minorToInput(initial.charges[0].amountMinor, initial.exponent) : "",
  );
  const [refundExpenses, setRefundExpenses] = useState<FinanceActivity[]>([]);
  const [refundExpensesLoading, setRefundExpensesLoading] = useState(false);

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

  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitFriends, setSplitFriends] = useState<SplitFriendRow[]>([
    { id: "f-1", name: "", amount: "" },
  ]);
  const [splitMode, setSplitMode] = useState<"custom" | "equal">("custom");

  const active = options?.assets ?? [];
  const requiresLiabilityPrimary = kind === "borrow" || (kind === "adjustment" && adjustmentReason === "opening_debt");
  const primaryPool = requiresLiabilityPrimary
    ? active.filter((item) => item.assetClass === "liability")
    : kind === "repay"
      ? active.filter((item) => item.assetClass !== "liability")
      : active;
  const effectivePrimaryPool = primaryPool.length ? primaryPool : active;
  // A transfer preset names only the destination (a credit account to pay): the source defaults to a spendable account, not to that credit account.
  const account = (accountId ? effectivePrimaryPool.find((item) => item.id === accountId) : undefined)
    ?? ((kind === "transfer" || kind === "repay") && destinationId ? pickTransferSource(active, destinationId) : undefined)
    ?? effectivePrimaryPool[0];
  const currency = account?.currency ?? "IDR";
  const exponent = account?.exponent ?? 0;
  const rawDestinationOptions = active.filter((item) => item.id !== account?.id && item.currency === currency);
  const destinationOptions = kind === "repay"
    ? rawDestinationOptions.filter((item) => item.assetClass === "liability")
    : kind === "borrow"
      ? rawDestinationOptions.filter((item) => item.assetClass !== "liability")
      : rawDestinationOptions;
  const effectiveDestinationOptions = destinationOptions.length ? destinationOptions : rawDestinationOptions;
  const destination = (destinationId ? effectiveDestinationOptions.find((item) => item.id === destinationId) : undefined)
    ?? (kind === "transfer" && account && isReceivableAsset(account) ? pickTransferSource(active, account.id) : undefined)
    ?? effectiveDestinationOptions[0];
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

  useEffect(() => {
    if (kind !== "refund") return;
    let activeRequest = true;
    setRefundExpensesLoading(true);
    requestJson<{ items: FinanceActivity[] }>("/api/finance/activities?kind=expense", { cache: "no-store" })
      .catch(() => null)
      .then((activitiesPage) => {
        if (!activeRequest) return;
        const list = (activitiesPage?.items ?? []).filter(
          (item) =>
            item.currency === currency &&
            (item.id === initial?.refundOfActivityId ||
              item.id === preset?.refundOfActivityId ||
              BigInt(item.netMinor ?? item.baseAmountMinor) > 0n),
        );
        setRefundExpenses(list);
        setRefundOfActivityId((prev) => (prev && list.some((item) => item.id === prev) ? prev : list[0]?.id ?? ""));
        setRefundExpensesLoading(false);
      });
    return () => { activeRequest = false; };
  }, [kind, currency, initial?.refundOfActivityId, preset?.refundOfActivityId]);

  const selectedRefundOrigin = refundExpenses.find((item) => item.id === refundOfActivityId);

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

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!begin()) return; setError("");
    try {
      const occurredAtIso = safeOccurredAtIso(occurredAt);
      if (!occurredAtIso) throw new Error("Isi waktu transaksi yang valid.");
      if (!account) throw new Error("Buat aset terlebih dahulu.");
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
          });
          if (splitReplay.current?.payload !== splitPayload) {
            splitReplay.current = { payload: splitPayload, key: crypto.randomUUID() };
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
          });
          if (splitResult.receivableCreated) {
            invalidateFinanceOptions();
          }
          if (onSaved) {
            await onSaved({
              activityId: splitResult.personalActivityId ?? splitResult.transferActivityId,
              kind: "expense",
              categoryId: categoryId || undefined,
            });
          }

          refresh();
          notify(
            validFriends.length > 1
              ? `Transaksi split bill berhasil dicatat untuk ${validFriends.length} teman.`
              : splitResult.receivableCreated
                ? "Transaksi berhasil dicatat (Akun Piutang dibuat otomatis)."
                : "Transaksi berhasil dicatat (Porsi talangan dialihkan ke akun Piutang)."
          );
          onClose();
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
      });
      const payload = JSON.stringify({ id: initial?.id, draft, tenorMonths: isCreditPurchase || hasDebtSchedule ? tenorMonths : 1, targetCycle });
      if (replay.current?.payload !== payload) replay.current = { payload, key: crypto.randomUUID(), reminderKey: crypto.randomUUID() };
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

      if (!initial && onSaved && savedResult?.id) {
        await onSaved({
          activityId: savedResult.id,
          kind,
          categoryId: kind === "expense" || kind === "income" ? categoryId || undefined : undefined,
        });
      }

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
            idempotencyKey: replay.current.reminderKey,
          }),
          cache: "no-store",
        });
      }

      refresh();
      notify(
        initial
          ? "Transaksi berhasil dikoreksi."
          : isCreditPurchase
            ? tenorMonths > 1
              ? `Cicilan 1/${tenorMonths} masuk tagihan ${targetCycle === "next" ? nextDueShort : currentDueShort} & ${tenorMonths - 1} cicilan berikutnya dijadwalkan.`
              : `Transaksi masuk ke tagihan jatuh tempo ${targetCycle === "next" ? nextDueShort : currentDueShort}.`
            : "Transaksi berhasil dicatat.",
      );
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Transaksi gagal disimpan."); }
    finally { finish(); }
  }

  const stepTitles = ["Jenis", "Akun & nominal", "Opsi lanjutan"] as const;
  const kindLabel = kind === "expense" && splitEnabled ? "Pengeluaran (Split Bill / Talangan)" : KIND_LABELS[kind];
  return <dialog ref={dialog} className="finance-dialog transaction-dialog" aria-labelledby="transaction-editor-title"
    onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <div className="dialog-heading"><div><span className="eyebrow">{preset?.sourceLabel ? "KONFIRMASI DRAFT EMAIL" : "CATAT PERGERAKAN"}</span><h2 id="transaction-editor-title">{initial ? "Koreksi transaksi" : preset?.sourceLabel ? "Konfirmasi transaksi" : "Transaksi baru"}</h2></div>
      <button className="icon-button" type="button" onClick={() => dialog.current?.close()} aria-label="Tutup" disabled={pending}><X size={ICON_SM} /></button></div>
    {initial && <p className="finance-hint">Koreksi membalik catatan lama dan menyimpan penggantinya. Riwayat lama tetap tersedia.</p>}
    {!initial && preset?.sourceLabel && <p className="finance-hint">{preset.sourceLabel}</p>}
    {!options ? <FinanceOptionsStatus error={optionsError} retry={retry} /> : <form ref={formRef} onSubmit={save} aria-busy={pending}><fieldset className="finance-fieldset" disabled={pending}>
      <ol className="transaction-steps" aria-label="Langkah pencatatan">
        {stepTitles.map((title, index) => <li key={title}><button type="button" className="transaction-step" data-state={step === index + 1 ? "current" : step > index + 1 ? "done" : "todo"}
          aria-current={step === index + 1 ? "step" : undefined} onClick={() => goTo((index + 1) as 1 | 2 | 3)}><span aria-hidden="true">{index + 1}</span>{title}</button></li>)}
      </ol>
      {!active.length && <p className="finance-hint">Buat aset di halaman Assets sebelum mencatat transaksi.</p>}

      {step === 1 && <>
        <StepKind
          kind={kind}
          splitEnabled={splitEnabled}
          allowedKinds={preset?.allowedKinds}
          onSelectKind={(item) => {
            setKind(item);
            setSplitEnabled(false);
            setCategoryId("");
            goTo(2);
          }}
          onSelectSplitBill={() => {
            setKind("expense");
            setSplitEnabled(true);
            setCategoryId("");
            goTo(2);
          }}
        />
      </>}
      {step === 2 && <>
        <StepAmountAccounts
          kind={kind}
          kindLabel={kindLabel}
          currency={currency}
          exponent={exponent}
          amount={amount}
          account={account}
          destination={destination}
          effectivePrimaryPool={effectivePrimaryPool}
          primaryPoolLength={primaryPool.length}
          requiresLiabilityPrimary={requiresLiabilityPrimary}
          effectiveDestinationOptions={effectiveDestinationOptions}
          categories={categories}
          categoryId={categoryId}
          note={note}
          adjustmentReason={adjustmentReason}
          adjustmentDirection={adjustmentDirection}
          refundOfActivityId={refundOfActivityId}
          refundExpenses={refundExpenses}
          refundExpensesLoading={refundExpensesLoading}
          selectedRefundOrigin={selectedRefundOrigin}
          isCreditPurchase={isCreditPurchase}
          isDebtScheduleApplicable={isDebtScheduleApplicable}
          tenorMonths={tenorMonths}
          cycleOverride={cycleOverride}
          cutoffDay={cutoffDay}
          autoAfterCutoff={autoAfterCutoff}
          currentDueShort={currentDueShort}
          nextDueShort={nextDueShort}
          targetCycle={targetCycle}
          interestValue={interestValue}
          interestMode={interestMode}
          creditPlan={creditPlan}
          splitEnabled={splitEnabled}
          splitMode={splitMode}
          splitFriends={splitFriends}
          splitBreakdown={splitBreakdown}
          onChangeKindStep={() => goTo(1)}
          onQuickSplitBill={
            !initial && preset?.sourceLabel
              ? () => {
                  setKind("expense");
                  setSplitEnabled(true);
                }
              : undefined
          }
          onAmountChange={setAmount}
          onAccountIdChange={setAccountId}
          onDestinationIdChange={setDestinationId}
          onCategoryIdChange={setCategoryId}
          onCategoryCreated={() => void reload()}
          onNoteChange={setNote}
          onAdjustmentReasonChange={setAdjustmentReason}
          onAdjustmentDirectionChange={setAdjustmentDirection}
          onRefundOfActivityIdChange={setRefundOfActivityId}
          onTenorChange={setTenorMonths}
          onCycleOverrideChange={setCycleOverride}
          onInterestValueChange={setInterestValue}
          onInterestModeChange={setInterestMode}
          onSplitModeChange={setSplitMode}
          onSplitFriendsChange={setSplitFriends}
          onCancelSplit={() => {
            setSplitEnabled(false);
            setSplitFriends([{ id: "f-1", name: "", amount: "" }]);
          }}
        />
      </>}
      {step === 3 && <>
        {kind === "transfer" && (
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
        )}
      {kind === "expense" && <OptionalChargesEditor enabled={chargesEnabled} onEnabledChange={setChargesEnabled}
        rows={charges} onChange={setCharges} chargeTypes={chargeTypes} maxRows={20} onChargeTypeCreated={() => void reload()} />}
      {kind === "repay" && (
        <label className="field">
          <span>Bunga pinjaman ({currency}, opsional)</span>
          <input
            inputMode="decimal"
            value={repayInterest}
            onChange={(event) => setRepayInterest(event.target.value)}
            placeholder="0"
          />
          <small className="finance-hint">Pokok mengurangi saldo utang; bunga pinjaman tercatat sebagai beban biaya.</small>
        </label>
      )}
      {!initial && kind === "expense" && !isCreditPurchase && (
        <small className="finance-hint">
          Catatan &amp; Split Bill dapat diatur langsung di langkah 2.
        </small>
      )}
      <section className="transaction-step-group" aria-label="Waktu transaksi">
        <label className="field">
          <span>Waktu transaksi</span>
          <input required type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} />
        </label>
      </section>
      </>}
      {error && <p className="finance-error" role="alert">{error}</p>}
      <div className="finance-actions">
        {step === 1 ? (
          <button
            className="finance-secondary"
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={pending}
          >
            Batal
          </button>
        ) : (
          <button
            className="finance-secondary"
            type="button"
            onClick={() => goTo((step - 1) as 1 | 2)}
            disabled={pending}
          >
            Kembali
          </button>
        )}
        {step === 2 && (
          <button
            className="finance-secondary"
            type="button"
            onClick={() => goTo(3)}
            disabled={pending}
          >
            Opsi lanjutan
          </button>
        )}
        {step > 1 && <button type="submit" className="button-primary" disabled={pending || !active.length} aria-busy={pending}>
          {pending ? <LoadingIndicator>{initial ? "Memperbarui..." : "Menyimpan..."}</LoadingIndicator> : "Simpan transaksi"}
        </button>}
      </div>
    </fieldset></form>}
  </dialog>;
}
