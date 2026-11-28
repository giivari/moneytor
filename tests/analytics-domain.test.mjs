import test from 'node:test';
import assert from 'node:assert/strict';
import {reportingPeriod,previousPeriod,monthKeys,jakartaDay} from '../src/lib/analytics/periods.ts';
import {financialAmounts,periodChange,chargeBucket} from '../src/lib/analytics/domain.ts';
import {analyticsFilters} from '../src/lib/analytics/filters.ts';
const now=new Date('2026-10-10T17:00:00.000Z');
test('Jakarta midnight, month rollover and half-open boundaries',()=>{
  assert.equal(jakartaDay(now),'2026-10-11');
  assert.equal(jakartaDay(new Date('2026-09-30T16:59:59.999Z')),'2026-09-30');
  const p=reportingPeriod({kind:'current_month'},now);
  assert.equal(p.startAt,'2026-09-30T17:00:00.000Z');assert.equal(p.endAt,'2026-10-31T17:00:00.000Z');assert.equal(p.partial,true);
  assert.equal(reportingPeriod({kind:'previous_month'},now).partial,false);
  assert.equal(reportingPeriod({kind:'previous_month'},new Date('2026-01-01T00:00:00Z')).startDay,'2025-12-01');
});
test('custom inclusive end, leap day, trend zero-fill keys and year',()=>{
  const p=reportingPeriod({kind:'custom',startDay:'2024-02-29',endDay:'2024-02-29'},now);
  assert.equal(p.endDayExclusive,'2024-03-01');assert.deepEqual(monthKeys(p),['2024-02']);
  assert.equal(reportingPeriod({kind:'current_year'},now).startDay,'2026-01-01');
  assert.deepEqual(monthKeys(reportingPeriod({kind:'monthly_trend',months:3},now)),['2026-08','2026-09','2026-10']);
});
test('bounded valid days, ordering, months and filters reject malformed inputs',()=>{
  for(const [startDay,endDay] of [['2026-02-30','2026-03-01'],['2026-10-10','2026-10-01'],['2020-01-01','2026-10-10'],['0001-01-01','0001-01-02']])assert.throws(()=>reportingPeriod({kind:'custom',startDay,endDay},now));
  for(const months of [0,37,1.5,NaN])assert.throws(()=>reportingPeriod({kind:'monthly_trend',months},now));
  for(const raw of ['currency=idr','context=maybe','period=custom&start=2026-01-01','period=current_month&months=2','currency=IDR&currency=USD','unexpected=1'])assert.throws(()=>analyticsFilters(new URLSearchParams(raw)));
});
test('prior calendar periods and equal-day custom comparison',()=>{
  const input={kind:'custom',startDay:'2026-03-01',endDay:'2026-03-10'};
  assert.equal(previousPeriod(input,reportingPeriod(input,now),now).startDay,'2026-02-19');
  assert.equal(previousPeriod({kind:'current_year'},reportingPeriod({kind:'current_year'},now),now).startDay,'2025-01-01');
});
test('ordinary Income and transfers remain separate; fees are explicit spending',()=>{
  assert.deepEqual(financialAmounts('transfer','1000000','5000'),{incomeMinor:'0',expensePrincipalMinor:'0',spendingMinor:'5000',netMinor:'-5000',transferPrincipalMinor:'1000000',adjustmentInMinor:'0',adjustmentOutMinor:'0',debtBorrowedMinor:'0',debtRepaidMinor:'0'});
  assert.equal(financialAmounts('income','1000000','0').spendingMinor,'0');
  assert.equal(financialAmounts('expense','100','30').spendingMinor,'130');
});
test('charge semantic keys preserve unknown/custom catalog treatment',()=>{
  assert.equal(chargeBucket('tax'),'tax');for(const key of ['admin_fee','service_fee','transfer_fee'])assert.equal(chargeBucket(key),'fee');
  for(const key of [null,'new_charge','Tax'])assert.equal(chargeBucket(key),'other');
});
test('large bigint arithmetic never crosses Number; percent zero/sign handling',()=>{
  assert.equal(financialAmounts('expense','9223372036854775807','9223372036854775807').spendingMinor,'18446744073709551614');
  assert.deepEqual(periodChange('130000','100000'),{differenceMinor:'30000',percentageChangeBps:'3000'});
  assert.equal(periodChange('0','100').percentageChangeBps,'-10000');
  for(const [a,b] of [['100','0'],['0','0'],['-100','100'],['100','-100']])assert.equal(periodChange(a,b).percentageChangeBps,null);
});
test('flexible presets (1w, 1m, 6m, 1y, 5y) and explicit day/week/month/year granularity', async ()=>{
  const {visualTrend}=await import('../src/lib/analytics/visuals.ts');
  const w=reportingPeriod({kind:'last_7_days'},now);
  assert.equal(w.startDay,'2026-10-05');assert.equal(w.endDayExclusive,'2026-10-12');
  assert.equal(previousPeriod({kind:'last_7_days'},w,now).startDay,'2026-09-28');
  const m6=reportingPeriod({kind:'last_6_months'},now);
  assert.equal(monthKeys(m6).length,6);
  const y5=reportingPeriod({kind:'last_5_years'},now);
  assert.equal(monthKeys(y5).length,60);
  assert.equal(analyticsFilters(new URLSearchParams('period=last_5_years&granularity=year')).granularity,'year');
  assert.throws(()=>analyticsFilters(new URLSearchParams('period=current_month&granularity=decade')));
  const report={generatedAt:now.toISOString(),period:w,daily:[{key:'2026-10-05',currency:'IDR',exponent:0,incomeMinor:'50000',spendingMinor:'15000',netMinor:'35000',activityCount:'2'}],monthly:[]};
  const dailyTrend=visualTrend(report,'IDR',14,'day');
  assert.equal(dailyTrend.granularity,'day');assert.equal(dailyTrend.intervals.length,7);
  const yearReport={generatedAt:now.toISOString(),period:y5,daily:[],monthly:[{key:'2025-10',currency:'IDR',exponent:0,incomeMinor:'100',spendingMinor:'40',netMinor:'60',activityCount:'1'},{key:'2026-10',currency:'IDR',exponent:0,incomeMinor:'200',spendingMinor:'50',netMinor:'150',activityCount:'1'}]};
  const yearlyTrend=visualTrend(yearReport,'IDR',12,'year');
  assert.equal(yearlyTrend.granularity,'year');assert.ok(yearlyTrend.intervals.length>=5);
});
test('refund mengurangi pengeluaran, borrow bukan pemasukan, adjustment terpisah, bunga repay adalah biaya',()=>{
  assert.deepEqual(financialAmounts('refund','40000','0'),{incomeMinor:'0',expensePrincipalMinor:'-40000',spendingMinor:'-40000',netMinor:'40000',transferPrincipalMinor:'0',adjustmentInMinor:'0',adjustmentOutMinor:'0',debtBorrowedMinor:'0',debtRepaidMinor:'0'});
  assert.equal(financialAmounts('borrow','5000000','0').incomeMinor,'0');
  assert.equal(financialAmounts('borrow','5000000','0').netMinor,'0');
  assert.equal(financialAmounts('borrow','5000000','0').debtBorrowedMinor,'5000000');
  const repay=financialAmounts('repay','1000000','50000');
  assert.equal(repay.spendingMinor,'50000');assert.equal(repay.expensePrincipalMinor,'0');assert.equal(repay.debtRepaidMinor,'1000000');
  const adj=financialAmounts('adjustment','700','0','in');
  assert.equal(adj.adjustmentInMinor,'700');assert.equal(adj.incomeMinor,'0');assert.equal(adj.netMinor,'0');
  assert.equal(financialAmounts('adjustment','700','0','out').adjustmentOutMinor,'700');
});
test('computeCashflowMetrics preserves negative net spending (refund > expense) in netCashFlow and savingsRateBps', async () => {
  const { computeCashflowMetrics } = await import('../src/lib/analytics/cashflow-metrics.ts');
  const m = computeCashflowMetrics({
    summary: { incomeMinor: '1000000', spendingMinor: '-290000', transferFeesMinor: '10000', expenseCount: '2' },
    flows: { purchasePrincipalMinor: '100000', saleProceedsMinor: '0', feesMinor: '5000' },
    daysElapsed: 10n,
  });
  assert.equal(m.rawOpSpending, -290000n);
  assert.equal(m.displayOpSpending, 0n);
  assert.equal(m.totalOutflow, 105000n);
  assert.equal(m.netCashFlow, 1185000n); // 1_000_000 - (-290_000) - 105_000
  assert.equal(m.savingsRateBps, '12900'); // (1_000_000 - (-290_000)) / 1_000_000 = 129%
  assert.equal(m.expenseRatioBps, '0');
  assert.equal(m.avgExpenseMinor, 0n); // never negative when refund exceeds expense
  const normal = computeCashflowMetrics({
    summary: { incomeMinor: '1000000', spendingMinor: '410000', transferFeesMinor: '10000', expenseCount: '4' },
    daysElapsed: 10n,
  });
  assert.equal(normal.netCashFlow, 590000n);
  assert.equal(normal.savingsRateBps, '5900');
  assert.equal(normal.expenseRatioBps, '4100');
  assert.equal(normal.avgExpenseMinor, 100000n);
});
test('computeFinancialHealthRatios & computeReconciliationBridge compute exact bigint metrics', async () => {
  const { computeFinancialHealthRatios, computeReconciliationBridge } = await import('../src/lib/analytics/cashflow-metrics.ts');
  const ratios = computeFinancialHealthRatios({
    opIncome: 10_000_000n,
    dailyBurnMinor: 200_000n,
    liquidMinor: 20_000_000n,
    totalCreditUnpaid: 2_500_000n,
    currentCycleBills: 1_000_000n,
    nextCycleBills: 500_000n,
  });
  assert.equal(ratios.runwayDays, 100n);
  assert.equal(ratios.totalDebt, 2_500_000n);
  assert.equal(ratios.debtToIncomeBps, 2500n);
  assert.equal(ratios.debtToLiquidBps, 1250n);
  assert.equal(ratios.cashCoverageBps, 80000n);

  const bridge = computeReconciliationBridge(
    { incomeMinor: '5000000', spendingMinor: '2000000', netMinor: '3000000', transferPrincipalMinor: '1000000', debtBorrowedMinor: '500000', debtRepaidMinor: '300000' },
    { purchasePrincipalMinor: '1000000', saleProceedsMinor: '200000', feesMinor: '10000' },
  );
  assert.equal(bridge.totalKasMasukBruto, 6_700_000n);
  assert.equal(bridge.totalKasKeluarBruto, 4_310_000n);
  assert.equal(bridge.selisihKasRekening, 2_390_000n);
});
