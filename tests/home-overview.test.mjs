import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readableMoneyMarkup} from './rendered-money.mjs';

// No environment file, database connection, HTTP Home visit or real reconciler.
const root = new URL('../', import.meta.url);
const source = path => fs.readFileSync(new URL(path, root), 'utf8');
globalThis.homeReadProbe = {snapshot: null, report: null, inputs: [], calls: [], session: true, failure: false};
const stub = code => ({format: 'module', shortCircuit: true, source: code});
registerHooks({
 resolve(specifier, context, next) {
  if (specifier === 'next/server' || specifier === 'next/link' || specifier === 'next/navigation') return next(specifier + '.js', context);
  const base = specifier.startsWith('@/') ? new URL('src/'+specifier.slice(2), root)
   : specifier.startsWith('.') && context.parentURL ? new URL(specifier, context.parentURL) : null;
  if (base && !/\.[a-z]+$/i.test(base.pathname)) for (const extension of ['.tsx','.ts']) {
   const url = new URL(base.href+extension); if (fs.existsSync(url)) return next(url.href, context);
  }
  return next(specifier, context);
 },
 load(url, context, next) {
  if (/\/src\/lib\/(home|db)\//.test(url)) throw new Error('Home presentation must not load preference storage or DB');
  if (url.endsWith('/finance/summary.ts')) return stub('export async function financeSnapshot(){ const p=globalThis.homeReadProbe; p.calls.push("snapshot"); return p.snapshot; }');
  if (url.endsWith('/analytics/service.ts')) return stub('export async function readAnalytics(input){ const p=globalThis.homeReadProbe; p.calls.push("analytics"); p.inputs.push(input); return p.report; }');
  if (url.endsWith('.css')) return stub('');
  if (url.endsWith('/automation/service.ts')) return stub('export async function reconcileAutomation(){ globalThis.homeReadProbe.calls.push("scheduled"); }');
  if (url.endsWith('/automation/composable-service.ts')) return stub('export async function reconcileGeneralAutomation(){ globalThis.homeReadProbe.calls.push("composable"); }');
  if (url.endsWith('/auth/session.ts')) return stub('export async function currentOwnerSession(){ const p=globalThis.homeReadProbe; p.calls.push("auth"); if(p.failure) throw new Error("secret database error"); return p.session ? {} : null; }');
  if (url.endsWith('/auth/store.ts')) return stub('export function deny(){throw new Error("Denied");}');
  if (url.endsWith('/components/shared/layout/app-link.tsx')) return stub('import React from "react"; export function AppLink(props){ return React.createElement("a",props); }');
  if (url.includes('/server-only/')) return stub('');
  if (/\.tsx?$/.test(url)) return stub(ts.transpileModule(fs.readFileSync(new URL(url),'utf8'), {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
  return next(url, context);
 }
});
process.env.MONETA_ORIGIN = 'http://localhost:3000';
process.env.MONETA_RP_ID = 'localhost';
const {HomeOverview} = await import('../src/components/home/home-overview.tsx');
const {homeTasks, dueText} = await import('../src/lib/domain/home-tasks.ts');
const {FinancialAmount} = await import('../src/components/shared/ui/financial-amount.tsx');
const {reportingPeriod, previousPeriod, monthKeys} = await import('../src/lib/analytics/periods.ts');
const {default: HomePage} = await import('../src/app/page.tsx');
const {GET, POST} = await import('../src/app/api/home/preferences/route.ts');
const {formatMinor} = await import('../src/lib/finance/format.ts');
const credit = await import('../src/lib/domain/credit.ts');
const css = source('src/app/home.css');
const html = (snapshot,analytics=null) => readableMoneyMarkup(renderToStaticMarkup(React.createElement(HomeOverview, {snapshot,analytics,date:'Minggu, 11 Oktober 2026'})));
const section = (output, name) => output.match(new RegExp(`<section[^>]*class="[^"]*${name}[^"]*"[\\s\\S]*?</section>`))?.[0] ?? '';
const money = value => formatMinor(value,'IDR',0);
const entry = overrides => ({currency:'IDR',exponent:0,totalMinor:'23778769',netWorthMinor:'23778769',liabilitiesMinor:'0',creditDebtMinor:'0',eligibleMinor:'10767500',reservedMinor:'12000000',coveredMinor:'0',liquidMinor:'10767500',spendableMinor:'-1232500',expenseMinor:'1232500',availableMinor:'-1732500',dueMinor:'500000',uncoveredMinor:'500000',unpricedCount:1,...overrides});
const activity = (id, kind, overrides={}) => ({id,kind,currency:'IDR',exponent:0,baseAmountMinor:'100000',charges:[],note:null,categoryName:null,sourceName:'BNI',destinationName:null,recurringRuleName:null,occurredAt:'2026-10-10T17:30:00Z',...overrides});
const fixture = () => ({throughDay:'2026-11-10',planningReady:true,currencies:[entry()],assets:[{id:'account',displayName:'BNI',providerName:'Bank',assetTypeName:'Rekening',currency:'IDR',exponent:0,balanceMinor:'10767500',normallyLiquid:true,normallySpendable:true,isActive:true}],
 investment:{hasHoldings:true,totals:[{currency:'IDR',exponent:0,marketMinor:'13011269',unrealizedMinor:'-230000',unpricedCount:1}]},
 recent:[activity('e','expense',{baseAmountMinor:'80000',charges:[{amountMinor:'2000'},{amountMinor:'500'}],note:'Makan',categoryName:'Makanan',recurringRuleName:'Makan Harian'}),activity('i','income',{baseAmountMinor:'1000000'}),activity('t','transfer',{charges:[{amountMinor:'1000'}],destinationName:'Tunai'}),activity('fourth','expense',{note:'Keempat'})]});

function analyticsFixture() {
 const now=new Date('2026-10-11T08:00:00Z'), period=reportingPeriod({kind:'monthly_trend',months:6},now);
 const measures={currency:'IDR',exponent:0,incomeMinor:'1000000',expensePrincipalMinor:'1231500',spendingMinor:'1232500',netMinor:'-232500',feesMinor:'1000',taxesMinor:'0',otherChargesMinor:'0',transferFeesMinor:'1000',chargesMinor:'1000',transferPrincipalMinor:'100000',activityCount:'3',incomeCount:'1',expenseCount:'1',transferCount:'1'};
 return {version:'p6a.v1',generatedAt:now.toISOString(),period,summary:[measures],byCategory:[{...measures,key:'uncategorized',id:null,name:'Tanpa kategori',archived:false,spendingMinor:'1231500'}],byAccount:[],byOrigin:[],charges:[{currency:'IDR',exponent:0,typeId:'tf',name:'Biaya transfer',systemKey:'transfer_fee',bucket:'fee',archived:false,activityKind:'transfer',amountMinor:'1000',chargeCount:'1'}],investmentFlows:[],daily:[],
  monthly:monthKeys(period).map(key=>({...measures,key,id:null,name:key,archived:false,...(key==='2026-10'?{}:{incomeMinor:'0',spendingMinor:'0',netMinor:'0',activityCount:'0'})})),
  comparison:{period:previousPeriod({kind:'monthly_trend',months:6},period,now),currencies:[],partialComparison:true,method:'full_previous_period'},context:null};
}

test('ordinary Home lifecycle reads once, without preferences or additional reconciliation', async () => {
 const snapshot = fixture(), before = structuredClone(snapshot);
 const p = globalThis.homeReadProbe; p.snapshot=snapshot; p.calls=[];
 p.inputs=[];
 const output = renderToStaticMarkup(await HomePage());
 assert.deepEqual(p.calls,['scheduled','composable','snapshot','analytics']);
 assert.deepEqual(p.inputs,[{period:{kind:'monthly_trend',months:6},includeContext:false}]);
 assert.deepEqual(snapshot,before);
 assert.match(output,/<h1>Beranda<\/h1>/);
 assert.doesNotMatch(output,/Atur tampilan|data-density|Comfortable|Compact|Tampilan Home tersimpan|<dialog|type="radio"/);
 assert.doesNotMatch(source('src/app/page.tsx'),/preferences|refresh\(|fetch\(|use client/);
});

test('the header answers how much can be used and how this month went, from the snapshot and report', () => {
 const output=html(fixture(),analyticsFixture()), laptop=output.match(/kpis wide-only[\s\S]*?<\/ul>/)[0], phone=output.match(/kpis phone-only[\s\S]*?<\/button>/)[0];
 assert.deepEqual([...laptop.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m=>m[1]),['Dana siap pakai','Belanja bulan ini','Pemasukan bulan ini','Kekayaan bersih']);
 for (const value of ['-1732500','1232500','1000000','23778769']) assert.ok(laptop.includes(money(value)),value);
 assert.match(laptop,/1 posisi tanpa harga belum termasuk/); assert.match(laptop,/kewajiban melebihi saldo yang bebas/);
 assert.match(phone,/Dana siap pakai/); assert.match(phone,/Belanja bulan ini/); assert.doesNotMatch(phone,/Pemasukan|Kekayaan bersih/);
 for (const target of ['/assets','/assets/investments','/transactions']) assert.ok(output.includes(`href="${target}"`),target);
 assert.doesNotMatch(output,/ui-kpi|Komposisi belanja/);
 // Without the report the month's spending still comes from the snapshot, and income is left out instead of guessed.
 const without=html(fixture()); assert.match(without,/Belanja bulan ini/); assert.ok(without.includes(money('1232500'))); assert.doesNotMatch(without,/Pemasukan bulan ini/);
});

test('Rincian kalkulasi reconciles net worth and Dana siap pakai from the same snapshot', () => {
 const output=html(fixture());
 assert.match(output,/<section class="page-tab-panel">/); assert.equal((output.match(/<section class="page-tab-panel" hidden="">/g)??[]).length,1);
 assert.match(output,/Komponen kekayaan bersih · IDR/);
 assert.match(output,/Rumus dana siap pakai · IDR/);
 // cash 10.767.500 + investments 13.011.269 − liabilities 0 = 23.778.769 (netWorthMinor)
 for (const value of ['10767500','13011269','23778769']) assert.ok(output.includes(money(value)),value);
 // eligible 10.767.500 − reserved 12.000.000 − uncovered 500.000 = −1.732.500 (availableMinor)
 for (const value of ['12000000','-1732500']) assert.ok(output.includes(money(value)),value);
 assert.match(output,/1 posisi tanpa harga tidak terhitung/);
});

const NOW=new Date('2026-10-11T03:00:00Z');
const card={...fixture().assets[0],id:'card',displayName:'Kartu Uji',assetClass:'liability',normallyLiquid:false,normallySpendable:false,balanceMinor:'-700000',note:credit.encodeCreditNote('',true,{dueDay:20,cutoffDay:5,limitMinor:0n,carryCurrentMinor:0n,schedule:[]}),creditInstallments:[]};
const owes=(id,name,balanceMinor='250000')=>({...fixture().assets[0],id,displayName:`Piutang · ${name}`,assetClass:'receivable',balanceMinor});
const waiting=n=>({key:`schedule:occ-${n}`,id:`occ-${n}`,storage:'schedule',title:'Token listrik',status:'pending',at:`2026-10-0${n}T01:00:00Z`,amount:null,currency:'IDR',exponent:0});

test('Perlu dikerjakan lists one row and one action per matter, most urgent first', () => {
 const snapshot=fixture(); snapshot.assets.push(card,owes('villi','kak villi'),owes('paid','Budi','0'));
 snapshot.pendingAutomations=[waiting(4),waiting(2)]; snapshot.pendingSync={count:9,items:[{occurredAt:'2026-10-09T05:00:00Z'},{occurredAt:'2026-10-08T05:00:00Z'}]};
 const tasks=homeTasks(snapshot,NOW);
 assert.deepEqual(tasks.map(t=>t.title),['Tagihan Kartu Uji','Kewajiban belum tercakup','2 transaksi otomatis perlu konfirmasi','9 draft belum dicatat','Piutang belum kembali']);
 assert.deepEqual(tasks.map(t=>t.amount),[money('700000'),money('500000'),undefined,undefined,money('250000')]);
 assert.equal(tasks[2].detail,'Token listrik, sejak 2 Okt'); assert.equal(tasks[3].detail,'Dari email, terbaru 9 Okt'); assert.equal(tasks[4].detail,'kak villi');
 assert.deepEqual(tasks.slice(1,4).map(t=>t.action.href),['/planning?view=cadangan','/transactions/automation#perlu-konfirmasi','/transactions/sync']);
 assert.equal(tasks[0].action.type,'bill'); assert.deepEqual(tasks[4].action,{type:'settle',assetId:'villi',name:'kak villi'});
 assert.match(source('src/components/automation/automation-workspace.tsx'),/<section id="perlu-konfirmasi"/);
 const output=section(html(snapshot),'home-tasks'), count=homeTasks(snapshot).length;
 assert.equal((output.match(/<li[ >]/g)||[]).length,count); assert.equal((output.match(/class="finance-secondary"/g)||[]).length,count); assert.ok(output.includes(`Lihat semua (${count})`));
});

test('several people owing money: their number and a link to the list; nothing to do: one line', () => {
 const snapshot=fixture(); snapshot.assets.push(owes('a','Ani'),owes('b','Budi','100000'));
 const last=homeTasks(snapshot,NOW).at(-1);
 assert.equal(last.detail,'2 orang'); assert.equal(last.amount,money('350000')); assert.deepEqual(last.action,{type:'link',href:'/credit?view=piutang',label:'Lihat piutang',name:'Lihat piutang'});
 const calm=fixture(); calm.currencies[0].uncoveredMinor='0';
 assert.deepEqual(homeTasks(calm,NOW),[]); assert.match(section(html(calm),'home-tasks'),/Tidak ada yang perlu dikerjakan/);
 calm.planningReady=false; calm.currencies[0].uncoveredMinor='5'; assert.deepEqual(homeTasks(calm,NOW),[]);
 assert.deepEqual(['2026-10-09','2026-10-11','2026-10-12','2026-10-20'].map(d=>dueText(d,'2026-10-11')),[{text:'Lewat 2 hari',tone:'negative'},{text:'Hari ini',tone:'negative'},{text:'Besok',tone:'negative'},{text:'9 hari lagi',tone:'warning'}]);
});

test('Transaksi terakhir uses the Transaksi list itself: six rows, five on the phone, same signs and day headings', () => {
 const snapshot=fixture(), before=structuredClone(snapshot);
 snapshot.recent=[...snapshot.recent,activity('5','expense'),activity('6','expense'),activity('seventh','expense',{note:'Ketujuh'})]; before.recent=structuredClone(snapshot.recent);
 const output=section(html(snapshot),'home-recent'), [table,phone]=output.split('mutasi-list-mobile');
 assert.match(output,/class="mutasi-table" data-by-day="true" data-compact="true"/); assert.match(table,/class="mutasi-day"/); assert.doesNotMatch(table,/mutasi-col-category/);
 assert.equal((table.match(/<tr class="mutasi-row"/g)||[]).length,6); assert.equal((phone.match(/<li[ >]/g)||[]).length,5); assert.doesNotMatch(output,/Ketujuh/);
 assert.ok(table.includes(`−${money('82500')}`)); assert.ok(table.includes(`+${money('1000000')}`)); assert.match(table,/BNI → Tunai/);
 assert.deepEqual(snapshot,before);
 assert.match(source('src/components/transactions/transactions-view.tsx'),/useActivityDetails\(/); assert.match(source('src/components/transactions/recent-activities.tsx'),/<ActivityTable items=\{items\} byDay compact/);
});

test('archived accounts and genuine empty states are described accurately', () => {
 const snapshot=fixture(); snapshot.assets[0].isActive=false; snapshot.recent=[];
 assert.match(html(snapshot),/Belum ada akun aktif/);
 assert.match(html(snapshot),/Belum ada transaksi tercatat/);
 snapshot.assets=[];
 assert.match(html(snapshot),/Belum ada akun atau aset tercatat/);
 assert.doesNotMatch(html(snapshot),/Mulai dari aset pertama/); // investment-only owner
 snapshot.investment={hasHoldings:false,totals:[]}; snapshot.currencies=[];
 assert.match(html(snapshot),/Mulai dari aset pertama/);
 assert.doesNotMatch(html(snapshot),/Rp0|home-recent|class=\"kpis/);
});

test('investments take one row in Akun, only when there are any, and missing prices are never estimated', () => {
 const snapshot=fixture(); snapshot.investment.totals[0].marketMinor='0';
 const accounts=section(html(snapshot),'home-accounts');
 assert.match(accounts,/Investasi/); assert.match(accounts,/Rp0/); assert.match(accounts,/1 posisi belum ada harga/);
 snapshot.investment.totals=[]; assert.doesNotMatch(section(html(snapshot),'home-accounts'),/Investasi/);
});

test('currencies remain separate, deterministic and use their exact exponent', () => {
 const snapshot=fixture(); snapshot.currencies.unshift(entry({currency:'USD',exponent:2,totalMinor:'123456',netWorthMinor:'123456',liquidMinor:'123456',eligibleMinor:'123456',reservedMinor:'0',spendableMinor:'123456',expenseMinor:'0',availableMinor:'123456',dueMinor:'0',uncoveredMinor:'0',unpricedCount:0}));
 const output=html(snapshot);
 assert.ok(output.indexOf('Ringkasan IDR')<output.indexOf('Ringkasan USD')); assert.match(output,/Dana siap pakai · USD/);
 assert.ok(output.includes('USD 1.234,56'));
 assert.ok(output.includes(money('23778769')));
 assert.equal((output.match(/kpis wide-only" role="group" aria-label="Ringkasan /g)||[]).length,2);
});

test('large negative money keeps exact group tokens, without focusable scroll controls', () => {
 const snapshot=fixture(), big='-999999999999999999999999999';
 snapshot.currencies[0].netWorthMinor=big; snapshot.currencies[0].totalMinor=big;
 snapshot.assets[0].balanceMinor=big; snapshot.investment.totals[0].unrealizedMinor=big;
 const output=html(snapshot), amount=money(big);
 assert.ok(output.includes(amount));
 const figures=output.match(/kpis wide-only[\s\S]*?<\/dl>/)[0];
 assert.match(figures,/data-wide="true"/);
 assert.doesNotMatch(figures,/tabindex|<input|role="spinbutton"/);
 assert.match(section(output,'home-accounts'),/data-wide="true"/);
 assert.doesNotMatch(output,/text-overflow|title="−Rp/);
});

test('responsive contracts: container-driven columns, whole-row buttons on the phone, no scrolling amounts', () => {
 const ui=source('src/app/ui.css');
 assert.match(ui,/\.page \{ container: page \/ inline-size; \}/);
 for (const sheet of [ui,css]) assert.doesNotMatch(sheet,/overflow-x:\s*(auto|scroll|hidden)|user-select/);
 assert.match(css,/@container page \(min-width: 1000px\) \{\s*\.home-grid \{ grid-template-columns: minmax\(0, 3fr\) minmax\(0, 2fr\); align-items: start/);
 assert.match(css,/ul:not\(\[data-all\]\) > li:nth-child\(n \+ 4\) \{ display: none/);
 assert.match(source('src/app/typography.css'),/financial-value\.financial-amount[^}]*overflow: visible; overflow-wrap: normal/);
 assert.match(source('src/app/shell-nav.css'),/\.main-content \{ padding: 0 var\(--space-4\) var\(--dock-clearance\)/);
 const output=html(fixture(),analyticsFixture()); // Arus kas and Akun are one row each on the phone
 assert.match(output,/home-side wide-only/); assert.match(output,/home-links phone-only"[^>]*>[\s\S]*?<\/div><\/div>(?:<a [\s\S]*?<\/a>){2}<\/nav>/);
});

test('retired authenticated GET/POST never loads storage, financial readers or reconciliation', async () => {
 const p=globalThis.homeReadProbe; p.calls=[]; p.session=true; p.failure=false;
 for (const response of [await GET(),await POST(new Request('http://localhost:3000/api/home/preferences',{method:'POST',headers:{origin:'http://localhost:3000','sec-fetch-site':'same-origin'},body:JSON.stringify({action:'reset',expectedRevision:'99'})})),await POST(new Request('http://localhost:3000/api/home/preferences',{method:'POST',headers:{origin:'http://localhost:3000'},body:JSON.stringify({action:'update',config:{density:'compact',sections:[]}})}))]) {
  assert.equal(response.status,410); assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match((await response.json()).error,/telah dihentikan/);
 }
 assert.deepEqual(p.calls,['auth','auth','auth']);
});

test('retired route preserves unauthorized, origin, no-store and safe failure boundaries', async () => {
 const p=globalThis.homeReadProbe; p.session=false; p.failure=false;
 assert.equal((await GET()).status,401);
 assert.equal((await POST(new Request('http://localhost:3000/api/home/preferences',{method:'POST',headers:{origin:'http://localhost:3000'}}))).status,401);
 p.session=true; p.calls=[];
 for (const headers of [{},{origin:'https://attacker.example'},{origin:'http://localhost:3000','sec-fetch-site':'cross-site'}]) {
  const response=await POST(new Request('http://localhost:3000/api/home/preferences',{method:'POST',headers}));
  assert.equal(response.status,403); assert.equal(response.headers.get('cache-control'),'no-store');
 }
 assert.deepEqual(p.calls,[]);
 p.failure=true;
 const response=await GET(); assert.equal(response.status,503);
 assert.doesNotMatch(await response.text(),/secret|database|stack/i); p.failure=false;
});

test('editor, preference client/store/registry are retired; historical migration stays byte-identical', () => {
 for (const path of ['src/components/home-workspace.tsx','src/components/home-customization.tsx','src/components/use-home-preferences.ts','src/lib/home/client.ts','src/lib/home/preferences.ts','src/lib/home/preference-store.ts','src/lib/home/sections.ts']) assert.equal(fs.existsSync(new URL(path,root)),false,path);
 assert.equal(createHash('sha256').update(fs.readFileSync(new URL('db/migrations/013_home_customization.sql',root))).digest('hex'),'a619123f7cf58cb6bf5839a2233d7e334e3a976b17d97f3c35cfb0246b9b7277');
 assert.doesNotMatch(source('src/components/home/home-overview.tsx'),/use client|preferences|density|refresh\(|fetch\(/);
});

test('shared amount preserves exact text with wrapping only between complete groups and no scroll semantics', () => {
 for (const value of ['−Rp999.999.999.999.999.999.999','USD 18.446.744.073.709.551,61','+Rp1.000.000','Rp0.']) {
  const raw=renderToStaticMarkup(React.createElement(FinancialAmount,{value}));
  assert.equal(raw.replace(/<[^>]+>/g,''),value);
  assert.doesNotMatch(raw,/tabindex|<input|role=|overflow/);
  const groups=[...raw.matchAll(/financial-amount-group">([^<]*)<\/span>/g)].map(m=>m[1]);
  assert.equal(groups.join(''),value);
  for(const group of groups.slice(1)) assert.match(group,/^\.\d{3}(?:,\d+)?\.?$/);
  assert.doesNotMatch(raw,/<wbr\/?><span class="financial-amount-group">\.<\/span>/);
 }
});

test('Home reuses the real P6A trend report', () => {
 const snapshot=fixture(), report=analyticsFixture(), before=structuredClone({snapshot,report});
 const output=html(snapshot,report);
 assert.match(output,/Pemasukan &amp; belanja/);
 assert.match(output,/Tren IDR/); assert.match(output,/viewBox="0 0 340 140"/); // narrow-first on the server
 assert.match(output,/class="home-chart-bar"/);
 assert.match(output,/class="home-chart-period"[^>]*>Okt 2026 · Berjalan</);
 assert.match(output,/data-privacy-exempt="true"/);
 assert.match(output,/class="insight-axis insight-axis--mask"[^>]*>•••</);
 assert.match(output,/class="insight-zero-marker"/);
 assert.match(output,/Rp1,5 jt/);
 assert.match(output,/pemasukan Rp1\.000\.000, belanja Rp1\.232\.500, net −Rp232\.500/i);
 assert.match(output,/role="button" tabindex="0"/); // only chart selection is interactive
 assert.doesNotMatch(output,/home-mobile-access|insight-interval-picker|home-chart-selection/);
 assert.deepEqual({snapshot,report},before);
});

test('shared foundations retain readable type and control targets without masking money overflow', () => {
 const tokens=source('src/app/tokens.css'), typography=source('src/app/typography.css'), shell=source('src/app/shell-nav.css');
 assert.equal((tokens.match(/^:root \{/gm)||[]).length,1);
 assert.match(tokens,/--content-max-width: 1840px/);
 assert.match(tokens,/--control-target: 44px/);
 assert.match(tokens,/--surface-padding: var\(--space-[34]\)/);
 assert.match(shell,/max-width: var\(--content-max-width\)/);
 assert.match(tokens,/--text-xs: 12px/);
 assert.match(tokens,/--type-copy: var\(--text-md\)/);
 assert.match(typography,/financial-amount-group \{ white-space: nowrap/);
 assert.doesNotMatch(source('src/components/shared/ui/financial-amount.tsx'),/useEffect|useState|tabIndex|scrollIntoView|<input|Number\(/);
});

test('recent rows are titled by note, then automation rule, then category, then kind', () => {
 const snapshot=fixture(), bare={note:null,recurringRuleName:null,categoryName:null};
 snapshot.recent=[activity('1','expense',{...bare,recurringRuleName:'KRL Sore',categoryName:'Transportasi'}),activity('2','expense',{...bare,note:'Makan siang',recurringRuleName:'Makan Harian'}),activity('3','expense',{...bare,note:'  ',categoryName:'Listrik'}),activity('4','expense',bare)];
 const phone=section(html(snapshot),'home-recent').split('mutasi-list-mobile')[1];
 assert.deepEqual([...phone.matchAll(/<strong>([^<]+)<\/strong>/g)].map(m=>m[1]),['KRL Sore','Makan siang','Listrik','Pengeluaran']);
 assert.doesNotMatch(phone,/<small>[^<]*Listrik[^<]*<\/small>/); assert.match(phone,/<small>[^<]*Transportasi[^<]*<\/small>/);
});
