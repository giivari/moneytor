"use client";

import { useEffect, useRef, useState } from "react";
import { requestJson } from "@/lib/finance/client";
import type { FinanceActivity } from "@/lib/finance/types";
import { useMutationPending } from "../../shared/ui/finance-feedback";
import { ModalDialog } from "../../shared/ui/modal-dialog";
import { TransactionEditor } from "./transaction-editor";

/** Tombol "Ubah" di luar daftar Transaksi: membuka form versi terakhir transaksi itu, walau sudah pernah dikoreksi. */
export function ActivityEditor({ activityId, layered, onClose }: { activityId: string; /** Lihat `TransactionEditor`. */ layered?: boolean; onClose: () => void }) {
  const [item, setItem] = useState<FinanceActivity | null>(null);
  const [problem, setProblem] = useState("");
  const loading = useMutationPending();
  const progress = useRef(loading);
  useEffect(() => { progress.current = loading; });
  useEffect(() => {
    let current = true;
    const { begin, finish } = progress.current;
    begin();
    requestJson<{ item: FinanceActivity }>(`/api/finance/activities/${activityId}`, { cache: "no-store" })
      .then(({ item: latest }) => {
        if (!current) return;
        if (latest.status === "posted") setItem(latest); else setProblem("Transaksi ini sudah dibatalkan.");
      })
      .catch((cause) => { if (current) setProblem(cause instanceof Error ? cause.message : "Transaksi belum dapat dibuka."); })
      .finally(finish);
    return () => { current = false; finish(); };
  }, [activityId]);
  if (item) return <TransactionEditor initial={item} layered={layered} onClose={onClose} />;
  return problem ? <ModalDialog title="Ubah transaksi" onClose={onClose}>{() => <p className="finance-error" role="alert">{problem}</p>}</ModalDialog> : null;
}
