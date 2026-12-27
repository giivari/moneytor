import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  budgetAlertState,
  goalProgress,
  horizonDay,
  planningPosition,
  progressRatioPercent,
  safeDailyAllowanceMinor,
  summarizeBudgets,
} from "../src/lib/domain/planning.ts";
import { budgetPeriodForm, budgetPeriodRequest, lastDayToPeriodEnd, periodEndToLastDay } from "../src/lib/planning/period.ts";

const reserve = (amountMinor,extra={}) => ({ currency:"IDR",amountMinor,isActive:true,...extra });
const obligation = (id,amountMinor,dueOn,status="open") => ({ id,currency:"IDR",amountMinor,dueOn,status });
const today = "2026-10-04";

test("budgets and goal targets do not reduce spendable; active reserves do",() => {
  const none = planningPosition("10000000","IDR",[],[],horizonDay(today,30));
  assert.equal(none.spendableMinor,"10000000");
  const setAside = planningPosition("10000000","IDR",[reserve("2000000"),reserve("1500000")],[],horizonDay(today,30));
  assert.equal(setAside.spendableMinor,"6500000");
  assert.equal(goalProgress("laptop","IDR",[]),"0");
  assert.equal(goalProgress("laptop","IDR",[reserve("4000000",{goalId:"laptop"}),reserve("2000000",{goalId:"other"})]),"4000000");
});

test("linked reserve covers obligation once; excess remains reserved",() => {
  const bill = obligation("electricity","1500000",horizonDay(today,5));
  const covered = planningPosition("10000000","IDR",[reserve("2000000"),reserve("1000000",{obligationId:"electricity"})],[bill],horizonDay(today,30));
  assert.deepEqual(covered,{ reservedMinor:"3000000",dueMinor:"1500000",coveredMinor:"1000000",
    uncoveredMinor:"500000",spendableMinor:"7000000",availableMinor:"6500000" });
  const excess = planningPosition("10000000","IDR",[reserve("2000000",{obligationId:"electricity"})],[bill],horizonDay(today,30));
  assert.equal(excess.coveredMinor,"1500000"); assert.equal(excess.uncoveredMinor,"0");
  assert.equal(excess.spendableMinor,"8000000"); assert.equal(excess.availableMinor,"8000000");
});

test("seven, thirty and ninety day horizons include overdue and exclude resolved obligations",() => {
  const due = [obligation("overdue","100",horizonDay(today,-1)),obligation("five","200",horizonDay(today,5)),
    obligation("twenty","300",horizonDay(today,20)),obligation("sixty","400",horizonDay(today,60)),
    obligation("settled","500",horizonDay(today,5),"settled"),obligation("cancelled","600",horizonDay(today,5),"cancelled")];
  assert.equal(planningPosition("10000","IDR",[],due,horizonDay(today,7)).dueMinor,"300");
  assert.equal(planningPosition("10000","IDR",[],due,horizonDay(today,30)).dueMinor,"600");
  assert.equal(planningPosition("10000","IDR",[],due,horizonDay(today,90)).dueMinor,"1000");
});

test("negative results, exact bigint, inactive reserve and currency separation",() => {
  const result = planningPosition("9007199254740993","IDR",[reserve("9007199254740994"),reserve("100",{isActive:false})],
    [obligation("bill","20",horizonDay(today,5))],horizonDay(today,30));
  assert.equal(result.spendableMinor,"-1"); assert.equal(result.availableMinor,"-21");
  assert.throws(() => planningPosition("100","IDR",[{currency:"USD",amountMinor:"10",isActive:true}],[],horizonDay(today,30)),/Currency mismatch/);
  assert.throws(() => planningPosition("0","IDR",[reserve("-1")],[],horizonDay(today,30)),/positive/);
});

test("budget summary, alert threshold, progress ratio, and safe daily allowance", () => {
  assert.deepEqual(progressRatioPercent("80", "100"), { text: "80", width: 80 });
  assert.deepEqual(progressRatioPercent("150", "100"), { text: "150", width: 100 });
  assert.deepEqual(progressRatioPercent("10", "0"), { text: "0", width: 0 });
  assert.equal(budgetAlertState("799", "1000"), "normal");
  assert.equal(budgetAlertState("800", "1000"), "near");
  assert.equal(budgetAlertState("1001", "1000"), "over");
  assert.equal(safeDailyAllowanceMinor({ limitMinor: "1000000", spentMinor: "400000", today: "2026-10-01", periodEnd: "2026-10-11" }), 60000n);
  assert.equal(safeDailyAllowanceMinor({ limitMinor: "1000000", spentMinor: "1200000", today: "2026-10-01", periodEnd: "2026-10-11" }), 0n);
  assert.deepEqual(
    summarizeBudgets([
      { isActive: true, currency: "IDR", limitMinor: "500000", spentMinor: "200000" },
      { isActive: true, currency: "IDR", limitMinor: "300000", spentMinor: "100000" },
      { isActive: false, currency: "IDR", limitMinor: "900000", spentMinor: "900000" },
      { isActive: true, currency: "USD", limitMinor: "100", spentMinor: "50" },
    ], "IDR"),
    { limitMinor: 800000n, spentMinor: 300000n, remainingMinor: 500000n },
  );
});

test("budget period: the form shows the last counted day and stores the exclusive end", () => {
  assert.equal(lastDayToPeriodEnd("2026-12-31"), "2027-01-01");
  for (const [periodEnd, lastDay] of [["2027-01-01", "2026-12-31"], ["2027-03-01", "2027-02-28"], ["2028-03-01", "2028-02-29"], ["2026-12-31", "2026-12-30"]]) {
    assert.equal(periodEndToLastDay(periodEnd), lastDay);
  }
  for (const [day, lastDay] of [["2026-12-25", "2026-12-31"], ["2027-01-31", "2027-01-31"], ["2028-02-10", "2028-02-29"]]) {
    assert.deepEqual(budgetPeriodForm(undefined, day), { periodStart: `${day.slice(0, 7)}-01`, lastDay });
  }
  assert.deepEqual(budgetPeriodRequest({ periodStart: "2026-12-05", lastDay: "2026-12-05" }), { periodStart: "2026-12-05", periodEnd: "2026-12-06" });
  assert.throws(() => budgetPeriodRequest({ periodStart: "2026-12-05", lastDay: "2026-12-04" }), /tidak boleh sebelum hari mulai/);
  assert.throws(() => budgetPeriodRequest({ periodStart: "2026-12-05", lastDay: "" }), /Isi hari mulai/);
});

test("editing an existing budget and saving it unchanged never moves its dates", () => {
  for (const stored of [
    { periodStart: "2026-12-01", periodEnd: "2027-01-01" },
    { periodStart: "2026-12-01", periodEnd: "2026-12-31" },
    { periodStart: "2026-12-01", periodEnd: "2026-12-30" },
    { periodStart: "2028-02-29", periodEnd: "2028-03-01" },
  ]) {
    let current = stored;
    for (let save = 0; save < 3; save++) current = budgetPeriodRequest(budgetPeriodForm(current, "2026-12-25"));
    assert.deepEqual(current, stored);
  }
});

test("every reader of the budget end uses the same exclusive meaning", () => {
  const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  assert.equal(safeDailyAllowanceMinor({ limitMinor: "90000", spentMinor: "0", today: "2026-12-31", periodEnd: "2027-01-01" }), 90000n);
  assert.equal(safeDailyAllowanceMinor({ limitMinor: "90000", spentMinor: "0", today: "2026-12-29", periodEnd: "2027-01-01" }), 30000n);
  // Commit 2e305db widened the bound so the typed end day counted; "Hari terakhir" now does that, so widening again would count a day twice.
  assert.doesNotMatch(read("lib/planning/repository.ts"), /period_end\s*\+/);
  for (const file of ["components/planning/planning-row.tsx", "components/planning/planning-inspector.tsx"]) {
    assert.match(read(file), /periodEndToLastDay\(item\.periodEnd\)/, file);
    assert.doesNotMatch(read(file), /(fmtDay|dayText|rangeText)\([^()]*item\.periodEnd\)/, file);
  }
  assert.equal(read("lib/exports/service.ts").match(/periodEndToLastDay\(b\.periodEnd\)/g).length, 2);
});

test("credit card bills in Rencana are shown, never stored or added to any total twice", () => {
  const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const manager = read("components/planning/planning-manager.tsx"), page = read("app/planning/page.tsx");
  // Kepala halaman tetap memakai creditDebt; daftar tagihan kartu tidak pernah masuk planningPosition.
  assert.match(manager, /creditDebt\[entry\.currency\]\?\.\[horizon\] \?\? "0"/);
  assert.doesNotMatch(manager.slice(manager.indexOf("planningPosition("), manager.indexOf("const money =")), /cardBills|shadows/);
  // Pengingat cicilan kartu ada di tagihan kartunya, jadi tidak ikut dijumlahkan di "Belum dibayar".
  assert.match(manager, /bills\.filter\(\(item\) => !isCreditReminderNote\(item\.note\)\)/);
  assert.match(page, /creditBillsDue\(snapshot\.assets, currency, horizonDay\(today, 90\)\)/);
  assert.match(page, /creditDebtThrough\(snapshot\.assets, currency, horizonDay\(today, days\)\)/);
});
