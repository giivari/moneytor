import { domainMatches, extractEmailSenderDomain } from "../domain-config";
import { SYNC_PROVIDER_DEFAULT_DOMAINS, type ParsedEmailTransaction, type RawEmailPayload } from "../types";
import { parseBniWondrEmail } from "./bni-wondr";
import { parseGenericReceiptEmail } from "./generic";
import { parseMandiriLivinEmail } from "./mandiri-livin";
import { parseShopeeEmail } from "./shopee";

const PRESETS = [
  { domain: SYNC_PROVIDER_DEFAULT_DOMAINS.mandiri_livin, parse: parseMandiriLivinEmail },
  { domain: SYNC_PROVIDER_DEFAULT_DOMAINS.bni_wondr, parse: parseBniWondrEmail },
  { domain: SYNC_PROVIDER_DEFAULT_DOMAINS.shopee, parse: parseShopeeEmail },
] as const;

/**
 * Automatic ingest only runs a preset when the sender's domain belongs to that provider: body text can be forged by anyone.
 * `allowAnyCustomDomain` is the owner's manual paste, which may have no From header, so presets match on content there.
 */
export function parseSyncEmail(
  payload: RawEmailPayload,
  options?: { customDomains?: readonly string[]; allowAnyCustomDomain?: boolean },
): ParsedEmailTransaction | null {
  const senderDomain = extractEmailSenderDomain(payload.from);
  for (const preset of PRESETS) {
    if (!options?.allowAnyCustomDomain && !(senderDomain && domainMatches(senderDomain, preset.domain))) continue;
    const match = preset.parse(payload);
    if (match) return match;
  }

  if (options?.allowAnyCustomDomain) {
    return parseGenericReceiptEmail(payload);
  }
  if (options?.customDomains && options.customDomains.length > 0) {
    return parseGenericReceiptEmail(payload, options.customDomains);
  }
  return null;
}
