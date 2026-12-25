import test from "node:test";
import assert from "node:assert/strict";
import { ActivitySearchError, parseActivitySearch, searchAmountMinor, searchProblem } from "../src/lib/finance/activity-search.ts";

test("rupiah amounts read the same with or without separators and Rp", () => {
  for (const raw of ["23000", "23.000", "23,000", "Rp23.000", "rp23000", "−Rp23.000", "+Rp23.000", "23.000,00"]) assert.equal(searchAmountMinor(raw, 0), "23000", raw);
  assert.equal(searchAmountMinor("1.250.000", 0), "1250000");
  for (const raw of ["23.00.0", "23,5", "12.50", "A07", "2.3000", ".", "", "Rp"]) assert.equal(searchAmountMinor(raw, 0), null, raw);
});

test("amounts follow the exponent of the currency", () => {
  for (const [raw, minor] of [["12,50", "1250"], ["12.50", "1250"], ["12,5", "1250"], ["12", "1200"], ["1.250,50", "125050"], ["1,250.50", "125050"], ["1.250", "125000"], ["1,250", "125000"], ["0,05", "5"]])
    assert.equal(searchAmountMinor(raw, 2), minor, raw);
  assert.equal(searchAmountMinor("12,5055", 2), null);
  assert.equal(searchAmountMinor("1,250", 3), "1250");
  assert.equal(searchAmountMinor("1.250", 3), "1250000");
  assert.equal(searchAmountMinor("9223372036854775807", 0), "9223372036854775807");
  assert.equal(searchAmountMinor("9223372036854775808", 0), null);
});

test("a separate Rp only marks the amount after it, and every word stays searchable as text", () => {
  const words = (raw) => parseActivitySearch(raw).map((word) => word.text);
  assert.deepEqual(words("Rp 23.000"), ["23.000"]);
  assert.deepEqual(words("  kopi   rp. 23.000 "), ["kopi", "23.000"]);
  assert.deepEqual(words("rp"), ["rp"]);
  assert.deepEqual(words("Rp kopi"), ["Rp", "kopi"]);
  assert.deepEqual(words("A07"), ["A07"]);
  assert.equal(parseActivitySearch("23")[0].amounts[0], "23");
  assert.ok(parseActivitySearch("A07")[0].amounts.every((amount) => amount === null));
  assert.deepEqual(words("100%_\u0000'\"\n--"), ["100%_", "'\"", "--"]);
});

test("length and word limits are explained in Indonesian", () => {
  assert.match(searchProblem(" a "), /minimal 2/);
  assert.match(searchProblem("a".repeat(81)), /maksimal 80/);
  assert.match(searchProblem("a b c d e f"), /maksimal 5 kata/);
  assert.equal(searchProblem("a b c d Rp 23.000"), null);
  assert.throws(() => parseActivitySearch("a"), ActivitySearchError);
});
