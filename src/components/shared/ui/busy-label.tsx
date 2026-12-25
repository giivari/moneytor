import type { ReactNode } from "react";
import { SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { ICON_SM } from "./icon-size";

/**
 * Content of a button that saves something. While busy the idle label keeps its space (invisible) and a spinner covers it,
 * so the button never changes width; `busyText` is what screen readers hear.
 */
export function BusyLabel({ busy, busyText, children }: { busy: boolean; busyText: string; children: ReactNode }) {
  if (!busy) return <>{children}</>;
  return <>
    <span className="busy-label__idle" aria-hidden="true">{children}</span>
    <span className="busy-label"><SpinnerGap size={ICON_SM} className="loading-spinner" aria-hidden="true" /><span className="sr-only">{busyText}</span></span>
  </>;
}
