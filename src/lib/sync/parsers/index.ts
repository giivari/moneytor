import type { ParsedEmailTransaction, RawEmailPayload } from "../types";
import { parseBniWondrEmail } from "./bni-wondr";
import { parseGenericReceiptEmail } from "./generic";
import { parseMandiriLivinEmail } from "./mandiri-livin";
import { parseShopeeEmail } from "./shopee";

export function parseSyncEmail(
  payload: RawEmailPayload,
  options?: { customDomains?: readonly string[]; allowAnyCustomDomain?: boolean },
): ParsedEmailTransaction | null {
  const presetMatch =
    parseMandiriLivinEmail(payload) ??
    parseBniWondrEmail(payload) ??
    parseShopeeEmail(payload);
  if (presetMatch) return presetMatch;

  if (options?.allowAnyCustomDomain) {
    return parseGenericReceiptEmail(payload);
  }
  if (options?.customDomains && options.customDomains.length > 0) {
    return parseGenericReceiptEmail(payload, options.customDomains);
  }
  return null;
}
