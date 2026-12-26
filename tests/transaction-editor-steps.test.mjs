// The transaction editor is one screen; what it saves is unchanged from the three-step version.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";

registerHooks({
  resolve(specifier, context, next) {
    const url = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}`, import.meta.url)
      : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (url && !/\.[a-z]+$/i.test(url.pathname)) {
      const file = new URL(`${url.href}.ts`);
      if (fs.existsSync(file)) return next(file.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!/\.ts$/.test(url)) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(fs.readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText };
  },
});

const { buildEditorDraft, safeOccurredAtIso } = await import("../src/lib/domain/transaction-preset.ts");
const { inputToMinor } = await import("../src/lib/finance/format.ts");
const { groupAmount, pastedAmount, ungroupAmount } = await import("../src/components/transactions/editor/amount-text.ts");
const { dayBefore, describeEntryDate, onDay } = await import("../src/components/transactions/editor/entry-date.ts");
const { categoryTree, frequentCategories, quickCategories, searchCategories, similarCategory } = await import("../src/components/transactions/editor/category-search.ts");
const { CATEGORY_ALIASES } = await import("../src/lib/domain/category-aliases.ts");
const { computeBalanceAfter } = await import("../src/components/transactions/editor/payload-builders.ts");

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const editor = read("src/components/transactions/editor/transaction-editor.tsx");
const part = (name) => read(`src/components/transactions/editor/${name}`);

test("one screen: no steps, every kind reachable, and the extra fields open from their own button", () => {
  assert.doesNotMatch(editor, /step === \d|stepTitles|transaction-steps/);
  const kinds = part("kind-picker.tsx");
  for (const kind of ["expense", "income", "transfer", "borrow", "repay", "refund", "adjustment"]) assert.match(kinds, new RegExp(`"${kind}"`));
  for (const text of [/KindPicker/, /AmountField/, /AccountRow/, /CategoryCombobox/, /DateRow/, />Catatan</, /CreditInstallmentFields/, /TransferFeeFields/, /OptionalChargesEditor/, /SplitBillFields/, /Bunga pinjaman/, /Refund dari/, /Alasan/, /Arah/]) assert.match(editor, text);
  for (const label of ["Biaya transfer", "Biaya tambahan", "Bunga pinjaman", "Split bill"]) assert.ok(editor.includes(`label: "${label}", open:`), label);
  // Laptop: tombol di bawah form. Ponsel: di balik "Opsi lain".
  assert.equal(editor.match(/extraActions\.map\(/g).length, 2);
  assert.doesNotMatch(editor, /\+ Catatan/);
  assert.match(part("entry-rows.tsx"), /type="datetime-local"/);
});

test("dropdowns in the form use the shared arrow, never a text triangle", () => {
  for (const file of ["transaction-editor.tsx", "kind-picker.tsx", "entry-rows.tsx", "category-combobox.tsx"]) assert.doesNotMatch(part(file), /[▼▾⌄]/, file);
  assert.match(read("src/app/transaction-form.css"), /\.entry-row\[data-arrow="true"\] \{[^}]*background-image: var\(--select-arrow\)/);
});

test("Enter submits; Simpan & catat lagi is not the default button and starts with fresh idempotency keys", () => {
  assert.equal(editor.match(/type="submit"/g).length, 1);
  assert.match(editor, /<button type="button"[^>]*onClick=\{saveAndRepeat\}>Simpan &amp; catat lagi/);
  assert.match(editor, /afterBackLayer\(saveAndRepeat\); \}\}>Simpan &amp; catat lagi/);
  const done = editor.slice(editor.indexOf("function done("), editor.indexOf("const ready ="));
  assert.ok(done.indexOf("if (!again) return onClose()") < done.indexOf("replay.current = null"));
  assert.match(done, /splitReplay\.current = null/);
  for (const text of [/setAmount\(""\)/, /setCategoryId\(""\)/, /setNote\(""\)/, /setCharges\(\[\]\)/, /setFee\(""\)/, /setAccountId\(account\?\.id/]) assert.match(done, text);
  assert.doesNotMatch(done, /setOccurredAt|setKind/);
});

test("the category starts empty and must be chosen; an unfinished new category blocks saving", () => {
  assert.match(editor, /useState\(initial\?\.categoryId \?\? preset\?\.categoryId \?\? ""\)/);
  assert.match(editor, /value=\{categoryId \|\| \(withoutCategory \? NO_CATEGORY : ""\)\}/);
  assert.match(part("category-combobox.tsx"), /\(pane \? search : trigger\)\.current\?\.setCustomValidity\(value \? "" : "Pilih kategori dulu\."\)/);
  assert.match(part("category-create.tsx"), /setCustomValidity\("Selesaikan atau batalkan kategori baru dulu\."\)/);
});

test("closing a filled form asks first, and a failed save keeps the fields", () => {
  assert.match(editor, /Buang isian ini\?/);
  assert.match(editor, /const asksBeforeClosing = touched && !unmarked;/);
  assert.match(editor, /if \(!asksBeforeClosing\) return dialog\.current\?\.close\(\)/);
  assert.match(editor, /catch \(cause\) \{ setError\([^}]*\); \}\n\s*finally \{ finish\(\); \}/);
});

test("typed amounts: dots only decorate whole-number currencies and are never guessed", () => {
  assert.equal(groupAmount("1500000", 0), "1.500.000");
  assert.equal(groupAmount("150", 0), "150");
  assert.equal(groupAmount("12.50", 2), "12.50");
  assert.equal(groupAmount("1500000", 2), "1500000");
  assert.equal(ungroupAmount("45.0001", "45000", 0), "450001");
  assert.equal(ungroupAmount("45.00", "45000", 0), "4500");
  assert.equal(ungroupAmount("", "4", 0), "");
  assert.equal(ungroupAmount("45,5", "45", 0), "45,5");
  assert.equal(ungroupAmount("45.55", "45.5", 0), "45.55");
  assert.equal(ungroupAmount("12.50", "12.5", 2), "12.50");
  assert.equal(pastedAmount("Rp1.500.000,00"), "1500000");
  assert.equal(pastedAmount(" 45000 "), "45000");
  for (const text of ["45.5", "1.50.000", "12,5", "abc", "-5", ""]) assert.equal(pastedAmount(text), null, text);
  for (const raw of ["1", "45000", "27384000"]) assert.equal(inputToMinor(ungroupAmount(groupAmount(raw, 0), raw, 0), 0), raw);
});

test("dates: today, yesterday across a year boundary, and other days", () => {
  assert.equal(dayBefore("2027-01-01T08:00"), "2026-12-31");
  assert.equal(onDay("2026-12-25", "2026-12-26T14:30"), "2026-12-25T14:30");
  assert.equal(describeEntryDate("2026-12-26T14:30", "2026-12-26T20:00").title, "Hari ini");
  assert.equal(describeEntryDate("2026-12-25T14:30", "2026-12-26T00:01").title, "Kemarin");
  assert.match(describeEntryDate("2026-12-20T14:30", "2026-12-26T00:01").title, /^20 Des 2026$/);
  assert.deepEqual(describeEntryDate("2026-12-26T14:30", "2026-12-26T20:00").time, "14.30");
  assert.equal(describeEntryDate("", "2026-12-26T20:00"), null);
});

const pickerItems = [["makanan", "Makanan", null, "food"], ["kopi", "Kopi & jajan", "makanan", "food_snacks"], ["luar", "Makan di luar", "makanan", "food_dining"], ["pribadi", "Kebutuhan pribadi", null, "personal"], ["laundry", "Laundry", "pribadi", "personal_laundry"],
  ["transport", "Transport", null, "transport"], ["bbm", "BBM", "transport", "transport_fuel"], ["tol", "Tol & parkir", "transport", "transport_toll"], ["servis", "Servis kendaraan", "transport", "transport_service"], ["burung", "Burung kicau", null, null], ["yatim", "Anak hilang", "tidak-ada", null]]
  .map(([id, displayName, parentId, systemKey]) => ({ id, displayName, parentId, systemKey, appliesTo: "expense", isActive: true, isBuiltIn: Boolean(systemKey) }));
const use = (categoryId, note = null) => ({ categoryId, note });
const findIds = (query, history = []) => searchCategories(pickerItems, history, query).map(({ item }) => item.id);

test("categories are grouped under their main one, and the most used come first, at most six", () => {
  assert.deepEqual(categoryTree(pickerItems).map(({ item, children }) => [item.id, children.length]), [["makanan", 2], ["pribadi", 1], ["transport", 3], ["burung", 0], ["yatim", 0]]);
  const frequent = (history) => frequentCategories(pickerItems, history).map((item) => item.id);
  assert.deepEqual(frequent([]), []);
  assert.deepEqual(frequent(["bbm", "kopi", "hilang", "tol", "kopi"].map((id) => use(id))), ["kopi", "bbm", "tol"]);
  assert.equal(frequent(pickerItems.map((item) => use(item.id))).length, 6);
  // Kategori utama urut dari yang paling sering dipakai, isinya ikut dihitung; sisanya menurut urutan daftar.
  assert.deepEqual(categoryTree(pickerItems, ["bbm", "tol", "laundry"].map((id) => use(id))).map(({ item }) => item.id), ["transport", "pribadi", "makanan", "burung", "yatim"]);
});

test("the five quick boxes on a phone are the most used, filled up with common categories", () => {
  const items = [...pickerItems, ...[["belanja", "Belanja", "shopping"], ["komunikasi", "Komunikasi", "communication"]].map(([id, displayName, systemKey]) => ({ id, displayName, systemKey, parentId: null, appliesTo: "expense", isActive: true }))];
  const quick = (history, list = items) => quickCategories(list, history.map((id) => use(id))).map((item) => item.id);
  assert.deepEqual(quick([]), ["makanan", "transport", "belanja", "pribadi", "komunikasi"]);
  assert.deepEqual(quick(["bbm", "bbm", "makanan"]), ["bbm", "makanan", "transport", "belanja", "pribadi"]);
  assert.equal(quick(items.map((item) => item.id)).length, 5);
  assert.deepEqual(quick([], pickerItems.slice(9)), ["burung", "yatim"]);
});

test("category search: names, then other names, then old notes, and light typos", () => {
  for (const [query, first] of [["cuci baju", "laundry"], ["bensin", "bbm"], ["parkir", "tol"], ["LAUNDRY", "laundry"], ["beli bensin motor", "bbm"], ["burung", "burung"], ["kicau", "burung"], ["anak hil", "yatim"]]) assert.equal(findIds(query)[0], first, query);
  // Salah ketik: huruf hilang, tertukar, diganti, dan kata yang belum selesai.
  for (const [query, first] of [["laundri", "laundry"], ["luandry", "laundry"], ["bensni", "bbm"], ["prakir", "tol"], ["trasnport", "transport"], ["burng", "burung"], ["laundt", "laundry"]]) assert.equal(findIds(query)[0], first, query);
  assert.deepEqual(findIds("zzz"), []); assert.deepEqual(findIds("  "), []); assert.deepEqual(findIds("xyzw"), []);
  // Nama lebih dulu dari nama lain, lalu isi kategori utama yang cocok.
  assert.deepEqual(findIds("transport"), ["transport", "bbm", "tol", "servis"]);
  const history = [use("burung", "Makan burung dan parkir"), use("laundry", "Titip Bu Sri"), use("laundry", "Titip Bu Sri lama")];
  assert.deepEqual(findIds("parkir", history), ["tol", "burung"]);
  const found = searchCategories(pickerItems, history, "bu sri");
  assert.deepEqual(found.map(({ item, parentName, usedFor }) => [item.id, parentName, usedFor]), [["laundry", "Kebutuhan pribadi", "Titip Bu Sri"]]);
  assert.equal(searchCategories(pickerItems, history, "laundry")[0].usedFor, null);
  assert.equal(new Set(findIds("ma", history)).size, findIds("ma", history).length);
});

test("a new category is compared with the existing ones, not with notes", () => {
  const similar = (name) => similarCategory(pickerItems, name)?.id ?? null;
  for (const [name, id] of [["Laundri", "laundry"], ["Cuci baju", "laundry"], ["Bensin motor", "bbm"], ["burung", "burung"], ["Kopi kantor", "kopi"]]) assert.equal(similar(name), id, name);
  for (const name of ["", "La", "Zakat fitrah", "Qwerty"]) assert.equal(similar(name), null, name);
});

test("other names cover exactly the built-in categories", async () => {
  const seed = fs.readFileSync(new URL("../db/migrations/019_catalog_seed.sql", import.meta.url), "utf8");
  for (const [key, names] of Object.entries(CATEGORY_ALIASES)) {
    assert.ok(seed.includes(`'${key}'`), key); assert.ok(names.length > 0, key); assert.equal(new Set(names).size, names.length, key);
  }
});

test("balance after saving follows the direction and extra costs of each kind, and stays empty for debt accounts", () => {
  const account = (extra = {}) => ({ id: "a", displayName: "BCA", currency: "IDR", exponent: 0, assetClass: "asset", note: null, balanceMinor: "100000", ...extra });
  const after = (input) => computeBalanceAfter({ account: account(), destination: undefined, adjustmentReason: "reconciliation", adjustmentDirection: "increase", amount: "30000", extras: [], ...input })?.amount ?? null;
  assert.equal(after({ kind: "expense", extras: ["2500", ""] }), "Rp67.500");
  assert.equal(after({ kind: "income" }), "Rp130.000");
  assert.equal(after({ kind: "refund" }), "Rp130.000");
  assert.equal(after({ kind: "transfer", extras: ["6500"] }), "Rp63.500");
  assert.equal(after({ kind: "repay", extras: ["1000"] }), "Rp69.000");
  assert.equal(after({ kind: "borrow", account: account({ assetClass: "liability" }), destination: account({ balanceMinor: "5000" }) }), "Rp35.000");
  assert.equal(after({ kind: "adjustment", adjustmentDirection: "decrease" }), "Rp70.000");
  assert.equal(after({ kind: "adjustment", adjustmentReason: "opening_debt" }), null);
  assert.equal(after({ kind: "expense", account: account({ assetClass: "liability" }) }), null);
  assert.equal(after({ kind: "expense", amount: "" }), null);
  assert.equal(after({ kind: "expense", amount: "45,5" }), null);
});

test("save keeps the same request, idempotent replay and credit/split handling", () => {
  for (const text of [/financeRequest\(initial \? "replace" : "post"/, /replay\.current/, /splitReplay\.current/, /CREDIT_REMINDER_NOTE_PREFIX/, /installmentPurchaseRequest/]) assert.match(editor, text);
});

test("Catat with a kind opens the editor on that kind", () => {
  const quick = read("src/components/shared/layout/quick-add.tsx");
  assert.match(quick, /preset=\{kind \? \{ kind \} : undefined\}/);
});

test("an installment top-up books the interest of every month and a correction restores its tenor and own fee", () => {
  assert.match(editor, /installmentTopUpRequest\(plan, tenorMonths\)\.transferFeeMinor/);
  assert.match(editor, /initial\?\.kind === "expense" \|\| initial\?\.kind === "transfer" \? installmentEditDefaults/);
  assert.match(editor, /storedTopUpInterest = initialInstallment && initial\?\.kind === "transfer"/);
  assert.match(editor, /BigInt\(initial\.charges\[0\]\.amountMinor\) - storedTopUpInterest/);
});

test("borrow, repay, refund and adjustment build request drafts matching CONTRACT.md", () => {
  assert.match(editor, /buildEditorDraft\(/);
  const at = "2026-03-01T05:00:00.000Z";
  const borrow = buildEditorDraft({
    kind: "borrow",
    amountMinor: "2000000",
    occurredAt: at,
    note: "Pinjaman cair",
    primaryAssetId: "loan-1",
    destinationAssetId: "wallet-1",
    categoryId: "ignored-cat",
  });
  assert.deepEqual(borrow, {
    kind: "borrow",
    amountMinor: "2000000",
    occurredAt: at,
    note: "Pinjaman cair",
    sourceAssetId: "loan-1",
    destinationAssetId: "wallet-1",
  });

  const repay = buildEditorDraft({
    kind: "repay",
    amountMinor: "1000000",
    occurredAt: at,
    note: "Cicilan",
    primaryAssetId: "wallet-1",
    destinationAssetId: "loan-1",
    repayInterestMinor: "50000",
    loanInterestChargeTypeId: "60000000-0000-4000-8000-000000000007",
    categoryId: "ignored-cat",
  });
  assert.deepEqual(repay, {
    kind: "repay",
    amountMinor: "1000000",
    occurredAt: at,
    note: "Cicilan",
    sourceAssetId: "wallet-1",
    destinationAssetId: "loan-1",
    charges: [{ typeId: "60000000-0000-4000-8000-000000000007", amountMinor: "50000" }],
  });

  const refund = buildEditorDraft({
    kind: "refund",
    amountMinor: "40000",
    occurredAt: at,
    note: "Refund belanja",
    primaryAssetId: "wallet-1",
    refundOfActivityId: "expense-1",
    categoryId: "ignored-cat",
  });
  assert.deepEqual(refund, {
    kind: "refund",
    amountMinor: "40000",
    occurredAt: at,
    note: "Refund belanja",
    destinationAssetId: "wallet-1",
    refundOfActivityId: "expense-1",
  });

  const adjIncrease = buildEditorDraft({
    kind: "adjustment",
    amountMinor: "700",
    occurredAt: at,
    note: "Selisih naik",
    primaryAssetId: "wallet-1",
    adjustmentReason: "reconciliation",
    adjustmentDirection: "increase",
  });
  assert.deepEqual(adjIncrease, {
    kind: "adjustment",
    amountMinor: "700",
    occurredAt: at,
    note: "Selisih naik",
    destinationAssetId: "wallet-1",
    adjustmentReason: "reconciliation",
  });

  const adjOpeningDebt = buildEditorDraft({
    kind: "adjustment",
    amountMinor: "800000",
    occurredAt: at,
    note: "Utang lama",
    primaryAssetId: "loan-1",
    adjustmentReason: "opening_debt",
    adjustmentDirection: "increase",
  });
  assert.deepEqual(adjOpeningDebt, {
    kind: "adjustment",
    amountMinor: "800000",
    occurredAt: at,
    note: "Utang lama",
    sourceAssetId: "loan-1",
    adjustmentReason: "opening_debt",
  });
});

test("manual date typing with empty or partial datetime-local values never throws during render", () => {
  assert.equal(safeOccurredAtIso(""), null);
  assert.equal(safeOccurredAtIso("   "), null);
  assert.equal(safeOccurredAtIso("2026-"), null);
  assert.equal(safeOccurredAtIso("2026-99-99T99:99"), null);
  const valid = safeOccurredAtIso("2026-12-07T10:30");
  assert.ok(valid && valid.endsWith("Z") && Number.isFinite(Date.parse(valid)));
  assert.doesNotMatch(editor, /new Date\(occurredAt\)\.toISOString\(\)/);
});

test("preset supports sync draft filtering (allowedKinds), Split Bill, and onSaved callback", () => {
  assert.match(editor, /allowedKinds=\{preset\?\.allowedKinds\}/);
  assert.match(editor, /const canSplit = kind === "expense" && !initial;/);
  assert.match(editor, /await onSaved\(/);
  assert.match(read("src/components/transactions/editor/kind-picker.tsx"), /allowedKinds\?: readonly AnyActivityKind\[\]/);
  assert.match(read("src/components/transactions/editor/split-bill-fields.tsx"), /Split Bill/);
});

test("only email drafts require an explicit account choice, and the save path guards it", () => {
  assert.match(editor, /resolveEditorAccounts\(\{[^}]*requireAccountChoice \}\)/);
  assert.match(editor, /resolveRefundOrigin\(prev, /);
  assert.match(editor, /if \(!account\) throw new Error\(accountChoiceRequired \? "Pilih akun dulu\."/);
  assert.match(editor, /if \(kind === "refund" && !refundOfActivityId\)/);
  assert.match(read("src/components/sync/sync-draft-list.tsx"), /requireAccountChoice=\{\{ currency: draft\.currency, exponent: draft\.exponent \}\}/);
  for (const file of ["src/components/shared/layout/quick-add.tsx", "src/components/pay-bill-button.tsx", "src/components/assets/assets-manager.tsx", "src/components/transactions/transactions-view.tsx"]) {
    assert.doesNotMatch(read(file), /requireAccountChoice/, file);
  }
});

test("a draft posts every kind under its own id, and a failed mark repeats only the mark", () => {
  assert.equal(editor.match(/key: draftId \?\? crypto\.randomUUID\(\)/g).length, 2, "split bill dan pencatatan biasa");
  assert.match(editor, /reminderKey: draftId \?\? crypto\.randomUUID\(\)/);
  const save = editor.slice(editor.indexOf("async function save("));
  assert.ok(save.indexOf("if (resume.current) return await resume.current();") < save.indexOf("financeRequest"));
  assert.match(editor, /Transaksi sudah tercatat, tetapi draft belum ditandai selesai\./);
  assert.match(editor, /<div className="entry-panels"[^>]* inert=\{unmarked\}>/);
  assert.match(editor, /<DateRow [^>]*dayShortcut=\{!draftId\}/);
  assert.match(editor, /\[data-needed="true"\] :is\(select, input\)/);
});
