import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,totals,settle} from './finance';
test('Les paiements fournisseurs ne sont décomptés qu’une fois',()=>{const s=seed();const t=totals(s.entries,s.opening);const expenses=s.entries.filter(e=>e.kind!=='client').reduce((n,e)=>n+e.paid,0);assert.equal(t.outgoing,expenses)});
test('La caisse exclut les virements et inclut son fond initial',()=>{const s=seed();const expected=200000+s.entries.filter(e=>e.method==='Espèces').reduce((n,e)=>n+(e.kind==='client'?e.paid:-e.paid),0);assert.equal(totals(s.entries,s.opening).cash,expected)});
test('Régler deux fois une opération ne duplique pas le règlement ni le journal',()=>{const s=seed();const e=s.entries.find(e=>e.paid<e.amount)!;const once=settle(s,e.id);const twice=settle(once,e.id);assert.deepEqual(twice,once);assert.equal(once.entries.find(x=>x.id===e.id)!.paid,e.amount)});
test('Les créances prennent en compte les paiements partiels',()=>{const s=seed();assert.equal(totals(s.entries).receivable,450000)});
