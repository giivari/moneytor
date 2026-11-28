import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { equalSecret } from "@/lib/auth/primitives";
import { requireOwnerSession } from "@/lib/auth/session";
import { inDatabaseTransaction } from "@/lib/db/pool";
import { hasOpeningCorrections } from "@/lib/db/opening-capability";
import { decimal, decimalString, replayPosition, storedMoney, tradeCash, unitPriceFromGross, unitsFromGross, InvestmentError } from "@/lib/investments/math";
import { investmentSnapshot } from "@/lib/investments/read";
import { configuredPriceProvider, isRegisteredPriceProvider } from "@/lib/investments/providers";
import { name, openingDraft, optionalText, pendingOrderDraft, pendingOrderSettleDraft, text, timestamp, tradeDraft, uuid } from "@/lib/investments/validation";
import { deleteUnused } from "@/lib/repositories/lifecycle";
import type { Instrument, OpeningDraft, PendingOrderDraft, PendingOrderSettleDraft, TradeDraft } from "./types";

async function postingTransaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  return inDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('moneytor_investment_posting'))");
    return action(client);
  });
}
async function locked<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  await requireOwnerSession();
  return postingTransaction(action);
}
type Operation = "opening" | "trade" | "replace" | "void" | "price" | "pending_create" | "pending_settle" | "pending_cancel";
function requestHash(operation: Operation, payload: unknown): string {
  return createHash("sha256").update(JSON.stringify({ operation, payload })).digest("hex");
}
/** Body idempotensi; dipanggil di dalam transaksi yang sudah memegang advisory lock. */
async function idempotentIn(client: PoolClient, operation: Operation, key: string, hash: string, action: (client: PoolClient) => Promise<string>): Promise<{ id: string; created: boolean }> {
  const prior = await client.query("SELECT * FROM investment_operations WHERE idempotency_key=$1", [key]);
  if (prior.rows[0]) {
    if (prior.rows[0].operation !== operation || prior.rows[0].request_hash !== hash) throw new InvestmentError("Kunci permintaan telah digunakan untuk perubahan lain.");
    return { id: prior.rows[0].opening_id ?? prior.rows[0].transaction_id ?? prior.rows[0].price_id ?? prior.rows[0].pending_order_id, created: false };
  }
  const id = await action(client);
  await client.query(`INSERT INTO investment_operations (idempotency_key,operation,request_hash,opening_id,transaction_id,price_id,pending_order_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [key, operation, hash, operation === "opening" ? id : null,
    ["trade", "replace", "void", "pending_settle"].includes(operation) ? id : null, operation === "price" ? id : null,
    ["pending_create", "pending_cancel"].includes(operation) ? id : null]);
  return { id, created: true };
}
async function idempotent(operation: Operation, key: string, payload: unknown, action: (client: PoolClient) => Promise<string>): Promise<string> {
  uuid(key);
  const hash = requestHash(operation, payload);
  return locked(async (client) => (await idempotentIn(client, operation, key, hash, action)).id);
}
async function activeCurrency(client: PoolClient, code: string) {
  const row = (await client.query("SELECT code FROM currencies WHERE code=$1 AND is_active FOR SHARE", [code])).rows[0];
  if (!row) throw new InvestmentError("Mata uang tidak tersedia.");
}
export async function createPortfolio(raw: { displayName: string; currency: string; providerId?: string; note?: string }) {
  const displayName = name(raw.displayName), currency = text(raw.currency, 3), providerId = raw.providerId ? uuid(raw.providerId) : null, note = optionalText(raw.note);
  return locked(async (client) => {
    await activeCurrency(client, currency);
    if (providerId && !(await client.query("SELECT id FROM financial_providers WHERE id=$1 AND is_active FOR SHARE", [providerId])).rowCount) throw new InvestmentError("Penyedia tidak aktif.");
    const id = randomUUID();
    await client.query("INSERT INTO investment_portfolios (id,display_name,currency_code,provider_id,note) VALUES ($1,$2,$3,$4,$5)", [id, displayName, currency, providerId, note]);
    return id;
  });
}
export async function createInstrumentType(displayName: string) {
  const label = name(displayName);
  return locked(async (client) => {
    const id = randomUUID();
    await client.query("INSERT INTO investment_instrument_types (id,display_name) VALUES ($1,$2)", [id, label]); return id;
  });
}
export async function createInstrument(raw: { displayName: string; typeId: string; currency: string; symbol?: string; market?: string; priceSymbol?: string }) {
  const displayName = name(raw.displayName), typeId = uuid(raw.typeId), currency = text(raw.currency, 3);
  const symbol = optionalText(raw.symbol, 80), market = optionalText(raw.market, 80), priceSymbol = optionalText(raw.priceSymbol, 120);
  return locked(async (client) => {
    await activeCurrency(client, currency);
    if (!(await client.query("SELECT id FROM investment_instrument_types WHERE id=$1 AND is_active FOR SHARE", [typeId])).rowCount) throw new InvestmentError("Jenis instrumen tidak aktif.");
    const id = randomUUID();
    await client.query("INSERT INTO investment_instruments (id,display_name,instrument_type_id,currency_code,symbol,market,price_symbol) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, displayName, typeId, currency, symbol, market, priceSymbol]);
    return id;
  });
}
export async function updateInvestmentMetadata(
  kind: "portfolio" | "instrument",
  id: string,
  displayName: string,
  details?: { symbol?: string; market?: string; priceSymbol?: string },
) {
  if (!["portfolio", "instrument"].includes(kind)) throw new InvestmentError("Jenis tidak valid.");
  uuid(id); const label = name(displayName);
  const hasInstrumentDetails = kind === "instrument" && details !== undefined;
  const symbol = hasInstrumentDetails ? optionalText(details.symbol, 80) : null;
  const market = hasInstrumentDetails ? optionalText(details.market, 80) : null;
  const priceSymbol = hasInstrumentDetails ? optionalText(details.priceSymbol, 120) : null;
  return locked(async (client) => {
    if (hasInstrumentDetails) {
      if (!(await client.query("UPDATE investment_instruments SET display_name=$2,symbol=$3,market=$4,price_symbol=$5 WHERE id=$1 RETURNING id", [id, label, symbol, market, priceSymbol])).rowCount) throw new InvestmentError("Data tidak ditemukan.");
      return id;
    }
    const table = kind === "portfolio" ? "investment_portfolios" : "investment_instruments";
    if (!(await client.query(`UPDATE ${table} SET display_name=$2 WHERE id=$1 RETURNING id`, [id, label])).rowCount) throw new InvestmentError("Data tidak ditemukan.");
    return id;
  });
}
export async function archiveInvestment(kind: "portfolio" | "instrument", id: string) {
  if (!["portfolio", "instrument"].includes(kind)) throw new InvestmentError("Jenis tidak valid.");
  uuid(id);
  return locked(async (client) => {
    const table = kind === "portfolio" ? "investment_portfolios" : "investment_instruments";
    if (!(await client.query(`UPDATE ${table} SET is_active=false WHERE id=$1 AND is_active RETURNING id`, [id])).rowCount) throw new InvestmentError("Data aktif tidak ditemukan.");
    return id;
  });
}
async function activePair(client: PoolClient, portfolioId: string, instrumentId: string) {
  const row = (await client.query(`SELECT p.currency_code,c.minor_unit_exponent AS exponent
    FROM investment_portfolios p JOIN investment_instruments i ON i.id=$2
    JOIN currencies c ON c.code=p.currency_code
    WHERE p.id=$1 AND p.is_active AND i.is_active AND c.is_active AND p.currency_code=i.currency_code FOR SHARE OF p,i,c`, [portfolioId, instrumentId])).rows[0];
  if (!row) throw new InvestmentError("Pilih portofolio dan instrumen aktif dengan mata uang yang sama.");
  return { currency: row.currency_code as string, exponent: row.exponent as number };
}
async function validateReplay(client: PoolClient, portfolioId: string, instrumentId: string, exponent: number) {
  const ready = await hasOpeningCorrections(client);
  const opening = (await client.query(`SELECT ${ready ? "COALESCE(c.corrected_quantity,o.quantity)" : "o.quantity"}::text AS quantity,
    ${ready ? "COALESCE(c.corrected_cost_basis_minor,o.cost_basis_minor)" : "o.cost_basis_minor"}::text AS cost_basis_minor,o.occurred_at
    FROM investment_opening_positions o ${ready ? `LEFT JOIN LATERAL
    (SELECT corrected_quantity,corrected_cost_basis_minor FROM investment_opening_corrections WHERE opening_id=o.id ORDER BY correction_order DESC LIMIT 1) c ON true` : ""}
    WHERE o.portfolio_id=$1 AND o.instrument_id=$2`, [portfolioId, instrumentId])).rows[0];
  const rows = await client.query(`SELECT t.id,t.kind,t.quantity::text,t.gross_minor::text,COALESCE(f.amount_minor,0)::text AS fee_minor,
    t.occurred_at,COALESCE(t.chronology_order,t.event_order)::text AS replay_order FROM investment_transactions t
    LEFT JOIN investment_trade_fees f ON f.transaction_id=t.id WHERE t.portfolio_id=$1 AND t.instrument_id=$2 AND t.status='posted'`, [portfolioId, instrumentId]);
  return replayPosition(opening ? { quantity: opening.quantity, costBasisMinor: opening.cost_basis_minor, occurredAt: opening.occurred_at.toISOString() } : undefined,
    rows.rows.map((r) => ({ id: r.id, kind: r.kind, quantity: r.quantity, grossMinor: r.gross_minor, feeMinor: r.fee_minor,
      occurredAt: r.occurred_at.toISOString(), order: r.replay_order })), exponent);
}
async function pendingSellReserved(client: PoolClient, portfolioId: string, instrumentId: string): Promise<bigint> {
  const row = (await client.query<{ reserved: string }>(
    `SELECT COALESCE(SUM(quantity),0)::text AS reserved FROM investment_pending_orders
     WHERE portfolio_id=$1 AND instrument_id=$2 AND status='pending' AND kind='sell'`,
    [portfolioId, instrumentId],
  )).rows[0];
  return decimal(row?.reserved ?? "0", true);
}
async function assertPendingSellCapacity(client: PoolClient, portfolioId: string, instrumentId: string, currentQuantity: string) {
  const reserved = await pendingSellReserved(client, portfolioId, instrumentId);
  if (reserved > 0n && decimal(currentQuantity, true) < reserved) {
    throw new InvestmentError("Unit sedang dikunci oleh order jual dalam proses. Batalkan atau selesaikan order jual tertunda terlebih dahulu.");
  }
}
async function insertPrice(client: PoolClient, instrumentId: string, currency: string, price: string, asOf: string, sourceId: string | null) {
  const id = randomUUID();
  await client.query("INSERT INTO investment_price_points (id,instrument_id,currency_code,price,as_of,source_type,source_id) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, instrumentId, currency, price, asOf, sourceId ? "provider" : "manual", sourceId]);
  return id;
}
export async function createOpeningPosition(raw: OpeningDraft, key: string) {
  const draft = openingDraft(raw);
  return idempotent("opening", key, draft, async (client) => {
    const pair = await activePair(client, draft.portfolioId, draft.instrumentId);
    const id = randomUUID();
    await client.query("INSERT INTO investment_opening_positions (id,portfolio_id,instrument_id,currency_code,quantity,cost_basis_minor,occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, draft.portfolioId, draft.instrumentId, pair.currency, draft.quantity, draft.costBasisMinor, draft.occurredAt]);
    await validateReplay(client, draft.portfolioId, draft.instrumentId, pair.exponent);
    if (draft.initialPrice) await insertPrice(client, draft.instrumentId, pair.currency, draft.initialPrice, draft.occurredAt, null);
    return id;
  });
}

/** Reconcile the effective opening, then replay the entire posted chronology before commit. */
export async function correctInvestmentOpening(raw: { openingId: string; expectedQuantity: string; expectedCostBasisMinor: string;
  quantity: string; costBasisMinor: string; note?: string }, key: string): Promise<string> {
  const draft = { openingId: uuid(raw.openingId), expectedQuantity: decimalString(decimal(raw.expectedQuantity)),
    expectedCostBasisMinor: storedMoney(raw.expectedCostBasisMinor).toString(),
    quantity: decimalString(decimal(raw.quantity)), costBasisMinor: storedMoney(raw.costBasisMinor).toString(), note: optionalText(raw.note) };
  uuid(key);
  const hash = createHash("sha256").update(JSON.stringify(draft)).digest("hex");
  return locked(async (client) => {
    if (!await hasOpeningCorrections(client)) throw new InvestmentError("Koreksi posisi awal belum tersedia di database lokal.");
    const prior = (await client.query("SELECT id,request_hash FROM investment_opening_corrections WHERE idempotency_key=$1", [key])).rows[0];
    if (prior) {
      if (prior.request_hash !== hash) throw new InvestmentError("Kunci permintaan telah digunakan untuk koreksi lain.");
      return prior.id as string;
    }
    const opening = (await client.query(`SELECT o.id,o.portfolio_id,o.instrument_id,o.quantity::text AS original_quantity,
      o.cost_basis_minor::text AS original_cost_basis_minor FROM investment_opening_positions o WHERE id=$1 FOR UPDATE`, [draft.openingId])).rows[0];
    if (!opening) throw new InvestmentError("Posisi awal tidak ditemukan.");
    const pair = await activePair(client, opening.portfolio_id, opening.instrument_id);
    const latest = (await client.query(`SELECT corrected_quantity::text,corrected_cost_basis_minor::text
      FROM investment_opening_corrections WHERE opening_id=$1 ORDER BY correction_order DESC LIMIT 1`, [draft.openingId])).rows[0];
    const currentQuantity = latest?.corrected_quantity ?? opening.original_quantity;
    const currentCost = latest?.corrected_cost_basis_minor ?? opening.original_cost_basis_minor;
    if (decimalString(decimal(currentQuantity)) !== draft.expectedQuantity || currentCost !== draft.expectedCostBasisMinor)
      throw new InvestmentError("Posisi awal sudah berubah. Muat ulang lalu periksa nilainya.");
    if (draft.quantity === draft.expectedQuantity && draft.costBasisMinor === draft.expectedCostBasisMinor)
      throw new InvestmentError("Masukkan unit atau biaya perolehan yang berbeda.");
    const id = randomUUID();
    await client.query(`INSERT INTO investment_opening_corrections
      (id,opening_id,previous_quantity,corrected_quantity,previous_cost_basis_minor,corrected_cost_basis_minor,note,idempotency_key,request_hash)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id,draft.openingId,currentQuantity,draft.quantity,currentCost,draft.costBasisMinor,draft.note ?? null,key,hash]);
    const pos = await validateReplay(client, opening.portfolio_id, opening.instrument_id, pair.exponent);
    await assertPendingSellCapacity(client, opening.portfolio_id, opening.instrument_id, pos.quantity);
    return id;
  });
}
async function insertTrade(client: PoolClient, draft: TradeDraft, replacesId: string | null = null, chronologyOrder: string | null = null) {
  const pair = await activePair(client, draft.portfolioId, draft.instrumentId);
  const asset = (await client.query("SELECT currency_code FROM assets WHERE id=$1 AND is_active FOR SHARE", [draft.cashAssetId])).rows[0];
  if (!asset || asset.currency_code !== pair.currency) throw new InvestmentError("Aset kas harus aktif dan memiliki mata uang yang sama.");
  const { gross, fee } = tradeCash(draft.kind, draft.quantity, draft.unitPrice, draft.feeMinor, pair.exponent, draft.grossMinor);
  const id = randomUUID();
  await client.query(`INSERT INTO investment_transactions (id,portfolio_id,instrument_id,currency_code,cash_asset_id,kind,quantity,unit_price,gross_minor,occurred_at,note,replaces_id,chronology_order)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [id, draft.portfolioId, draft.instrumentId, pair.currency, draft.cashAssetId,
    draft.kind, draft.quantity, draft.unitPrice, gross.toString(), draft.occurredAt, draft.note ?? null, replacesId, chronologyOrder]);
  await client.query(`INSERT INTO ledger_movements (id,investment_transaction_id,asset_id,currency_code,component,amount_minor)
    VALUES ($1,$2,$3,$4,'investment_principal',$5)`, [randomUUID(), id, draft.cashAssetId, pair.currency, (draft.kind === "buy" ? -gross : gross).toString()]);
  if (fee) {
    const feeId = randomUUID();
    await client.query("INSERT INTO investment_trade_fees (id,transaction_id,amount_minor) VALUES ($1,$2,$3)", [feeId, id, fee.toString()]);
    await client.query(`INSERT INTO ledger_movements (id,investment_transaction_id,investment_fee_id,asset_id,currency_code,component,amount_minor)
      VALUES ($1,$2,$3,$4,$5,'investment_fee',$6)`, [randomUUID(), id, feeId, draft.cashAssetId, pair.currency, (-fee).toString()]);
  }
  const pos = await validateReplay(client, draft.portfolioId, draft.instrumentId, pair.exponent);
  await assertPendingSellCapacity(client, draft.portfolioId, draft.instrumentId, pos.quantity);
  return id;
}
export async function postInvestmentTrade(raw: TradeDraft, key: string) {
  const draft = tradeDraft(raw);
  return idempotent("trade", key, draft, (client) => insertTrade(client, draft));
}
async function reverseTrade(client: PoolClient, id: string, status: "voided" | "superseded") {
  const original = (await client.query(`SELECT t.*,COALESCE(t.chronology_order,t.event_order)::text AS replay_order,c.minor_unit_exponent AS exponent
    FROM investment_transactions t JOIN currencies c ON c.code=t.currency_code WHERE t.id=$1 FOR UPDATE OF t`, [id])).rows[0];
  if (!original || original.status !== "posted") throw new InvestmentError("Transaksi investasi ini sudah tidak aktif.");
  const movements = await client.query("SELECT id,asset_id,currency_code,amount_minor::text FROM ledger_movements WHERE investment_transaction_id=$1 AND component<>'reversal'", [id]);
  if (movements.rowCount) {
    for (const movement of movements.rows) await client.query(`INSERT INTO ledger_movements (id,investment_transaction_id,asset_id,currency_code,component,amount_minor,reverses_movement_id)
      VALUES ($1,$2,$3,$4,'reversal',$5,$6)`, [randomUUID(), id, movement.asset_id, movement.currency_code, (-BigInt(movement.amount_minor)).toString(), movement.id]);
  } else {
    const pendingOrder = (await client.query("SELECT id FROM investment_pending_orders WHERE settled_transaction_id=$1 FOR SHARE", [id])).rows[0];
    if (!pendingOrder) throw new InvestmentError("Ledger investasi tidak lengkap.");
    const pendingMovements = await client.query("SELECT id,asset_id,currency_code,amount_minor::text FROM ledger_movements WHERE investment_pending_order_id=$1 AND component<>'reversal'", [pendingOrder.id]);
    if (!pendingMovements.rowCount) throw new InvestmentError("Ledger investasi tidak lengkap.");
    for (const movement of pendingMovements.rows) await client.query(`INSERT INTO ledger_movements (id,investment_pending_order_id,asset_id,currency_code,component,amount_minor,reverses_movement_id)
      VALUES ($1,$2,$3,$4,'reversal',$5,$6)`, [randomUUID(), pendingOrder.id, movement.asset_id, movement.currency_code, (-BigInt(movement.amount_minor)).toString(), movement.id]);
  }
  await client.query("UPDATE investment_transactions SET status=$2,voided_at=now() WHERE id=$1", [id, status]);
  return original;
}
export async function replaceInvestmentTrade(id: string, raw: TradeDraft, key: string) {
  uuid(id); const draft = tradeDraft(raw);
  return idempotent("replace", key, { id, draft }, async (client) => {
    const old = await reverseTrade(client, id, "superseded");
    const replacement = await insertTrade(client, draft, id, old.replay_order);
    // Also replay the original pair if the replacement moves to another position.
    const oldPos = await validateReplay(client, old.portfolio_id, old.instrument_id, old.exponent);
    await assertPendingSellCapacity(client, old.portfolio_id, old.instrument_id, oldPos.quantity);
    return replacement;
  });
}
export async function voidInvestmentTrade(id: string, key: string) {
  uuid(id);
  return idempotent("void", key, { id }, async (client) => {
    const old = await reverseTrade(client, id, "voided");
    const pos = await validateReplay(client, old.portfolio_id, old.instrument_id, old.exponent);
    await assertPendingSellCapacity(client, old.portfolio_id, old.instrument_id, pos.quantity);
    return id;
  });
}
async function maybeUpdateManualPriceOnSettle(client: PoolClient, instrumentId: string, currency: string, unitPrice: string, settledAt: string) {
  const latest = (await client.query(`SELECT as_of,inserted_at FROM investment_price_points WHERE instrument_id=$1 AND as_of<=now()
    ORDER BY as_of DESC,(source_type='manual') DESC,inserted_at DESC,id DESC LIMIT 1`, [instrumentId])).rows[0];
  if (!latest || settledAt >= latest.as_of.toISOString()) {
    if (latest && settledAt === latest.as_of.toISOString()) {
      await client.query(`INSERT INTO investment_price_points (id,instrument_id,currency_code,price,as_of,source_type,inserted_at)
        VALUES ($1,$2,$3,$4,$5,'manual',GREATEST(clock_timestamp(),$6::timestamptz + interval '1 microsecond'))`,
        [randomUUID(), instrumentId, currency, unitPrice, settledAt, latest.inserted_at]);
    } else {
      await insertPrice(client, instrumentId, currency, unitPrice, settledAt, null);
    }
  }
}
export async function createPendingInvestmentOrder(raw: PendingOrderDraft, key: string) {
  const draft = pendingOrderDraft(raw);
  if (draft.kind === "buy") {
    const totalOutflow = storedMoney(draft.grossMinor, false) + storedMoney(draft.feeMinor);
    if (totalOutflow > 2n ** 63n - 1n) throw new InvestmentError("Jumlah uang di luar batas.");
    return idempotent("pending_create", key, draft, async (client) => {
      const pair = await activePair(client, draft.portfolioId, draft.instrumentId);
      const asset = (await client.query("SELECT currency_code FROM assets WHERE id=$1 AND is_active FOR SHARE", [draft.cashAssetId])).rows[0];
      if (!asset || asset.currency_code !== pair.currency) throw new InvestmentError("Aset kas harus aktif dan memiliki mata uang yang sama.");
      const id = randomUUID();
      await client.query(`INSERT INTO investment_pending_orders (id,portfolio_id,instrument_id,currency_code,cash_asset_id,kind,status,gross_minor,fee_minor,ordered_at,note)
        VALUES ($1,$2,$3,$4,$5,'buy','pending',$6,$7,$8,$9)`, [id, draft.portfolioId, draft.instrumentId, pair.currency, draft.cashAssetId,
        draft.grossMinor, draft.feeMinor, draft.orderedAt, draft.note ?? null]);
      await client.query(`INSERT INTO ledger_movements (id,investment_pending_order_id,asset_id,currency_code,component,amount_minor)
        VALUES ($1,$2,$3,$4,'investment_pending',$5)`, [randomUUID(), id, draft.cashAssetId, pair.currency, (-totalOutflow).toString()]);
      return id;
    });
  }
  return idempotent("pending_create", key, draft, async (client) => {
    const pair = await activePair(client, draft.portfolioId, draft.instrumentId);
    const asset = (await client.query("SELECT currency_code FROM assets WHERE id=$1 AND is_active FOR SHARE", [draft.cashAssetId])).rows[0];
    if (!asset || asset.currency_code !== pair.currency) throw new InvestmentError("Aset kas harus aktif dan memiliki mata uang yang sama.");
    const position = await validateReplay(client, draft.portfolioId, draft.instrumentId, pair.exponent);
    const held = decimal(position.quantity, true);
    const reserved = await pendingSellReserved(client, draft.portfolioId, draft.instrumentId);
    const available = held > reserved ? held - reserved : 0n;
    if (decimal(draft.quantity) > available) {
      throw new InvestmentError(`Unit tidak mencukupi untuk order jual tertunda. Tersedia ${decimalString(available)} unit.`);
    }
    const id = randomUUID();
    await client.query(`INSERT INTO investment_pending_orders (id,portfolio_id,instrument_id,currency_code,cash_asset_id,kind,status,quantity,fee_minor,ordered_at,note)
      VALUES ($1,$2,$3,$4,$5,'sell','pending',$6,$7,$8,$9)`, [id, draft.portfolioId, draft.instrumentId, pair.currency, draft.cashAssetId,
      draft.quantity, draft.feeMinor, draft.orderedAt, draft.note ?? null]);
    return id;
  });
}
export async function settlePendingInvestmentOrder(raw: PendingOrderSettleDraft, key: string) {
  const draft = pendingOrderSettleDraft(raw);
  return idempotent("pending_settle", key, draft, async (client) => {
    const order = (await client.query(`SELECT o.*,o.gross_minor::text AS gross_text,o.quantity::text AS qty_text,o.fee_minor::text AS fee_text,c.minor_unit_exponent AS exponent
      FROM investment_pending_orders o JOIN currencies c ON c.code=o.currency_code WHERE o.id=$1 FOR UPDATE OF o`, [draft.orderId])).rows[0];
    if (!order || order.status !== "pending") throw new InvestmentError("Order tertunda ini sudah tidak aktif.");
    await activePair(client, order.portfolio_id, order.instrument_id);
    if (order.kind === "buy") {
      if (order.gross_text === null) throw new InvestmentError("Nominal pokok order beli tidak valid.");
      if (draft.feeMinor !== undefined && draft.feeMinor !== order.fee_text) {
        throw new InvestmentError("Biaya transaksi order beli sudah terkunci saat order dibuat.");
      }
      if (!draft.quantity && !draft.unitPrice) {
        throw new InvestmentError("Masukkan jumlah unit atau harga per unit (NAB) untuk finalisasi.");
      }
      let quantity: string;
      let unitPrice: string;
      if (draft.quantity && draft.unitPrice) {
        tradeCash("buy", draft.quantity, draft.unitPrice, order.fee_text, order.exponent, order.gross_text);
        quantity = draft.quantity;
        unitPrice = draft.unitPrice;
      } else if (draft.unitPrice) {
        unitPrice = draft.unitPrice;
        quantity = unitsFromGross(order.gross_text, unitPrice, order.exponent);
      } else {
        quantity = draft.quantity!;
        unitPrice = unitPriceFromGross(order.gross_text, quantity, order.exponent);
      }
      const txId = randomUUID();
      await client.query(`INSERT INTO investment_transactions (id,portfolio_id,instrument_id,currency_code,cash_asset_id,kind,quantity,unit_price,gross_minor,occurred_at,note)
        VALUES ($1,$2,$3,$4,$5,'buy',$6,$7,$8,$9,$10)`, [txId, order.portfolio_id, order.instrument_id, order.currency_code, order.cash_asset_id,
        quantity, unitPrice, order.gross_text, draft.settledAt, order.note ?? null]);
      if (BigInt(order.fee_text) > 0n) {
        await client.query("INSERT INTO investment_trade_fees (id,transaction_id,amount_minor) VALUES ($1,$2,$3)", [randomUUID(), txId, order.fee_text]);
      }
      await client.query("UPDATE investment_pending_orders SET status='settled',settled_at=$2,settled_transaction_id=$3 WHERE id=$1", [order.id, draft.settledAt, txId]);
      const pos = await validateReplay(client, order.portfolio_id, order.instrument_id, order.exponent);
      await assertPendingSellCapacity(client, order.portfolio_id, order.instrument_id, pos.quantity);
      if (draft.updateMarketPrice) await maybeUpdateManualPriceOnSettle(client, order.instrument_id, order.currency_code, unitPrice, draft.settledAt);
      return txId;
    }
    if (order.qty_text === null) throw new InvestmentError("Jumlah unit order jual tidak valid.");
    const asset = (await client.query("SELECT currency_code FROM assets WHERE id=$1 AND is_active FOR SHARE", [order.cash_asset_id])).rows[0];
    if (!asset || asset.currency_code !== order.currency_code) throw new InvestmentError("Aset kas tujuan harus aktif dan memiliki mata uang yang sama.");
    if (!draft.grossMinor && !draft.unitPrice) {
      throw new InvestmentError("Masukkan nominal cair final atau harga per unit (NAB) untuk finalisasi.");
    }
    const quantity = decimalString(decimal(order.qty_text));
    const feeText = draft.feeMinor ?? order.fee_text;
    let unitPrice: string;
    let gross: bigint;
    let fee: bigint;
    if (draft.grossMinor && draft.unitPrice) {
      ({ gross, fee } = tradeCash("sell", quantity, draft.unitPrice, feeText, order.exponent, draft.grossMinor));
      unitPrice = draft.unitPrice;
    } else if (draft.grossMinor) {
      unitPrice = unitPriceFromGross(draft.grossMinor, quantity, order.exponent);
      ({ gross, fee } = tradeCash("sell", quantity, unitPrice, feeText, order.exponent, draft.grossMinor));
    } else {
      unitPrice = draft.unitPrice!;
      ({ gross, fee } = tradeCash("sell", quantity, unitPrice, feeText, order.exponent));
    }
    const txId = randomUUID();
    await client.query(`INSERT INTO investment_transactions (id,portfolio_id,instrument_id,currency_code,cash_asset_id,kind,quantity,unit_price,gross_minor,occurred_at,note)
      VALUES ($1,$2,$3,$4,$5,'sell',$6,$7,$8,$9,$10)`, [txId, order.portfolio_id, order.instrument_id, order.currency_code, order.cash_asset_id,
      quantity, unitPrice, gross.toString(), draft.settledAt, order.note ?? null]);
    await client.query(`INSERT INTO ledger_movements (id,investment_transaction_id,asset_id,currency_code,component,amount_minor)
      VALUES ($1,$2,$3,$4,'investment_principal',$5)`, [randomUUID(), txId, order.cash_asset_id, order.currency_code, gross.toString()]);
    if (fee > 0n) {
      const feeId = randomUUID();
      await client.query("INSERT INTO investment_trade_fees (id,transaction_id,amount_minor) VALUES ($1,$2,$3)", [feeId, txId, fee.toString()]);
      await client.query(`INSERT INTO ledger_movements (id,investment_transaction_id,investment_fee_id,asset_id,currency_code,component,amount_minor)
        VALUES ($1,$2,$3,$4,$5,'investment_fee',$6)`, [randomUUID(), txId, feeId, order.cash_asset_id, order.currency_code, (-fee).toString()]);
    }
    await client.query("UPDATE investment_pending_orders SET status='settled',settled_at=$2,settled_transaction_id=$3 WHERE id=$1", [order.id, draft.settledAt, txId]);
    const pos = await validateReplay(client, order.portfolio_id, order.instrument_id, order.exponent);
    await assertPendingSellCapacity(client, order.portfolio_id, order.instrument_id, pos.quantity);
    if (draft.updateMarketPrice) await maybeUpdateManualPriceOnSettle(client, order.instrument_id, order.currency_code, unitPrice, draft.settledAt);
    return txId;
  });
}
export async function cancelPendingInvestmentOrder(orderId: string, key: string) {
  const id = uuid(orderId);
  return idempotent("pending_cancel", key, { orderId: id }, async (client) => {
    const order = (await client.query("SELECT * FROM investment_pending_orders WHERE id=$1 FOR UPDATE", [id])).rows[0];
    if (!order || order.status !== "pending") throw new InvestmentError("Order tertunda ini sudah tidak aktif.");
    if (order.kind === "buy") {
      const movements = await client.query("SELECT id,asset_id,currency_code,amount_minor::text FROM ledger_movements WHERE investment_pending_order_id=$1 AND component<>'reversal'", [id]);
      if (!movements.rowCount) throw new InvestmentError("Ledger order tertunda tidak lengkap.");
      for (const movement of movements.rows) {
        await client.query(`INSERT INTO ledger_movements (id,investment_pending_order_id,asset_id,currency_code,component,amount_minor,reverses_movement_id)
          VALUES ($1,$2,$3,$4,'reversal',$5,$6)`, [randomUUID(), id, movement.asset_id, movement.currency_code, (-BigInt(movement.amount_minor)).toString(), movement.id]);
      }
    }
    await client.query("UPDATE investment_pending_orders SET status='cancelled',cancelled_at=now() WHERE id=$1", [id]);
    return id;
  });
}
function priceDraft(raw: { instrumentId: string; price: string; asOf: string }, provider?: { id: string; currency: string }) {
  const draft = { instrumentId: uuid(raw.instrumentId), price: decimalString(decimal(raw.price)), asOf: timestamp(raw.asOf),
    sourceId: provider ? name(provider.id) : null, currency: provider ? text(provider.currency, 3) : null };
  if (draft.asOf > new Date().toISOString()) throw new InvestmentError("Harga saat ini tidak boleh berasal dari masa depan.");
  return draft;
}
async function insertPriceDraft(client: PoolClient, draft: ReturnType<typeof priceDraft>): Promise<string> {
  const instrument = (await client.query("SELECT currency_code FROM investment_instruments WHERE id=$1 AND is_active FOR SHARE", [draft.instrumentId])).rows[0];
  if (!instrument || (draft.currency && instrument.currency_code !== draft.currency)) throw new InvestmentError("Instrumen atau mata uang harga tidak valid.");
  return insertPrice(client, draft.instrumentId, instrument.currency_code, draft.price, draft.asOf, draft.sourceId);
}
export async function saveMarketPrice(raw: { instrumentId: string; price: string; asOf: string }, key: string, provider?: { id: string; currency: string }) {
  const draft = priceDraft(raw, provider);
  return idempotent("price", key, draft, (client) => insertPriceDraft(client, draft));
}
async function fetchValidatedQuote(provider: NonNullable<ReturnType<typeof configuredPriceProvider>>, instrument: Instrument) {
  const quote = await provider.fetchQuote(instrument);
  const validSource = provider.id === "composite"
    ? quote.sourceId !== "composite" && isRegisteredPriceProvider(quote.sourceId)
    : quote.sourceId === provider.id;
  if (quote.instrumentId !== instrument.id || !validSource) throw new InvestmentError("Referensi harga tidak sesuai.");
  return quote;
}
export async function refreshMarketPrice(instrumentId: string, key: string) {
  await requireOwnerSession(); uuid(instrumentId); uuid(key);
  const provider = configuredPriceProvider();
  if (!provider) throw new InvestmentError("Penyedia harga otomatis belum dikonfigurasi. Gunakan harga manual.");
  const instrument = (await investmentSnapshot()).instruments.find((i) => i.id === instrumentId && i.isActive);
  if (!instrument) throw new InvestmentError("Instrumen tidak aktif.");
  const quote = await fetchValidatedQuote(provider, instrument);
  return saveMarketPrice({ instrumentId, price: quote.price, asOf: quote.asOf }, key, { id: quote.sourceId, currency: quote.currency });
}

export type ScheduledRefreshResult = { updated: number; skipped: number; failed: { instrumentId: string; name: string; reason: string }[] };
/** UUID deterministik dari kuotasi: kuotasi identik (cron dikirim ulang, akhir pekan) tidak membuat harga ganda. */
function scheduledPriceKey(instrumentId: string, sourceId: string, asOf: string, price: string): string {
  const h = createHash("sha256").update(`scheduled-price:${instrumentId}:${sourceId}:${asOf}:${price}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/**
 * Dipanggil cron terjadwal (tanpa sesi passkey). Diverifikasi ulang terhadap CRON_SECRET; hanya menambah titik harga,
 * tidak menyentuh ledger. Satu instrumen gagal tidak menggagalkan batch.
 */
export async function refreshAllMarketPrices(cronToken: string): Promise<ScheduledRefreshResult> {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret || typeof cronToken !== "string" || !equalSecret(cronToken, secret)) throw new InvestmentError("Tidak berwenang.");
  const provider = configuredPriceProvider();
  if (!provider) throw new InvestmentError("Penyedia harga otomatis belum dikonfigurasi.");
  const rows = (await inDatabaseTransaction(async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    return client.query(`SELECT i.id,i.display_name,i.symbol,i.market,i.instrument_type_id,t.display_name AS type_name,i.currency_code,
      c.minor_unit_exponent AS exponent,i.price_symbol FROM investment_instruments i
      JOIN investment_instrument_types t ON t.id=i.instrument_type_id JOIN currencies c ON c.code=i.currency_code
      WHERE i.is_active AND btrim(COALESCE(i.price_symbol,''))<>'' ORDER BY i.created_at,i.id`);
  })).rows;
  const instruments: Instrument[] = rows.map((r) => ({ id: r.id, displayName: r.display_name, symbol: r.symbol, market: r.market,
    typeId: r.instrument_type_id, typeName: r.type_name, currency: r.currency_code, exponent: r.exponent, priceSymbol: r.price_symbol, isActive: true }));
  const result: ScheduledRefreshResult = { updated: 0, skipped: 0, failed: [] };
  let next = 0;
  async function worker() {
    while (next < instruments.length) {
      const instrument = instruments[next++];
      try {
        const quote = await fetchValidatedQuote(provider!, instrument);
        const draft = priceDraft({ instrumentId: instrument.id, price: quote.price, asOf: quote.asOf }, { id: quote.sourceId, currency: quote.currency });
        const key = scheduledPriceKey(instrument.id, quote.sourceId, draft.asOf, draft.price);
        const outcome = await postingTransaction((client) => idempotentIn(client, "price", key, requestHash("price", draft), (c) => insertPriceDraft(c, draft)));
        if (outcome.created) result.updated++; else result.skipped++;
      } catch (error) {
        result.failed.push({ instrumentId: instrument.id, name: instrument.displayName,
          reason: error instanceof InvestmentError ? error.message : "Kesalahan tak terduga saat memperbarui harga." });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, instruments.length) }, worker));
  return result;
}

export async function restoreInvestment(kind: "portfolio" | "instrument", id: string) {
  if (!["portfolio", "instrument"].includes(kind)) throw new InvestmentError("Jenis tidak valid.");
  uuid(id);
  return locked(async (client) => {
    const table = kind === "portfolio" ? "investment_portfolios" : "investment_instruments";
    if (!(await client.query(`UPDATE ${table} SET is_active=true WHERE id=$1 RETURNING id`, [id])).rowCount) throw new InvestmentError("Data tidak ditemukan.");
    return id;
  });
}
export async function deleteInvestment(kind: "portfolio" | "instrument", id: string) {
  if (!["portfolio", "instrument"].includes(kind)) throw new InvestmentError("Jenis tidak valid.");
  uuid(id);
  return locked(async (client) => {
    await deleteUnused(client, kind === "portfolio" ? "investment_portfolios" : "investment_instruments", id, false);
    return id;
  });
}

/** Correct a manual quote by appending at its original timestamp; never rewrite history. */
export async function correctManualPrice(originalId: string, rawPrice: string, key: string) {
  const payload = { originalId: uuid(originalId), price: decimalString(decimal(rawPrice)) };
  return idempotent("price", key, payload, async (client) => {
    const original = (await client.query("SELECT * FROM investment_price_points WHERE id=$1", [payload.originalId])).rows[0];
    if (!original || original.source_type !== "manual") throw new InvestmentError("Hanya harga manual yang dapat dikoreksi.");
    const latest = (await client.query(`SELECT id FROM investment_price_points WHERE instrument_id=$1 AND as_of=$2
      ORDER BY (source_type='manual') DESC,inserted_at DESC,id DESC LIMIT 1`, [original.instrument_id, original.as_of])).rows[0];
    if (latest.id !== original.id) throw new InvestmentError("Harga ini sudah digantikan. Koreksi versi terakhir pada waktu yang sama.");
    if (!(await client.query("SELECT id FROM investment_instruments WHERE id=$1 AND is_active FOR SHARE", [original.instrument_id])).rowCount) throw new InvestmentError("Pulihkan instrumen dahulu sebelum mengoreksi harga.");
    // now() is transaction-start time. Explicit ordering beyond the original also
    // handles a prior import or two corrections within one PostgreSQL timestamp.
    const id = randomUUID();
    await client.query(`INSERT INTO investment_price_points (id,instrument_id,currency_code,price,as_of,source_type,inserted_at)
      VALUES ($1,$2,$3,$4,$5,'manual',GREATEST(clock_timestamp(),$6::timestamptz + interval '1 microsecond'))`,
      [id, original.instrument_id, original.currency_code, payload.price, original.as_of, original.inserted_at]);
    return id;
  });
}
