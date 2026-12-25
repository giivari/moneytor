"use client";

import { AppLink } from "./shared/layout/app-link";

export type TransactionsTabKey = "all" | "automation" | "imports";

const TABS: { key: TransactionsTabKey; href: string; label: string }[] = [
  { key: "all", href: "/transactions", label: "Semua" },
  { key: "automation", href: "/transactions/automation", label: "Otomatisasi" },
  { key: "imports", href: "/transactions/imports", label: "Impor" },
];

export function TransactionsTabs({ active }: { active: TransactionsTabKey }) {
  return (
    <nav className="page-tabs" aria-label="Bagian Transaksi">
      {TABS.map((tab) => (
        <AppLink
          key={tab.key}
          href={tab.href}
          className="page-tab"
          aria-current={active === tab.key ? "page" : undefined}
        >
          {tab.label}
        </AppLink>
      ))}
    </nav>
  );
}
