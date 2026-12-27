"use client";

import type { ReactNode } from "react";

export function AutomationRulesSection({ archived, onArchivedChange, children, utilities }: {
  archived: boolean; onArchivedChange: (value: boolean) => void; children: ReactNode; utilities?: ReactNode;
}) {
  return <section className="surface automation-rules" aria-label="Aturan otomatisasi">
    <div className="automation-head" role="group" aria-label="Filter dan urutan aturan"><h2>Aturan</h2>{utilities}<label className="finance-history-toggle full-only">
      <input type="checkbox" checked={archived} onChange={(event) => onArchivedChange(event.target.checked)} />
      Tampilkan yang diarsipkan
    </label></div>
    {children}
  </section>;
}
