"use client";

import { useMemo, useRef, useState } from "react";
import { requestJson } from "@/lib/finance/client";
import { formatMinor, inputToMinor } from "@/lib/finance/format";
import type { CatalogRecord, FinanceAsset } from "@/lib/finance/types";
import { planWalletRecap } from "@/lib/sync/merge";
import { useFinanceFeedback, useMutationPending } from "../shared/ui/finance-feedback";
import { FinancialAmount } from "../shared/ui/financial-amount";
import { LoadingIndicator } from "../shared/ui/loading-indicator";
import { Card } from "../shared/ui/ui";

export function WalletRecapPanel({
  assets,
  categories,
}: {
  assets: FinanceAsset[];
  categories: CatalogRecord[];
}) {
  const { notify, refresh, refreshing } = useFinanceFeedback();
  const { pending, begin, finish } = useMutationPending();

  const eligibleAssets = useMemo(() => {
    const active = assets.filter((a) => a.isActive && a.assetClass !== "liability" && a.assetClass !== "receivable");
    return [...active].sort((a, b) => {
      const aCash = /tunai|cash|dompet/i.test(`${a.displayName} ${a.assetTypeName}`) ? 0 : 1;
      const bCash = /tunai|cash|dompet/i.test(`${b.displayName} ${b.assetTypeName}`) ? 0 : 1;
      return aCash - bCash || a.displayName.localeCompare(b.displayName);
    });
  }, [assets]);

  const [assetId, setAssetId] = useState(eligibleAssets[0]?.id ?? "");
  const [physicalInput, setPhysicalInput] = useState("");
  const [mode, setMode] = useState<"auto" | "adjustment">("auto");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const replayRef = useRef<{ sig: string; key: string } | null>(null);

  const selectedAsset = eligibleAssets.find((a) => a.id === assetId) ?? eligibleAssets[0];

  const plan = useMemo(() => {
    if (!selectedAsset || !physicalInput.trim()) return null;
    try {
      const physMinor = BigInt(inputToMinor(physicalInput, selectedAsset.exponent));
      return planWalletRecap(BigInt(selectedAsset.balanceMinor), physMinor);
    } catch {
      return null;
    }
  }, [selectedAsset, physicalInput]);

  const effectiveMode: "expense" | "income" | "adjustment" =
    mode === "adjustment"
      ? "adjustment"
      : plan?.suggestedKind === "income"
        ? "income"
        : "expense";

  const modeCategories = categories.filter(
    (c) => c.isActive && c.appliesTo === (effectiveMode === "income" ? "income" : "expense"),
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedAsset || !plan || plan.status === "balanced" || refreshing || !begin()) return;
    setError("");
    try {
      const physicalMinor = inputToMinor(physicalInput, selectedAsset.exponent);
      const sig = `${selectedAsset.id}:${physicalMinor}:${effectiveMode}:${categoryId}:${note}`;
      const idempotencyKey =
        replayRef.current?.sig === sig
          ? replayRef.current.key
          : (replayRef.current = { sig, key: crypto.randomUUID() }).key;

      const res = await requestJson<{ balanced: boolean; activityId?: string }>("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "wallet-recap",
          assetId: selectedAsset.id,
          physicalMinor,
          mode: effectiveMode,
          categoryId: effectiveMode === "adjustment" ? undefined : categoryId || undefined,
          note: note.trim() || undefined,
          idempotencyKey,
        }),
        cache: "no-store",
      });
      replayRef.current = null;
      setPhysicalInput("");
      setNote("");
      notify(res.balanced ? "Saldo sudah cocok." : "Rekap sisa dompet berhasil dicatat.");
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menyimpan rekap dompet.");
    } finally {
      finish();
    }
  }

  if (!selectedAsset) {
    return (
      <Card title="Rekap Sisa Dompet (Tunai)">
        <p className="ui-card-body ui-muted">Belum ada akun aktif untuk direkap.</p>
      </Card>
    );
  }

  return (
    <Card
      title="Rekap Sisa Dompet (Tunai)"
      meta="Catat selisih jajan tunai dalam 1 klik tanpa repot melacak struk kecil satu per satu"
    >
      <form className="sync-paste-box" onSubmit={handleSubmit}>
        <div className="sync-form-grid">
          <label className="field">
            <span>Pilih akun / dompet</span>
            <select
              value={selectedAsset.id}
              onChange={(e) => {
                setAssetId(e.target.value);
                setPhysicalInput("");
              }}
            >
              {eligibleAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName} ({formatMinor(a.balanceMinor, a.currency, a.exponent)})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Sisa uang fisik saat ini ({selectedAsset.currency})</span>
            <input
              type="text"
              inputMode="decimal"
              value={physicalInput}
              placeholder="Mis. 125.000"
              onChange={(e) => setPhysicalInput(e.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Catat selisih sebagai</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as "auto" | "adjustment")}>
              <option value="auto">
                {plan?.status === "surplus" ? "Pemasukan / Tambahan Kas" : "Pengeluaran Harian Tunai"}
              </option>
              <option value="adjustment">Penyesuaian Saldo (Koreksi)</option>
            </select>
          </label>
        </div>

        {plan && (
          <div className="sync-recap-summary" aria-live="polite">
            <div className="sync-recap-stat">
              <span>Saldo tercatat</span>
              <FinancialAmount
                value={formatMinor(plan.recordedMinor, selectedAsset.currency, selectedAsset.exponent)}
                as="span"
              />
            </div>
            <div className="sync-recap-stat">
              <span>Uang fisik</span>
              <FinancialAmount
                value={formatMinor(plan.physicalMinor, selectedAsset.currency, selectedAsset.exponent)}
                as="span"
              />
            </div>
            <div className="sync-recap-stat">
              <span>
                {plan.status === "balanced"
                  ? "Status"
                  : plan.status === "shortage"
                    ? "Selisih keluar (terpakai)"
                    : "Selisih masuk (lebih)"}
              </span>
              <FinancialAmount
                value={
                  plan.status === "balanced"
                    ? "Cocok (Rp0)"
                    : formatMinor(plan.absDifferenceMinor, selectedAsset.currency, selectedAsset.exponent)
                }
                as="span"
                className={
                  plan.status === "shortage"
                    ? "pnl-negative"
                    : plan.status === "surplus"
                      ? "pnl-positive"
                      : ""
                }
              />
            </div>
          </div>
        )}

        {plan && plan.status !== "balanced" && (
          <div className="sync-form-grid">
            {effectiveMode !== "adjustment" && (
              <label className="field">
                <span>Kategori</span>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Tanpa kategori</option>
                  {modeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={`field${effectiveMode === "adjustment" ? " sync-form-wide" : ""}`}>
              <span>Catatan (opsional)</span>
              <input
                type="text"
                value={note}
                maxLength={250}
                placeholder="Mis. Rekap jajan & parkir minggu ini"
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>
        )}

        {error && (
          <p className="finance-error" role="alert">
            {error}
          </p>
        )}

        <div className="sync-actions">
          <button
            type="submit"
            className="button-primary"
            disabled={!plan || plan.status === "balanced" || pending || refreshing}
          >
            {pending ? (
              <LoadingIndicator>Menyimpan…</LoadingIndicator>
            ) : plan?.status === "balanced" ? (
              "Saldo Sudah Cocok"
            ) : (
              "Simpan Rekap Dompet"
            )}
          </button>
        </div>
      </form>
    </Card>
  );
}
