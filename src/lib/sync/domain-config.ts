import { SYNC_PROVIDER_DEFAULT_DOMAINS, SyncError, type SyncProvider } from "./types.ts";

const VALID_DOMAIN_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

export const DEFAULT_SYNC_DOMAINS: readonly string[] = [
  SYNC_PROVIDER_DEFAULT_DOMAINS.mandiri_livin,
  SYNC_PROVIDER_DEFAULT_DOMAINS.bni_wondr,
  SYNC_PROVIDER_DEFAULT_DOMAINS.shopee,
];

/** Normalizes a sender domain (e.g. `https://notif@bca.co.id` -> `bca.co.id`) or returns "" if blank. */
export function normalizeSenderDomain(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^.*@/, "")
    .replace(/\/.*$/, "")
    .replace(/^\.+|\.+$/g, "");

  if (!cleaned) return "";
  if (cleaned.length > 120 || !VALID_DOMAIN_RE.test(cleaned)) {
    throw new SyncError("Domain pengirim email tidak valid (contoh: bca.co.id).");
  }
  return cleaned;
}

/**
 * Extracts the domain of the real address in a From header such as `"Bank BCA <notif@bca.co.id>"`.
 * The display name is attacker-controlled, so an address written there is never used.
 */
export function extractEmailSenderDomain(fromHeader?: string): string | null {
  if (!fromHeader) return null;
  const angle = /<([^<>]*)>\s*$/.exec(fromHeader);
  const address = (angle ? angle[1] : fromHeader).trim();
  const emailMatch = /^[^\s@<>"]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(address);
  if (!emailMatch) return null;
  const candidate = emailMatch[1].toLowerCase().replace(/^\.+|\.+$/g, "");
  return VALID_DOMAIN_RE.test(candidate) ? candidate : null;
}

/** Checks whether `senderDomain` equals or is a subdomain of `targetDomain`. */
export function domainMatches(senderDomain: string, targetDomain: string): boolean {
  const s = senderDomain.toLowerCase();
  const t = targetDomain.toLowerCase();
  return s === t || s.endsWith(`.${t}`);
}

export function resolveProviderDefaultDomain(provider: SyncProvider): string | null {
  if (provider === "custom") return null;
  return SYNC_PROVIDER_DEFAULT_DOMAINS[provider];
}

/** Builds deduplicated Gmail search query matching all active domains + fallback defaults. */
export function buildDynamicGmailQuery(domains: readonly string[]): {
  domains: string[];
  gmailQuery: string;
} {
  const set = new Set<string>();
  for (const raw of domains) {
    try {
      const normalized = normalizeSenderDomain(raw);
      if (normalized) set.add(normalized);
    } catch {
      // Ignore invalid domain entries in DB
    }
  }
  if (set.size === 0) {
    for (const fallback of DEFAULT_SYNC_DOMAINS) set.add(fallback);
  }
  const unique = Array.from(set).sort();
  return {
    domains: unique,
    gmailQuery: `from:(${unique.join(" OR ")}) -label:moneytor/synced newer_than:7d`,
  };
}
