import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/finance-core.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022}}).outputText;
const {minor,parseAmount,summarizeFlows,csvCell}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('TND: exact millimes and invalid amounts',()=>{
 assert.equal(minor(0.1+0.2),300);assert.equal(parseAmount('48.125'),48125);
 for(const v of ['-1','0','1.0001','1e3',null,10])assert.throws(()=>parseAmount(v));
 assert.throws(()=>parseAmount('1.5',0));
});
test('period flows and all-time cash are distinct; transfers do not change cash',()=>{
 const flows=[
 {id:'1',date:'2026-01-01',amount:100000,method:'CASH'},
 {id:'2',date:'2026-02-02',amount:48000,method:'CASH'},
 {id:'3',date:'2026-02-03',amount:-18000,method:'CASH'},
 {id:'4',date:'2026-02-04',amount:-10000,method:'TRANSFER'},
 {id:'5',date:'2026-03-01',amount:999999,method:'CASH'},
 ];
 const s=summarizeFlows(flows,'2026-02-01','2026-03-01');
 assert.equal(s.incoming,48000);assert.equal(s.outgoing,28000);assert.equal(s.net,20000);assert.equal(s.cash,130000);assert.equal(s.flows.length,3);
});
test('payment reversal reduces cash without counting twice as income',()=>{
 const s=summarizeFlows([{date:'2026-02-02',amount:48000,method:'CASH'},{date:'2026-02-03',amount:-48000,method:'CASH'}],'2026-02-01','2026-03-01');
 assert.equal(s.net,0);assert.equal(s.cash,0);
});
test('CSV escapes quotes and spreadsheet formulas',()=>{
 assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('A"B'),'"A""B"');
});
