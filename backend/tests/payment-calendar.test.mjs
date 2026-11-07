import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/payment-calendar.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
const {buildCalendar,isDay,addDays}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const TODAY='2026-11-07';
const bill=(id,{createdDay='2026-11-01',dueDate=null,amount=100000,paid=0}={})=>({id,reference:'F-'+id,label:'Facture '+id,party:'Boucherie',kind:'SUPPLIER',amount,paid,createdDay,dueDate});

test('dates: real calendar days only, month and year rollover',()=>{
 assert.equal(isDay('2026-02-28'),true);assert.equal(isDay('2026-02-30'),false);assert.equal(isDay('7/11/2026'),false);assert.equal(isDay(null),false);
 assert.equal(addDays('2026-12-20',30),'2027-01-19');
});

test('statuses from due date, paid bills and estimated due dates',()=>{
 const {items}=buildCalendar([
  bill('late',{dueDate:'2026-11-01'}),bill('today',{dueDate:TODAY}),bill('soon',{dueDate:'2026-11-14'}),
  bill('later',{dueDate:'2026-11-15'}),bill('paid',{dueDate:'2026-11-01',paid:100000}),bill('noDue',{createdDay:'2026-10-20'}),
 ],TODAY,30);
 const by=Object.fromEntries(items.map(i=>[i.id,i]));
 assert.equal(by.late.status,'OVERDUE');assert.equal(by.late.daysFromToday,-6);
 assert.equal(by.today.status,'TODAY');assert.equal(by.soon.status,'SOON');assert.equal(by.later.status,'UPCOMING');
 assert.equal(by.paid.status,'PAID');assert.equal(by.paid.remaining,0);
 assert.equal(by.noDue.estimated,true);assert.equal(by.noDue.due,'2026-11-19');assert.equal(by.late.estimated,false);
 assert.deepEqual(items.map(i=>i.due),[...items.map(i=>i.due)].sort());
});

test('totals count only what remains to pay',()=>{
 const {totals}=buildCalendar([
  bill('late',{dueDate:'2026-11-01',amount:50000,paid:20000}),bill('week',{dueDate:'2026-11-10',amount:40000}),
  bill('month',{dueDate:'2026-12-01',amount:10000}),bill('far',{dueDate:'2027-02-01',amount:5000}),bill('paid',{dueDate:'2026-11-09',amount:9000,paid:9000}),
 ],TODAY,30);
 assert.equal(totals.overdue,30000);assert.equal(totals.next7,40000);assert.equal(totals.next30,50000);assert.equal(totals.unpaid,85000);
 assert.equal(totals.unpaidCount,4);assert.equal(totals.overdueCount,1);assert.equal(totals.estimatedCount,0);
});
