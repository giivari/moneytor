"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import {
  bpsToInput,
  encodeAssetTermsNote,
  estimateAssetMonthlyYield,
  parseAssetTerms,
  parseBpsInput,
  stripAssetMetaTags,
  type InterestCycle,
} from "@/lib/domain/asset-terms";
import { financeRequest, requestJson } from "@/lib/finance/client";
import { formatMinor, formatSignedMinor, inputToMinor, minorToInput } from "@/lib/finance/format";
import type { AssetClass, FinanceAsset } from "@/lib/finance/types";
import { SYNC_PROVIDERS, SYNC_PROVIDER_LABELS, type SyncProvider, type SyncWorkspaceData } from "@/lib/sync/types";
import { InlineCatalogSelect } from "../shared/ui/inline-catalog-select";
import { FinanceOptionsStatus, useFinanceDialog, useFinanceOptions } from "../shared/ui/finance-form-hooks";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { BusyLabel } from "../shared/ui/busy-label";

const ADMIN_DAY_CHOICES = [
  { value: "0", label: "Akhir bulan" },
  ...Array.from({ length: 28 }, (_, idx) => ({
    value: String(idx + 1),
    label: `Tanggal ${idx + 1}`,
  })),
];

export function AssetForm({
  initial,
  onClose,
  defaultAssetClass,
  atTerms = false,
}: {
  initial?: FinanceAsset;
  onClose: () => void;
  defaultAssetClass?: AssetClass;
  /** Langsung ke isian biaya admin dan bunga. */ atTerms?: boolean;
}) {
  const { refresh, notify } = useFinanceFeedback();
  const dialog = useFinanceDialog(onClose);
  const { options, optionsError, retry, reload } = useFinanceOptions();
  const [error, setError] = useState("");
  const { pending, begin, finish } = useMutationPending();
  const [operation, setOperation] = useState<"save" | "archive">("save");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const classReplay = useRef<{ payload: string; key: string } | null>(null);
  // One key and one opening time per payload: a resend after a lost response returns the same asset instead of a second opening balance.
  const createReplay = useRef<{ payload: string; key: string; at: string } | null>(null);

  const initialTerms = parseAssetTerms(initial?.note);
  const [rawAssetClass] = useState<AssetClass | "">(initial?.assetClass ?? "");
  const assetClass: AssetClass | "" = rawAssetClass || defaultAssetClass || "asset";

  // Regular account fee & deposit/savings interest terms
  const [adminFee, setAdminFee] = useState<string>(
    initial && initialTerms.adminFeeMinor > 0n
      ? minorToInput(initialTerms.adminFeeMinor.toString(), initial.exponent)
      : "",
  );
  const [adminDay, setAdminDay] = useState<string>(String(initialTerms.adminDay));
  const [interestDay, setInterestDay] = useState<string>(String(initialTerms.interestDay));
  const [autoPostAdmin, setAutoPostAdmin] = useState<boolean>(initialTerms.autoPostAdminFee);
  const [interestRate, setInterestRate] = useState<string>(bpsToInput(initialTerms.interestRateBps));
  const [interestTax, setInterestTax] = useState<string>(
    initialTerms.interestRateBps > 0 ? bpsToInput(initialTerms.interestTaxBps) || "0" : "20",
  );
  const [interestCycle, setInterestCycle] = useState<InterestCycle>(initialTerms.interestCycle);

  const [name, setName] = useState(initial?.displayName ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? "IDR");
  const [opening, setOpening] = useState("");
  const [typeId, setTypeId] = useState(initial?.assetTypeId ?? "");
  const [groupId, setGroupId] = useState(initial?.assetGroupId ?? "");
  const [providerId, setProviderId] = useState(initial?.providerId ?? "");
  const [networkId, setNetworkId] = useState(initial?.paymentNetworkId ?? "");
  const [liquid, setLiquid] = useState(initial?.normallyLiquid ?? true);
  const [spendable, setSpendable] = useState(initial?.normallySpendable ?? true);
  const [suffix, setSuffix] = useState(initial?.safeSuffix ?? "");
  const [note, setNote] = useState(stripAssetMetaTags(initial?.note));
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(initial));
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [syncTouched, setSyncTouched] = useState(false);
  const [syncProvider, setSyncProvider] = useState<SyncProvider>("mandiri_livin");
  const [syncSenderDomain, setSyncSenderDomain] = useState("");
  const exponent = options?.currencies.find((item) => item.code === currency)?.exponent ?? 0;

  useEffect(() => {
    if (!initial?.id) return;
    const controller = new AbortController();
    void requestJson<SyncWorkspaceData>("/api/sync", { cache: "no-store", signal: controller.signal })
      .then((ws) => {
        if (controller.signal.aborted || !ws.ready) return;
        const match = ws.mappings.find((m) => m.assetId === initial.id && m.isEnabled !== false);
        if (match) {
          setSyncEnabled(true);
          setSyncProvider(match.provider);
          setSyncSenderDomain(match.senderDomain ?? "");
        }
      })
      .catch(() => {
        // Optional preference prefill: ignore if sync schema is not yet installed
      });
    return () => controller.abort();
  }, [initial?.id]);
  const availableAssetTypes = options?.catalogs.assetTypes ?? [];

  let previewAdminMinor = 0n;
  try {
    if (adminFee.trim()) previewAdminMinor = BigInt(inputToMinor(adminFee.trim(), exponent));
    if (previewAdminMinor < 0n) previewAdminMinor = 0n;
  } catch {
    previewAdminMinor = 0n;
  }

  let previewRateBps = 0;
  try {
    if (interestRate.trim()) previewRateBps = parseBpsInput(interestRate, 100);
  } catch {
    previewRateBps = 0;
  }

  let previewTaxBps = 2000;
  try {
    if (interestTax.trim()) previewTaxBps = parseBpsInput(interestTax, 100);
  } catch {
    previewTaxBps = 2000;
  }

  let previewBaseBalance = initial ? BigInt(initial.balanceMinor) : 0n;
  if (!initial && opening.trim()) {
    try {
      previewBaseBalance = BigInt(inputToMinor(opening.trim(), exponent));
    } catch {
      previewBaseBalance = 0n;
    }
  }

  const yieldPreview = estimateAssetMonthlyYield(previewBaseBalance, {
    adminFeeMinor: previewAdminMinor,
    interestRateBps: previewRateBps,
    interestTaxBps: previewTaxBps,
  });

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assetClass) {
      setError("Kelas akun wajib dipilih (Aset, Kewajiban, atau Piutang).");
      return;
    }
    if (!begin()) return;
    setError("");
    setOperation("save");
    try {
      const parsedAdminMinor = adminFee.trim()
        ? BigInt(inputToMinor(adminFee.trim(), exponent))
        : 0n;
      if (parsedAdminMinor < 0n) {
        throw new Error("Biaya admin bulanan tidak boleh negatif.");
      }
      const parsedRate = interestRate.trim() ? parseBpsInput(interestRate, 100) : 0;
      const parsedTax =
        parsedRate > 0
          ? interestTax.trim()
            ? parseBpsInput(interestTax, 100)
            : 2000
          : 2000;
      const parsedAdminDay = Number(adminDay);
      const encodedNote = encodeAssetTermsNote(note, {
        adminFeeMinor: parsedAdminMinor,
        adminDay: parsedAdminDay,
        autoPostAdminFee: parsedAdminMinor > 0n && autoPostAdmin,
        interestRateBps: parsedRate,
        interestTaxBps: parsedTax,
        interestCycle,
        interestDay: Number(interestDay),
        adminRuleId: initialTerms.adminRuleId,
      });

      if (encodedNote && encodedNote.length > 1000) {
        throw new Error("Catatan terlalu panjang.");
      }

      const openingMinorStr = initial
        ? undefined
        : inputToMinor(opening.trim() || "0", exponent);

      if (syncEnabled && syncProvider === "custom" && !syncSenderDomain.trim()) {
        throw new Error("Isi domain pengirim email untuk pantauan Gmail (contoh: bca.co.id).");
      }

      const body = {
        id: initial?.id,
        displayName: name,
        currency,
        openingAmountMinor: openingMinorStr,
        openingEffectiveAt: new Date().toISOString(),
        assetTypeId: typeId || availableAssetTypes[0]?.id,
        assetGroupId: groupId || undefined,
        providerId: providerId || undefined,
        paymentNetworkId: networkId || undefined,
        normallyLiquid: assetClass === "receivable" ? false : liquid,
        normallySpendable: assetClass === "receivable" ? false : spendable,
        safeSuffix: suffix || undefined,
        note: encodedNote,
        assetClass,
      };
      if (initial && assetClass !== initial.assetClass) {
        const classPayload = JSON.stringify({ id: initial.id, assetClass });
        if (classReplay.current?.payload !== classPayload) {
          classReplay.current = { payload: classPayload, key: crypto.randomUUID() };
        }
        await financeRequest("asset-class-change", {
          id: initial.id,
          assetClass,
          idempotencyKey: classReplay.current.key,
        });
      }
      let savedAssetId = initial?.id;
      if (initial) {
        await financeRequest("asset-update", body);
      } else {
        const createPayload = JSON.stringify({ ...body, openingEffectiveAt: undefined });
        if (createReplay.current?.payload !== createPayload) {
          createReplay.current = { payload: createPayload, key: crypto.randomUUID(), at: new Date().toISOString() };
        }
        const created = await financeRequest<{ id: string }>("asset-create", {
          ...body,
          openingEffectiveAt: createReplay.current.at,
          idempotencyKey: createReplay.current.key,
        });
        savedAssetId = created.id;
      }

      let syncWarning = "";
      if (savedAssetId && (syncEnabled || syncTouched)) {
        try {
          await requestJson("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "asset-sync-save",
              assetId: savedAssetId,
              enabled: syncEnabled,
              provider: syncProvider,
              senderDomain: syncProvider === "custom" ? syncSenderDomain.trim() : "",
              accountHint: suffix.trim(),
            }),
            cache: "no-store",
          });
        } catch (syncCause) {
          syncWarning = syncCause instanceof Error ? syncCause.message : "Pengaturan pantauan Gmail gagal disimpan.";
        }
      }

      refresh();
      notify(
        syncWarning
          ? `Akun tersimpan, tetapi pantauan Gmail belum: ${syncWarning}`
          : initial
            ? "Perubahan akun tersimpan."
            : "Akun ditambahkan.",
        { warning: Boolean(syncWarning) },
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Data gagal disimpan.");
    } finally {
      finish();
    }
  }

  async function archive() {
    if (!initial || !begin()) return;
    setError("");
    setOperation("archive");
    try {
      await financeRequest("asset-archive", { id: initial.id });
      refresh();
      notify("Akun diarsipkan.");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Akun gagal diarsipkan.");
    } finally {
      finish();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="finance-dialog"
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      aria-labelledby="asset-form-title"
    >
      <div className="dialog-heading">
        <div>
          <h2 id="asset-form-title">{initial ? "Ubah aset" : "Aset baru"}</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => dialog.current?.close()}
          aria-label="Tutup"
          disabled={pending}
        >
          <X size={20} />
        </button>
      </div>
      {!options ? (
        <FinanceOptionsStatus error={optionsError} retry={retry} />
      ) : (
        <form onSubmit={save} aria-busy={pending}>
          <fieldset className="finance-fieldset" disabled={pending}>
            <label className="field">
              <span>Nama rekening / aset</span>
              <input
                required
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Mis. BNI Taplus Muda, BCA, GoPay, Kas Tunai"
              />
            </label>

            {!initial && (
              <div className="field-grid">
                <label className="field">
                  <span>Mata uang</span>
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                    {options.currencies.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Saldo awal (opsional)</span>
                  <input
                    inputMode="decimal"
                    value={opening}
                    onChange={(event) => setOpening(event.target.value)}
                    placeholder="0"
                  />
                </label>
              </div>
            )}

            <div className="field-grid">
              {initial?.assetClass === "receivable" ? <label className="field"><span>Jenis</span><input readOnly value="Piutang" /></label> : <InlineCatalogSelect
                label="Jenis aset"
                catalog="assetTypes"
                createLabel="jenis aset"
                required
                value={typeId || availableAssetTypes[0]?.id || ""}
                items={availableAssetTypes}
                extraOptions={
                  initial?.assetTypeId &&
                  !availableAssetTypes.some((item) => item.id === initial.assetTypeId) ? (
                    <option value={initial.assetTypeId}>{initial.assetTypeName}</option>
                  ) : undefined
                }
                onCreated={() => void reload()}
                onChange={setTypeId}
              />}
              <InlineCatalogSelect
                label="Penyedia / Bank"
                catalog="providers"
                createLabel="penyedia"
                value={providerId}
                emptyLabel="Tanpa penyedia"
                items={options.catalogs.providers}
                extraOptions={
                  initial?.providerId &&
                  !options.catalogs.providers.some((item) => item.id === initial.providerId) ? (
                    <option value={initial.providerId}>{initial.providerName} (diarsipkan)</option>
                  ) : undefined
                }
                onCreated={() => void reload()}
                onChange={setProviderId}
              />
            </div>

            <div className="finance-checks">
              <label>
                <input
                  type="checkbox"
                  checked={liquid}
                  onChange={(event) => {
                    setLiquid(event.target.checked);
                    if (!event.target.checked) setSpendable(false);
                  }}
                />{" "}
                Dana likuid
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={spendable}
                  disabled={!liquid}
                  onChange={(event) => setSpendable(event.target.checked)}
                />{" "}
                Dapat digunakan
              </label>
            </div>

            <details
              className="asset-form-advanced"
              open={advancedOpen}
              onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
            >
              <summary>Pengaturan bunga, biaya admin &amp; detail opsional</summary>
              <div className="field-grid">
                <label className="field">
                  <span>Biaya admin/bln ({currency})</span>
                  <input
                    autoFocus={atTerms}
                    inputMode="decimal"
                    value={adminFee}
                    onChange={(event) => setAdminFee(event.target.value)}
                    placeholder="0 — Gratis"
                  />
                </label>
                <label className="field">
                  <span>Bunga simpanan (% p.a.)</span>
                  <input
                    inputMode="decimal"
                    value={interestRate}
                    onChange={(event) => setInterestRate(event.target.value)}
                    placeholder="Mis. 0,5 atau 4,25"
                  />
                </label>
              </div>

              {(previewAdminMinor > 0n || previewRateBps > 0) && (
                <div className="asset-terms-config">
                  <div className="field-grid">
                    {previewAdminMinor > 0n && (
                      <label className="field">
                        <span>Jadwal potong admin</span>
                        <select value={adminDay} onChange={(event) => setAdminDay(event.target.value)}>
                          {ADMIN_DAY_CHOICES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {previewRateBps > 0 && (
                      <>
                        <label className="field">
                          <span>Siklus cair bunga</span>
                          <select
                            value={interestCycle}
                            onChange={(event) => setInterestCycle(event.target.value as InterestCycle)}
                          >
                            <option value="monthly">Bulanan</option>
                            <option value="daily">Cair harian</option>
                            <option value="maturity">Saat jatuh tempo</option>
                          </select>
                        </label>
                        {interestCycle === "monthly" && (
                          <label className="field">
                            <span>Tgl cair bunga</span>
                            <select value={interestDay} onChange={(event) => setInterestDay(event.target.value)}>
                              {ADMIN_DAY_CHOICES.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="field">
                          <span>Pajak bunga (%)</span>
                          <input
                            inputMode="decimal"
                            value={interestTax}
                            onChange={(event) => setInterestTax(event.target.value)}
                            placeholder="20"
                          />
                        </label>
                      </>
                    )}
                  </div>

                  {previewAdminMinor > 0n && (
                    <label className="asset-auto-admin-check">
                      <input
                        type="checkbox"
                        checked={autoPostAdmin}
                        onChange={(event) => setAutoPostAdmin(event.target.checked)}
                      />
                      <span>Catat biaya admin otomatis tiap bulan</span>
                    </label>
                  )}

                  {previewBaseBalance > 0n && previewRateBps > 0 && (
                    <p className="asset-terms-preview">
                      Estimasi bunga bersih:{" "}
                      <strong>
                        +{formatMinor(yieldPreview.netInterestMonthlyMinor.toString(), currency, exponent)}/bln
                      </strong>{" "}
                      ({formatMinor(yieldPreview.netInterestAnnualMinor.toString(), currency, exponent)}/thn)
                      {previewAdminMinor > 0n && (
                        <>
                          {" · "}Net setelah admin:{" "}
                          <strong
                            className={
                              yieldPreview.netAfterAdminMonthlyMinor < 0n ? "pnl-negative" : "pnl-positive"
                            }
                          >
                            {formatSignedMinor(yieldPreview.netAfterAdminMonthlyMinor, currency, exponent)}/bln
                          </strong>
                        </>
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="field-grid">
                <InlineCatalogSelect
                  label="Grup aset"
                  catalog="assetGroups"
                  createLabel="grup aset"
                  value={groupId}
                  emptyLabel="Tanpa grup"
                  items={options.catalogs.assetGroups}
                  extraOptions={
                    initial?.assetGroupId &&
                    !options.catalogs.assetGroups.some((item) => item.id === initial.assetGroupId) ? (
                      <option value={initial.assetGroupId}>{initial.assetGroupName} (diarsipkan)</option>
                    ) : undefined
                  }
                  onCreated={() => void reload()}
                  onChange={setGroupId}
                />
                <InlineCatalogSelect
                  label="Jaringan kartu"
                  catalog="paymentNetworks"
                  createLabel="jaringan kartu"
                  value={networkId}
                  emptyLabel="Tidak ada"
                  items={options.catalogs.paymentNetworks}
                  extraOptions={
                    initial?.paymentNetworkId &&
                    !options.catalogs.paymentNetworks.some((item) => item.id === initial.paymentNetworkId) ? (
                      <option value={initial.paymentNetworkId}>{"Jaringan tersimpan"} (diarsipkan)</option>
                    ) : undefined
                  }
                  onCreated={() => void reload()}
                  onChange={setNetworkId}
                />
              </div>

              <div className="field-grid">
                <label className="field">
                  <span>4 digit akhir (opsional)</span>
                  <input
                    maxLength={4}
                    value={suffix}
                    onChange={(event) => setSuffix(event.target.value)}
                    placeholder="Mis. 4821"
                  />
                </label>
                <label className="field">
                  <span>Catatan (opsional)</span>
                  <input
                    maxLength={850}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Opsional"
                  />
                </label>
              </div>

              <div className="finance-terms-section">
                <label className="finance-check">
                  <input
                    type="checkbox"
                    checked={syncEnabled}
                    onChange={(event) => {
                      setSyncEnabled(event.target.checked);
                      setSyncTouched(true);
                    }}
                  />
                  <span>Pantau transaksi otomatis dari Gmail untuk rekening ini</span>
                </label>
                {syncEnabled && (
                  <div className="field-grid">
                    <label className="field">
                      <span>Penyedia notifikasi email</span>
                      <select
                        value={syncProvider}
                        onChange={(event) => {
                          setSyncProvider(event.target.value as SyncProvider);
                          setSyncTouched(true);
                        }}
                      >
                        {SYNC_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {SYNC_PROVIDER_LABELS[p]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {syncProvider === "custom" ? (
                      <label className="field">
                        <span>Domain pengirim email</span>
                        <input
                          type="text"
                          maxLength={120}
                          value={syncSenderDomain}
                          onChange={(event) => {
                            setSyncSenderDomain(event.target.value);
                            setSyncTouched(true);
                          }}
                          placeholder="Mis. bca.co.id atau seabank.co.id"
                        />
                      </label>
                    ) : (
                      <p className="finance-hint">
                        {suffix.trim()
                          ? `Menggunakan 4 digit akhir "*${suffix.trim()}" sebagai penanda rekening.`
                          : "Isi 4 digit akhir di atas bila Anda punya lebih dari 1 rekening di bank ini."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </details>

            {error && (
              <p role="alert" className="finance-error">
                {error}
              </p>
            )}
            {confirmArchive && (
              <div className="finance-confirm">
                <p>
                  Arsipkan akun ini? Riwayat dan saldonya tetap tersimpan, tetapi akun tidak tersedia untuk transaksi baru. Anda dapat memulihkannya nanti.
                </p>
                <button
                  type="button"
                  className="finance-danger"
                  onClick={archive}
                  disabled={pending}
                  aria-busy={pending && operation === "archive"}
                >
                  <BusyLabel busy={pending && operation === "archive"} busyText="Mengarsipkan…">Ya, arsipkan</BusyLabel>
                </button>
                <button
                  type="button"
                  className="finance-secondary"
                  onClick={() => setConfirmArchive(false)}
                >
                  Batal
                </button>
              </div>
            )}
            <div className="finance-actions">
              {initial && !confirmArchive && (
                <button
                  type="button"
                  className="finance-danger"
                  onClick={() => setConfirmArchive(true)}
                >
                  Arsipkan
                </button>
              )}
              <button
                type="submit"
                className="button-primary"
                disabled={pending}
                aria-busy={pending && operation === "save"}
              >
                <BusyLabel busy={pending && operation === "save"} busyText={initial ? "Memperbarui…" : "Menyimpan…"}>Simpan aset</BusyLabel>
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </dialog>
  );
}
