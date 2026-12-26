"use client";

import type { ComponentProps } from "react";
import { useFolderView } from "../shared/layout/page-views";
import { InsightsWorkspace } from "./insights-workspace";

/** Tampilan Analitik mengikuti `?view=`, seperti modul lain. Berpindah tidak memuat ulang laporan. */
export function InsightsViews(props: Omit<ComponentProps<typeof InsightsWorkspace>, "view">) {
  return <InsightsWorkspace {...props} view={useFolderView().active?.view} />;
}
