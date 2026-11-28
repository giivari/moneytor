import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./math" && context.parentURL?.endsWith("trade-form.ts")) {
      return next(new URL("./math.ts", context.parentURL).href, context);
    }
    return next(specifier, context);
  },
});
const tf = await import("../src/lib/investments/trade-form.ts");
hooks.deregister();

const fundInst = { typeId: tf.BUILTIN_FUND_TYPE_ID, typeName: "Reksa dana", priceSymbol: "reksadana:RD1669" };
const customFundInst = { typeId: "99999999-0000-4000-8000-000000000001", typeName: "Reksa Dana Pasar Uang", priceSymbol: null };
const stockInst = { typeId: "70000000-0000-4000-8000-000000000001", typeName: "Saham", priceSymbol: "yahoo:BBCA.JK" };

test("auto-defaults: Reksa dana defaults to Nominal + Pending on buy; non-fund defaults to Unit + Settled", () => {
  assert.equal(tf.isMutualFundInstrument(fundInst), true);
  assert.equal(tf.isMutualFundInstrument(customFundInst), true);
  assert.equal(tf.isMutualFundInstrument(stockInst), false);

  assert.equal(tf.defaultTradeInputMode(fundInst), "gross");
  assert.equal(tf.defaultTradeInputMode(stockInst), "unit");
  assert.equal(tf.defaultTradeInputMode(fundInst, true), "unit");

  assert.equal(tf.defaultTradeSettlement("buy", fundInst), "pending");
  assert.equal(tf.defaultTradeSettlement("sell", fundInst), "pending");
  assert.equal(tf.defaultTradeSettlement("buy", stockInst), "settled");
  assert.equal(tf.defaultTradeSettlement("sell", stockInst), "settled");
  assert.equal(tf.defaultTradeSettlement("buy", fundInst, true), "settled");
  assert.equal(tf.defaultTradeSettlement("sell", fundInst, true), "settled");
});

test("exact bigint unit derivation and settle calculation (unit only, price only, both)", () => {
  assert.equal(tf.deriveUnitsForGross("1000000", "1507,5", 0), "663.349917081260364842");
  assert.equal(tf.deriveUnitsForGross("1000000", "0", 0), null);

  // Unit only -> derives NAB/unitPrice
  const byQty = tf.resolveSettleCalculation({
    grossMinor: "1000000", feeMinor: "0", exponent: 0, quantityRaw: "663,3499", unitPriceRaw: "",
  });
  assert.equal(byQty.derivedField, "unitPrice");
  assert.equal(byQty.unitPrice, "1507.500038818125999567");
  assert.deepEqual(byQty.payload, { quantity: "663.3499" });

  // NAB only -> derives units
  const byPrice = tf.resolveSettleCalculation({
    grossMinor: "1000000", feeMinor: "2500", exponent: 0, quantityRaw: "", unitPriceRaw: "1507.5",
  });
  assert.equal(byPrice.derivedField, "quantity");
  assert.equal(byPrice.quantity, "663.349917081260364842");
  assert.deepEqual(byPrice.payload, { unitPrice: "1507.5" });

  // Both filled (receipt values with minor rounding) -> preserves both
  const byBoth = tf.resolveSettleCalculation({
    grossMinor: "100000", feeMinor: "0", exponent: 0, quantityRaw: "66.3512", unitPriceRaw: "1507.13",
  });
  assert.equal(byBoth.derivedField, null);
  assert.deepEqual(byBoth.payload, { quantity: "66.3512", unitPrice: "1507.13" });

  // Reject empty or wildly mismatched both
  assert.throws(() => tf.resolveSettleCalculation({
    grossMinor: "100000", feeMinor: "0", exponent: 0, quantityRaw: "", unitPriceRaw: "",
  }), /Masukkan/);
  assert.throws(() => tf.resolveSettleCalculation({
    grossMinor: "100000", feeMinor: "0", exponent: 0, quantityRaw: "10", unitPriceRaw: "5000",
  }), /menyimpang/);
});

test("nabDateToIso caps at now on Jakarta today, stays >= T00:00:00Z, and rejects future dates", () => {
  const afternoonWib = new Date("2026-11-28T10:00:00.000Z"); // 17:00 WIB
  assert.equal(tf.nabDateToIso("2026-11-28", afternoonWib), "2026-11-28T05:00:00.000Z");
  assert.ok(tf.nabDateToIso("2026-11-28", afternoonWib) >= "2026-11-28T00:00:00.000Z");

  const morningWib = new Date("2026-11-28T02:00:00.000Z"); // 09:00 WIB (< 12:00 WIB)
  assert.equal(tf.nabDateToIso("2026-11-28", morningWib), "2026-11-28T02:00:00.000Z");

  assert.throws(() => tf.nabDateToIso("2026-11-29", afternoonWib), /masa depan/);
  assert.throws(() => tf.nabDateToIso("bad-date", afternoonWib), /tidak valid/);
});

test("priceSource labels and pending cash preview", () => {
  assert.equal(tf.priceSourceShortLabel({ sourceType: "manual" }), "manual");
  assert.equal(tf.priceSourceShortLabel({ sourceType: "provider" }), "otomatis");
  assert.equal(tf.priceSourceDetailLabel({ sourceType: "manual", sourceId: null }), "Manual");
  assert.equal(tf.priceSourceDetailLabel({ sourceType: "provider", sourceId: "reksadana" }), "Otomatis (reksadana)");
  assert.deepEqual(tf.pendingCashPreview("1000000", "2500"), { gross: 1000000n, fee: 2500n, cash: 1002500n });
});

test("resolveSellSettleCalculation handles gross only, NAB only, both, fees, and rejects invalid inputs", () => {
  const byGross = tf.resolveSellSettleCalculation({
    quantity: "60", feeMinor: "2000", exponent: 0, grossMinor: "72000", unitPriceRaw: "",
  });
  assert.equal(byGross.derivedField, "unitPrice");
  assert.equal(byGross.unitPrice, "1200");
  assert.equal(byGross.netCashMinor, "70000");
  assert.deepEqual(byGross.payload, { grossMinor: "72000", feeMinor: "2000" });

  const byPrice = tf.resolveSellSettleCalculation({
    quantity: "20", feeMinor: "0", exponent: 0, unitPriceRaw: "1300",
  });
  assert.equal(byPrice.derivedField, "grossMinor");
  assert.equal(byPrice.grossMinor, "26000");
  assert.equal(byPrice.netCashMinor, "26000");
  assert.deepEqual(byPrice.payload, { unitPrice: "1300", feeMinor: "0" });

  const byBoth = tf.resolveSellSettleCalculation({
    quantity: "66.3512", feeMinor: "1000", exponent: 0, grossMinor: "100000", unitPriceRaw: "1507.13",
  });
  assert.equal(byBoth.derivedField, null);
  assert.equal(byBoth.netCashMinor, "99000");
  assert.deepEqual(byBoth.payload, { grossMinor: "100000", unitPrice: "1507.13", feeMinor: "1000" });

  assert.throws(() => tf.resolveSellSettleCalculation({
    quantity: "10", feeMinor: "0", exponent: 0, unitPriceRaw: "",
  }), /Masukkan/);
  assert.throws(() => tf.resolveSellSettleCalculation({
    quantity: "10", feeMinor: "20000", exponent: 0, grossMinor: "10000", unitPriceRaw: "",
  }), /melebihi/);
  assert.throws(() => tf.resolveSellSettleCalculation({
    quantity: "10", feeMinor: "0", exponent: 0, grossMinor: "50000", unitPriceRaw: "1000",
  }), /menyimpang/);
});
