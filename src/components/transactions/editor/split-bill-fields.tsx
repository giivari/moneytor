"use client";

import { Plus, X } from "@phosphor-icons/react";
import { applyEqualSplit, type SplitBreakdown, type SplitFriendRow } from "./payload-builders";

type SplitBillFieldsProps = {
  amount: string;
  currency: string;
  exponent: number;
  splitMode: "custom" | "equal";
  splitFriends: SplitFriendRow[];
  splitBreakdown: SplitBreakdown | null;
  onSplitModeChange: (mode: "custom" | "equal") => void;
  onSplitFriendsChange: (friends: SplitFriendRow[]) => void;
  onCancelSplit: () => void;
};

export function SplitBillFields({
  amount,
  currency,
  exponent,
  splitMode,
  splitFriends,
  splitBreakdown,
  onSplitModeChange,
  onSplitFriendsChange,
  onCancelSplit,
}: SplitBillFieldsProps) {
  return (
    <div className="split-bill-box">
      <div className="split-bill-header">
        <span style={{ fontWeight: "var(--weight-semibold)", fontSize: "var(--text-sm)", color: "var(--ink)" }}>
          Split Bill / Talangan Teman
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <div className="split-mode-toggle" role="group" aria-label="Mode pembagian talangan">
            <button
              type="button"
              className={`split-mode-btn ${splitMode === "custom" ? "active" : ""}`}
              onClick={() => onSplitModeChange("custom")}
            >
              Per Orang
            </button>
            <button
              type="button"
              className={`split-mode-btn ${splitMode === "equal" ? "active" : ""}`}
              onClick={() => {
                onSplitModeChange("equal");
                onSplitFriendsChange(applyEqualSplit(amount, splitFriends, exponent));
              }}
            >
              Bagi Rata
            </button>
          </div>
          <button
            type="button"
            className="text-link"
            style={{ fontSize: "var(--text-xs)" }}
            onClick={onCancelSplit}
          >
            Batalkan
          </button>
        </div>
      </div>

      <div className="split-friends-list">
        {splitFriends.map((friend, idx) => (
          <div className="split-friend-row" key={friend.id}>
            <input
              type="text"
              placeholder={`Nama teman (mis. Teman ${idx + 1})`}
              value={friend.name}
              onChange={(e) => {
                const newFriends = splitFriends.map((f) =>
                  f.id === friend.id ? { ...f, name: e.target.value } : f
                );
                onSplitFriendsChange(newFriends);
              }}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder={`Nominal (${currency})`}
              required
              value={friend.amount}
              onChange={(e) => {
                if (splitMode === "equal") onSplitModeChange("custom");
                const newFriends = splitFriends.map((f) =>
                  f.id === friend.id ? { ...f, amount: e.target.value } : f
                );
                onSplitFriendsChange(newFriends);
              }}
            />
            {splitFriends.length > 1 && (
              <button
                type="button"
                className="split-friend-remove"
                title="Hapus teman"
                aria-label={`Hapus ${friend.name || `Teman ${idx + 1}`}`}
                onClick={() => {
                  const newFriends = splitFriends.filter((f) => f.id !== friend.id);
                  onSplitFriendsChange(splitMode === "equal" ? applyEqualSplit(amount, newFriends, exponent) : newFriends);
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        className="split-add-friend-btn"
        onClick={() => {
          const newFriends = [
            ...splitFriends,
            { id: `f-${Date.now()}-${splitFriends.length}`, name: "", amount: "" },
          ];
          onSplitFriendsChange(splitMode === "equal" ? applyEqualSplit(amount, newFriends, exponent) : newFriends);
        }}
      >
        <Plus size={14} /> + Tambah teman
      </button>

      {splitBreakdown && (
        <div className="finance-hint" style={{ display: "grid", gap: "var(--space-1)", fontSize: "var(--text-xs)" }}>
          {splitBreakdown.warning ? (
            <span className="finance-error">{splitBreakdown.warning}</span>
          ) : (
            <div style={{ display: "grid", gap: "var(--space-1)" }}>
              <div>• <strong>Total keluar dari rekening:</strong> {splitBreakdown.totalBayar}</div>
              <div>• <strong>Masuk ke daftar talangan:</strong> {splitBreakdown.talangan}</div>
              <div>• <strong>Pengeluaran murni pribadi Anda:</strong> {splitBreakdown.porsiPribadi}</div>
              {splitBreakdown.perFriends.length > 1 && (
                <div style={{ color: "var(--muted)", marginTop: "2px" }}>
                  Rincian: {splitBreakdown.perFriends.map((pf) => `${pf.name}: ${pf.amount}`).join(" · ")}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
