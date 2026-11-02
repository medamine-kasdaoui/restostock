import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/lib/cash-forecast.ts', import.meta.url),'utf8');
const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {cashForecast} = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const now = '2026-11-02T23:30:00.000Z';
const ago = n => new Date(Date.parse(now)-n*86400000).toISOString();
const cash = (days,amount) => ({date:ago(days),amount,method:'CASH'});
test('learns constant cash flow, excludes transfers, keeps local dates and anchors today',()=>{
  const flows = Array.from({length:63},(_,i)=>cash(i+1,1000));
  flows.push(cash(0,3300),{date:ago(1),amount:800000,method:'TRANSFER'});
  const f = cashForecast(flows,90000,now,'Africa/Tunis');
  assert.equal(f.history.at(-1).date,'2026-11-03');
  assert.equal(f.history.at(-2).balance,86700);
  assert.deepEqual(f.future.map(p=>p.balance),[91000,92000,93000,94000,95000,96000,97000]);
  assert.equal(f.future.at(-1).date,'2026-11-10');
});
test('short or stale history produces no projection',()=>{
  for(const flows of [[],[cash(0,500)],Array.from({length:30},(_,i)=>cash(i+20,100))]){
    assert.equal(cashForecast(flows,0,now,'Africa/Tunis').future.length,0);
  }
});
test('variable history produces ordered uncertainty bounds',()=>{
  const flows = Array.from({length:60},(_,i)=>cash(i+1,(i%3-1)*1000));
  const f = cashForecast(flows,0,now,'Africa/Tunis');
  assert.ok(f.future.every(p=>p.lower<=p.balance && p.balance<=p.upper));
  assert.ok(f.future.some(p=>p.upper>p.lower));
});
