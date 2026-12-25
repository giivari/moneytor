"use client";

import type { ButtonHTMLAttributes } from "react";
import { BusyLabel } from "../shared/ui/busy-label";
import { ResponsiveLabel } from "../shared/ui/responsive-label";

/** One confirm/post action, with concise mobile copy and the same supplied handler. */
export function AutomationConfirmButton({ children, className = "", busy = false, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & { busy?: boolean }) {
  return <button {...props} type="button" className={`finance-secondary automation-confirm-button ${className}`}
    aria-label={props["aria-label"] ?? "Konfirmasi dan catat transaksi"}>
    {children ?? <BusyLabel busy={busy} busyText="Mencatat…"><ResponsiveLabel compact="Konfirmasi">Konfirmasi &amp; catat</ResponsiveLabel></BusyLabel>}
  </button>;
}
