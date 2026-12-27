"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle, WarningCircle, X } from "@phosphor-icons/react";
import { ICON_SM } from "./icon-size";

const NOTICE_MS = 5000;
/** Sisa waktu paling sedikit setelah disentuh, supaya pesannya tidak langsung hilang begitu dilepas. */
const LEAST_MS = 1500;

export type NoticeContent = Readonly<{
  /** Nama yang boleh dipotong, supaya nominal dan hasilnya selalu terbaca. */
  title?: string;
  text: string;
  detail?: string;
  /** Sebagian belum berhasil: tetap tampil sampai ditutup. */
  warning?: boolean;
  action?: { label: string; run: () => void };
}>;

/** Pesan kecil satu baris. Berhenti menghitung selama disentuh, disorot, atau difokus. */
export function NoticeCard({ notice, onClose }: { notice: NoticeContent; onClose: () => void }) {
  const left = useRef(NOTICE_MS);
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = touched || focused || Boolean(notice.warning);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (held) return;
    const started = performance.now();
    const timer = setTimeout(() => close.current(), left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(LEAST_MS, left.current - (performance.now() - started));
    };
  }, [held]);
  const { title, text, detail, action, warning } = notice;
  return (
    <div className="notice" data-warning={warning || undefined} onPointerEnter={() => setTouched(true)} onPointerLeave={() => setTouched(false)} onPointerCancel={() => setTouched(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      {warning ? <WarningCircle size={ICON_SM} weight="fill" aria-hidden="true" /> : <CheckCircle size={ICON_SM} weight="fill" aria-hidden="true" />}
      <span className="notice-copy">
        {title && <><span className="notice-title">{title}</span>{" "}</>}
        <span className={title ? "notice-result" : "notice-title"}>{text}</span>
        {detail && <>{" "}<span className="notice-detail">{detail}</span></>}
      </span>
      {action && <button type="button" className="notice-action" onClick={() => { onClose(); action.run(); }}>{action.label}</button>}
      <button type="button" className="notice-close" aria-label="Tutup pesan" onClick={onClose}><X size={ICON_SM} aria-hidden="true" /></button>
    </div>
  );
}
