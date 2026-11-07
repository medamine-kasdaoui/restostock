// Explicit integration test: supplier payment calendar on MongoDB. Temporary organisation; everything removed in finally.
require('reflect-metadata');
require('@next/env').loadEnvConfig(process.cwd());
const ts=require('typescript'),fs=require('node:fs');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),mongoose=require('mongoose');
const {connectDb}=require('../src/lib/db.ts');
const {createEntry,payEntry}=require('../src/services/finance.ts');
const {supplierPaymentCalendar,setDueDate}=require('../src/services/finance-calendar.ts');
const {FinanceEntryModel}=require('../src/models/finance-entry.ts');
const {AuditLogModel}=require('../src/models/audit-log.ts');
const auth={organizationId:randomUUID(),organizationName:'Calendar test',organizationType:'RESTAURANT',userId:randomUUID(),membershipId:randomUUID(),firstName:'Test',lastName:'Calendar',role:'PATRON',permissions:['analytics.view','payments.record']};
const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+d*86400000));
const bill=(ref,extra)=>createEntry(auth,{idempotencyKey:randomUUID(),kind:'SUPPLIER',label:'Achat '+ref,party:'Boucherie El Amen',category:'Stock',reference:ref,amount:'100.000',...extra});
(async()=>{await connectDb();await FinanceEntryModel.init();try{
 const late=await bill('CAL-LATE',{dueDate:day(-3)});
 const soon=await bill('CAL-SOON',{dueDate:day(2)});
 const noDue=await bill('CAL-ESTIMATED');
 await createEntry(auth,{idempotencyKey:randomUUID(),kind:'CASH_IN',label:'Apport',party:'Patron',category:'Caisse',reference:'CAL-CASH',amount:'150.000',dueDate:day(1)});
 await assert.rejects(()=>bill('CAL-BAD',{dueDate:'2026-02-30'}),/Échéance invalide/);
 assert.equal((await FinanceEntryModel.findOne({organizationId:auth.organizationId,reference:'CAL-CASH'}).lean()).dueDate,null);

 let cal=await supplierPaymentCalendar(auth);
 const by=r=>cal.items.find(i=>i.reference===r);
 assert.equal(cal.items.length,3);assert.equal(cal.today,day(0));
 assert.equal(by('CAL-LATE').status,'OVERDUE');assert.equal(by('CAL-SOON').status,'SOON');
 assert.equal(by('CAL-ESTIMATED').estimated,true);assert.equal(by('CAL-ESTIMATED').due,day(30));
 assert.equal(cal.totals.overdue,100000);assert.equal(cal.totals.next7,100000);assert.equal(cal.totals.estimatedCount,1);

 await setDueDate(auth,noDue._id,{dueDate:day(0)});
 await assert.rejects(()=>setDueDate(auth,noDue._id,{dueDate:'demain'}),/Échéance invalide/);
 await assert.rejects(()=>setDueDate({...auth,organizationId:randomUUID()},noDue._id,{dueDate:day(1)}));
 await assert.rejects(()=>setDueDate({...auth,permissions:['payments.record']},noDue._id,{dueDate:day(1)}));
 await assert.rejects(()=>supplierPaymentCalendar({...auth,permissions:['payments.record']}));
 await payEntry(auth,late._id,{idempotencyKey:randomUUID(),amount:'40.000',method:'TRANSFER'});
 cal=await supplierPaymentCalendar(auth);
 assert.equal(by('CAL-ESTIMATED').status,'TODAY');assert.equal(by('CAL-ESTIMATED').estimated,false);
 assert.equal(by('CAL-LATE').remaining,60000);assert.equal(cal.totals.overdue,60000);assert.equal(cal.totals.next7,200000);
 await setDueDate(auth,noDue._id,{dueDate:null});
 cal=await supplierPaymentCalendar(auth);assert.equal(by('CAL-ESTIMATED').estimated,true);
 assert.equal(await AuditLogModel.countDocuments({organizationId:auth.organizationId,action:'FINANCE_DUE_DATE_CHANGED'}),2);
 console.log('PASS: due date on creation (validated, bills only), overdue / soon / estimated statuses, totals of what remains, due date change and reset, partial payment, organization isolation, permissions, audit.');
}finally{await FinanceEntryModel.deleteMany({organizationId:auth.organizationId});await AuditLogModel.deleteMany({organizationId:auth.organizationId});await mongoose.disconnect();}})().catch(e=>{console.error(e.name,e.message);process.exitCode=1;});
