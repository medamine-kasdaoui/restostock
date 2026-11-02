import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/finance-health.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
const {computeHealth,gradeOf}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const NOW='2026-11-02T12:00:00.000Z';
const ago=d=>new Date(Date.parse(NOW)-d*86400000).toISOString();
const base={now:NOW,cash:0,receivable:0,payable:0,sales:0,losses:0,missingLossCosts:0,refundable:0,flows:[],records:[]};
const bill=(id,days,amount,party='Marché',kind='EXPENSE',paid=amount)=>({id,reference:'R-'+id,label:'Achat '+id,party,amount,paid,kind,status:paid>=amount?'PAID':'DUE',date:ago(days)});

test('no data gives no global score instead of a misleading one',()=>{
 const r=computeHealth(base);
 assert.equal(r.score,null);assert.equal(r.grade,null);assert.ok(r.coverage<50);
 assert.deepEqual(r.anomalies,[]);
});

test('healthy restaurant scores high; empty cash with debts scores low',()=>{
 const flows=[];
 for(let d=1;d<=60;d++){flows.push({id:'i'+d,date:ago(d),amount:100000,method:'CASH'});flows.push({id:'o'+d,date:ago(d),amount:-70000,method:'CASH'});}
 const good=computeHealth({...base,cash:3000000,sales:6000000,losses:30000,flows});
 assert.ok(good.score>=80,`score ${good.score}`);assert.equal(good.grade,'EXCELLENT');assert.equal(good.coverage,100);
 const bad=computeHealth({...base,cash:0,payable:500000,receivable:900000,sales:6000000,losses:900000,flows:flows.map(f=>f.amount<0?{...f,amount:-150000}:f)});
 assert.ok(bad.score<40,`score ${bad.score}`);assert.equal(bad.grade,'CRITICAL');
 assert.equal(bad.factors.find(f=>f.id==='runway').score,0);
});

test('grades follow thresholds',()=>{
 assert.deepEqual([95,80,79,60,59,40,39,0].map(gradeOf),['EXCELLENT','EXCELLENT','GOOD','GOOD','FRAGILE','FRAGILE','CRITICAL','CRITICAL']);
});

test('detects unusual amount, duplicate and old balances, ignoring cancelled orders',()=>{
 const records=[
  ...[80,70,60,50,40,35].map((d,i)=>bill('e'+i,d,20000+i*500)),
  bill('big',5,150000),
  bill('d1',10,42000,'Boucherie El Amen','SUPPLIER'),bill('d2',8,42000,' boucherie el amen ','SUPPLIER'),
  {id:'c1',reference:'CMD-1',label:'Commande n° 1',party:'Client',amount:50000,paid:0,kind:'CLIENT',status:'READY',date:ago(70)},
  {id:'c2',reference:'CMD-2',label:'Commande n° 2',party:'Client',amount:50000,paid:0,kind:'CLIENT',status:'REJECTED',date:ago(70)},
  bill('p1',45,30000,'Fromagerie','SUPPLIER',0),
 ];
 const {anomalies}=computeHealth({...base,records,refundable:12000});
 const ids=anomalies.map(a=>a.id);
 assert.ok(ids.includes('unusual-big'));
 assert.equal(anomalies.find(a=>a.id==='unusual-big').severity,'high');
 assert.ok(ids.includes('duplicate-d2'));assert.ok(!ids.includes('duplicate-d1'));
 assert.ok(ids.includes('receivable-c1'));assert.ok(!ids.includes('receivable-c2'));
 assert.ok(ids.includes('payable-p1'));assert.ok(ids.includes('cancelled-paid'));
 assert.equal(anomalies[0].severity,'high');
});

test('flags an unusual cash day in the last two weeks',()=>{
 const flows=[];
 for(let d=1;d<=40;d++)flows.push({id:'f'+d,date:ago(d),amount:(d%2?1:-1)*20000+d*100,method:'CASH'});
 flows.push({id:'peak',date:ago(3),amount:-400000,method:'CASH'});
 flows.push({id:'old',date:ago(30),amount:-400000,method:'CASH'});
 const ids=computeHealth({...base,cash:500000,flows}).anomalies.filter(a=>a.type==='CASH_DAY').map(a=>a.date.slice(0,10));
 assert.deepEqual(ids,[ago(3).slice(0,10)]);
});
