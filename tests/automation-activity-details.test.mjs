import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

registerHooks({
 resolve(specifier,context,next) {
  if(specifier==='../shared/ui/finance-feedback' && context.parentURL?.includes('automation-activity-details'))return {shortCircuit:true,url:'data:text/javascript,export function useFinanceFeedback(){return {refresh(){},notify(){}}} export function useMutationPending(){return {pending:false,begin(){return true},finish(){}}}'};
  if(specifier==='next/link' || specifier==='next/navigation') return next(specifier+'.js',context);
  const url=specifier.startsWith('@/')?new URL('../src/'+specifier.slice(2),import.meta.url)
   :specifier.startsWith('.') && context.parentURL?new URL(specifier,context.parentURL):null;
  if(url && !/\.[a-z]+$/i.test(url.pathname)) for(const extension of ['.tsx','.ts']) {
   const file=new URL(url.href+extension); if(fs.existsSync(file)) return next(file.href,context);
  }
  return next(specifier,context);
 },
 load(url,context,next) {
  if(url.endsWith('.tsx')) return {format:'module',shortCircuit:true,source:ts.transpileModule(fs.readFileSync(new URL(url),'utf8'),{
   compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
  }).outputText};
  return next(url,context);
 }
});
const {AutomationActivityPanel,AutomationActivityDetailsContent,AutomationActivityTimeline}=await import('../src/components/automation/automation-activity-details.tsx');
const {describeRule}=await import('../src/lib/automation/rule-text.ts');
const item={key:'private-key',id:'private-instance',storage:'general',title:'Alokasi pendapatan',status:'review_required',latestResultStatus:'posted',
 triggerSource:'transaction_posted',categoryId:null,at:'2026-10-08T15:34:00Z',amount:'100000',currency:'IDR',exponent:0,
 context:'Transaksi Pemasukan',sourceAmount:'1000000',sourceCurrency:'IDR',sourceExponent:0,sourceKind:'income',sourceAt:'2026-10-08T15:34:00Z',
 percentageBps:1000,needsAmount:false,canPost:false,canSkip:false,resultId:'private-result',rootId:'private-root',failure:null,actionMeaning:'Pengeluaran'};
const allocation={assessmentId:'private-assessment',proposalId:'private-proposal',storage:'general',instanceId:item.id,state:'additional',currency:'IDR',exponent:0,
 percentageBps:1000,sourceMinor:'1300000',targetMinor:'130000',recognizedMinor:'100000',differenceMinor:'30000',sourceVoided:false,reason:'Transaksi pemicu berubah.',
 actionKind:'expense',sourceName:'BNI',destinationName:null,originalMinor:'100000',adjustmentMinor:'0',sourceAt:item.sourceAt,proposalStatus:'pending',confirmedFees:null};
const render=(patch={},status='Perlu penyesuaian')=>renderToStaticMarkup(React.createElement(AutomationActivityDetailsContent,{item:{...item,...patch},status}));

test('read-only popup preserves allocation review amounts and provenance without editing or exposing identifiers',()=>{
 const output=render({allocation});
 for(const text of ['Rp1.300.000','Rp130.000','Rp100.000','Rp30.000','Target (10%)','Terhubung dengan transaksi pemicu.','riwayat koreksi']) assert.ok(output.includes(text),text);
 assert.doesNotMatch(output,/private-|<input|<button|<details|<summary|<form/);
});

test('all Automation sources share read-only runtime details; skipped unknown amounts stay non-editable',()=>{
 for(const storage of ['schedule','income_event','general']) {
  const pending=render({storage,amount:null,needsAmount:true,canPost:true},'Perlu konfirmasi');
  assert.match(pending,/Diisi saat konfirmasi/); assert.doesNotMatch(pending,/<input|<form/);
  const skipped=render({storage,status:'skipped',amount:null,needsAmount:true,canPost:false},'Dilewati');
  assert.match(skipped,/Dilewati/); assert.doesNotMatch(skipped,/Diisi saat konfirmasi|<input/);
 }
});

test('details live in the shared panel, so a phone Back closes them; nothing is posted from there',()=>{
 const output=renderToStaticMarkup(React.createElement(AutomationActivityPanel,{item:{...item,status:'pending_confirmation',resultId:null},status:'Perlu konfirmasi'}));
 assert.match(output,/class="detail-panel automation-activity"/);
 assert.doesNotMatch(output,/<dialog|<details|<summary|Konfirmasi &amp; catat|Lewati/);
});

test('rules read as plain schedules, routes and amounts',()=>{
 const book={assets:{a:{name:'BCA',currency:'IDR',exponent:0},b:{name:'Cadangan',currency:'IDR',exponent:0}},categories:{},runs:{}};
 const rule=(schedule,action)=>({triggerSource:'time',input:{title:'x',conditions:[],conditionMode:'ALL',execution:'automatic',trigger:{namespace:'time',schedule:{startOn:'2026-01-01',localTime:'08:00',...schedule}},actions:[{charges:[],...action}]}});
 const asset=id=>({strategy:'configured_asset',assetId:id});
 const move=describeRule(rule({frequency:'monthly_day',monthDay:26},{kind:'transfer',source:asset('a'),destination:asset('b'),amount:{strategy:'fixed',amountMinor:'1000000',currency:'IDR'}}),book);
 assert.deepEqual([move.runs,move.time,move.route,move.fixed,move.asks],['Setiap tanggal 26','08.00','BCA → Cadangan','Rp1.000.000',false]);
 const share=describeRule({triggerSource:'transaction_posted',input:{title:'x',conditions:[],conditionMode:'ALL',execution:'confirm_before_execute',trigger:{namespace:'transaction_posted',activityKind:'income'},actions:[{kind:'expense',charges:[],source:{strategy:'trigger_destination_asset'},amount:{strategy:'percentage_of_trigger',percentageBps:1050}}]}},book);
 assert.deepEqual([share.runs,share.time,share.fixed,share.amount,share.asks],['Setiap pemasukan',null,null,'10,5% dari transaksi',true]);
 assert.equal(describeRule(rule({frequency:'weekly',weekday:5},{kind:'expense',source:asset('a'),amount:{strategy:'confirm_at_runtime'}}),book).runs,'Setiap Jumat');
});

test('a switch that fails to save returns to its place',()=>{
 const source=fs.readFileSync(new URL('../src/components/automation/automation-rules-section.tsx',import.meta.url),'utf8');
 assert.match(source,/\.then\(\(saved\) => \{ if \(!saved\) setChosen\(null\); \}\)/);
});

test('a row opens its details from anywhere except its own controls',()=>{
 const inspector=fs.readFileSync(new URL('../src/components/shared/ui/inspector.tsx',import.meta.url),'utf8');
 assert.match(inspector,/target\.closest\("a,button,input,select,textarea,summary"\)\) return;/);
});

test('acknowledged source void keeps cancellation, original amount and unresolved excess readable',()=>{
 const output=render({review:{financialState:'source_voided',attention:'reviewed',reviewedAt:'2026-10-10T03:00:00Z',decision:'acknowledged',sourceStatus:'voided',originalSourceMinor:'1000000',ruleVersion:1},
  allocation:{...allocation,state:'excess',sourceMinor:'1100000',sourceVoided:true,targetMinor:'0',recognizedMinor:'140000',adjustmentMinor:'40000',differenceMinor:'-140000'}});
 for(const text of ['Sumber dibatalkan','Sudah ditinjau','Pemasukan awal','Rp1.000.000','Pemasukan terakhir sebelum pembatalan','Rp1.100.000','Pemasukan efektif','Rp0','Rp140.000'])assert.ok(output.includes(text),text);
 assert.doesNotMatch(output,/Alokasi sesuai|Pemasukan terkini|Dana dikembalikan/);
 assert.match(output,/Tidak ada refund atau pembatalan otomatis/);
});

test('timeline separates persisted source, financial, assessment and review events in a collapsed disclosure',()=>{
 const timeline=[{id:'source',at:'2026-10-08T15:34:00Z',kind:'source',title:'Pemasukan sumber dicatat',description:'Rp1.000.000'},
  {id:'posting',at:'2026-10-08T15:35:00Z',kind:'financial',title:'Hasil awal dicatat',description:'Rp100.000'},
  {id:'assessment',at:'2026-10-10T02:00:00Z',kind:'assessment',title:'Alokasi dinilai',description:'Bukan pergerakan kas.'},
  {id:'review',at:'2026-10-10T03:00:00Z',kind:'review',title:'Sudah ditinjau',description:'Tidak mengubah transaksi.'}];
 const output=renderToStaticMarkup(React.createElement(AutomationActivityTimeline,{detail:{timeline,timelineNote:'Hanya peristiwa tersimpan.'}}));
 assert.match(output,/aria-expanded="false"/);assert.match(output,/data-expanded="false"/);
 assert.ok(output.indexOf('Pemasukan sumber dicatat')<output.indexOf('Hasil awal dicatat'));
 assert.ok(output.indexOf('Hasil awal dicatat')<output.indexOf('Alokasi dinilai'));
 assert.ok(output.indexOf('Alokasi dinilai')<output.indexOf('Sudah ditinjau'));
 for(const text of ['Riwayat aktivitas','Peristiwa sumber','Transaksi keuangan','Assessment / usulan','Tinjauan owner','Hanya peristiwa tersimpan.'])assert.ok(output.includes(text),text);
});

test('source changed after assessment shows live source separately from historical assessment amounts',()=>{
 const output=render({allocation,review:{financialState:'assessment_stale',attention:'needs_review',assessmentStale:true,originalSourceMinor:'1000000',lastSourceMinor:'1400000',sourceStatus:'posted',sourceCurrency:'IDR',sourceExponent:0}});
 for(const text of ['Nominal sumber terkini','Rp1.400.000','Pemasukan saat assessment','Rp1.300.000','Target saat assessment','Selisih saat assessment','sebelum perubahan terbaru'])assert.ok(output.includes(text),text);
 assert.doesNotMatch(output,/Pemasukan terkini|Alokasi sesuai/);
});
