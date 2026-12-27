import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readableMoneyMarkup} from './rendered-money.mjs';

registerHooks({
 resolve(specifier, context, next) {
  const url = specifier.startsWith('@/') ? new URL('../src/'+specifier.slice(2),import.meta.url)
   : specifier.startsWith('.') && context.parentURL ? new URL(specifier,context.parentURL) : null;
  if(url && !/\.[a-z]+$/i.test(url.pathname)) for(const extension of ['.tsx','.ts']) {
   const file = new URL(url.href+extension); if(fs.existsSync(file)) return next(file.href,context);
  }
  return next(specifier,context);
 },
 load(url, context, next) {
  if(url.endsWith('.tsx')) return {format:'module',shortCircuit:true,source:ts.transpileModule(fs.readFileSync(new URL(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
  return next(url,context);
 }
});
const {ListFilterControl} = await import('../src/components/shared/list/list-filter-control.tsx');
const {ListToolbar} = await import('../src/components/shared/list/list-toolbar.tsx');
const {ListSortControl} = await import('../src/components/shared/list/list-sort-control.tsx');
const {AutomationConfirmButton} = await import('../src/components/automation-confirm-button.tsx');
const html = (component,props) => readableMoneyMarkup(renderToStaticMarkup(React.createElement(component,props)));

test('mobile filter renders one labeled native control, with all existing choices reachable',()=>{
 const output=html(ListFilterControl,{value:'expense',onChange:()=>{},label:'Jenis',options:[{value:'all',label:'Semua'},{value:'expense',label:'Pengeluaran'},{value:'income',label:'Pemasukan'},{value:'transfer',label:'Transfer'}]});
 assert.equal((output.match(/<select/g)||[]).length,1); assert.doesNotMatch(output,/<button/);
 assert.equal((output.match(/<option/g)||[]).length,4); assert.match(output,/selected=""[^>]*>Pengeluaran/);
 assert.match(output,/<label[^>]*for=/);
});

test('toolbar keeps current sort visible and exposes active secondary options in closed summary',()=>{
 const output=html(ListToolbar,{label:'Filter transaksi',activeOptions:'Koreksi ditampilkan',options:React.createElement('label',null,React.createElement('input',{type:'checkbox',defaultChecked:true}),'Koreksi'),children:React.createElement(ListSortControl,{direction:'asc',setDirection:()=>{}})});
 assert.ok(output.indexOf('<select')<output.indexOf('Opsi tampilan'));
 assert.match(output,/selected=""[^>]*>Terlama/); assert.match(output,/Koreksi ditampilkan/);
 assert.match(output,/aria-expanded="false"/); assert.equal((output.match(/type="checkbox"/g)||[]).length,1);
});

test('one visibility checkbox stays directly visible alongside sorting without a disclosure',()=>{
 const output=html(ListToolbar,{label:'Riwayat',visibility:React.createElement('label',{className:'finance-history-toggle'},React.createElement('input',{type:'checkbox',defaultChecked:true}),'Tampilkan koreksi & pembatalan'),children:React.createElement(ListSortControl,{direction:'desc',setDirection:()=>{}})});
 assert.equal((output.match(/type="checkbox"/g)||[]).length,1);
 assert.match(output,/checked=""/); assert.match(output,/selected=""[^>]*>Terbaru/);
 assert.doesNotMatch(output,/Opsi tampilan|disclosure-content|aria-expanded/);
});

test('complex toolbar options still disclose rather than being automatically flattened',()=>{
 const output=html(ListToolbar,{label:'Riwayat',options:React.createElement(React.Fragment,null,
  React.createElement('label',null,React.createElement('input',{type:'checkbox'}),'Koreksi'),
  React.createElement('label',null,React.createElement('input',{type:'checkbox'}),'Detail tambahan'))});
 assert.match(output,/Opsi tampilan/); assert.match(output,/aria-expanded="false"/);
 assert.equal((output.match(/type="checkbox"/g)||[]).length,2);
});

test('mobile confirmation has concise text, descriptive accessible name and native button safety props',()=>{
 const output=html(AutomationConfirmButton,{disabled:true,onClick:()=>{}});
 assert.match(output,/type="button"/); assert.match(output,/disabled=""/);
 assert.match(output,/aria-label="Konfirmasi dan catat transaksi"/);
 assert.match(output,/>Konfirmasi<\/button>/); assert.doesNotMatch(output,/Konfirmasi &amp; catat/);
});

test('confirmation keeps supplied loading and retry feedback',()=>{
 assert.match(html(AutomationConfirmButton,{children:React.createElement('span',{role:'status'},'Mencatat…')}),/role="status"[^>]*>Mencatat…/);
 assert.match(html(AutomationConfirmButton,{children:'Coba lagi'}),/>Coba lagi<\/button>/);
});

test('a waiting confirmation asks for its amount first, then confirms, then skips; a phone row has one button',()=>{
 const source=fs.readFileSync(new URL('../src/components/automation/automation-workspace.tsx',import.meta.url),'utf8');
 assert.match(source,/\{amountField\(item\)\}<AutomationConfirmButton/);
 assert.match(source,/item\.canPost \? phone\s*\? <button[^>]*aria-haspopup="dialog"/);
 assert.match(source,/item\.canSkip && !phone && <button/);
});
