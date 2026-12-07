import type { ParsedEmailTransaction, RawEmailPayload } from "../types";
import { parseBniWondrEmail } from "./bni-wondr";
import { parseMandiriLivinEmail } from "./mandiri-livin";
import { parseShopeeEmail } from "./shopee";

export function parseSyncEmail(payload: RawEmailPayload): ParsedEmailTransaction | null {
  return parseMandiriLivinEmail(payload) ?? parseBniWondrEmail(payload) ?? parseShopeeEmail(payload);
}
