// Explicit integration test for RestoStock Trace: needs MongoDB and Ganache (npm run ganache + npm run deploy in blockchain/).
// Signs with Ganache's unlocked accounts 5, 6 and 7 (no private key here). Everything created is removed in finally.
require('reflect-metadata');
require('@next/env').loadEnvConfig(process.cwd());
const ts=require('typescript'),fs=require('node:fs');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),mongoose=require('mongoose');
const {JsonRpcProvider,Contract,ZeroHash,hexlify,toUtf8Bytes}=require('ethers');
const {connectDb}=require('../src/lib/db.ts');
const {loadEnv}=require('../src/lib/env.ts');
const trace=require('../src/services/trace.ts');
const {loadDeployment}=require('../src/services/trace-chain.ts');
const {OrganizationModel}=require('../src/models/organization.ts');
const {TraceLotModel}=require('../src/models/trace-lot.ts');
const {TraceDocumentModel}=require('../src/models/trace-document.ts');
const {TraceWalletModel}=require('../src/models/trace-wallet.ts');
const {AuditLogModel}=require('../src/models/audit-log.ts');

const org=(type,name)=>({organizationId:randomUUID(),organizationName:name,organizationType:type,userId:randomUUID(),membershipId:randomUUID(),firstName:'Test',lastName:'Trace',role:type==='SUPPLIER'?'FOURNISSEUR':'PATRON',
  permissions:type==='SUPPLIER'?['supplier.orders.manage']:['purchase.receive','settings.update']});
const supplier=org('SUPPLIER','Trace test fournisseur'),restaurant=org('RESTAURANT','Trace test restaurant'),otherRestaurant=org('RESTAURANT','Trace test autre restaurant');
const all=[supplier,restaurant,otherRestaurant];
const file=(name,text,type='application/pdf')=>new File([text],name,{type});
/** Revert attendu : message du require() du contrat. */
async function reverts(promise,reason){await assert.rejects(promise,e=>{assert.match(String(e.reason??e.shortMessage??e.message),new RegExp(reason));return true;});}

(async()=>{
 await connectDb();await Promise.all([TraceLotModel.init(),TraceWalletModel.init()]);
 const deployment=loadDeployment();
 const provider=new JsonRpcProvider(loadEnv().trace.rpcUrl,deployment.chainId,{staticNetwork:true});
 const [admin,sSigner,rSigner,oSigner]=await Promise.all([0,5,6,7].map(i=>provider.getSigner(i)));
 const as=signer=>new Contract(deployment.address,deployment.abi,signer);
 const sAddr=await sSigner.getAddress();
 try{
  await OrganizationModel.create(all.map(a=>({_id:a.organizationId,type:a.organizationType,name:a.organizationName,status:'ACTIVE',slug:'trace-test-'+a.organizationId})));
  await (await as(admin).setSupplierAuthorization(sAddr,true)).wait();

  // 1. Comptes MetaMask lies par signature ; une signature d'un autre compte est refusee.
  for(const [auth,signer] of [[supplier,sSigner],[restaurant,rSigner],[otherRestaurant,oSigner]]){
   const address=await signer.getAddress();
   const {message}=await trace.getWallet(auth,address);
   if(auth===supplier)await assert.rejects(()=>trace.linkWallet(auth,{address,signature:'0x'+'1'.repeat(130)}));
   if(auth===supplier)await assert.rejects(()=>trace.linkWallet(auth,{address,signature:'0x'.padEnd(132,'0')}));
   // Ganache n'a pas personal_sign (MetaMask oui) : eth_sign applique le meme prefixe EIP-191.
   const signature=await provider.send('eth_sign',[address,hexlify(toUtf8Bytes(message))]);
   const linked=await trace.linkWallet(auth,{address,signature});
   assert.equal(linked.address,address);
  }
  assert.equal((await trace.getWallet(supplier)).authorizedSupplier,true);
  assert.ok((await trace.listRestaurants(supplier)).some(r=>r.id===restaurant.organizationId));
  await assert.rejects(()=>trace.listRestaurants(restaurant));

  // 2. Le fournisseur cree le lot (MongoDB) puis l'enregistre sur la blockchain.
  const form=new FormData();
  for(const [k,v] of Object.entries({lotCode:'TEST-'+randomUUID().slice(0,8),productName:'Fromage frais',quantity:'12',unit:'kg',origin:'Cap Bon',productionDate:'2026-11-01',expiryDate:'2026-11-20',storage:'0 à 4 °C',restaurantOrganizationId:restaurant.organizationId}))form.set(k,v);
  form.append('documents',file('certificat.pdf','certificat sanitaire'));
  await assert.rejects(()=>trace.createLot(restaurant,form));
  const lot=await trace.createLot(supplier,form);
  assert.equal(lot.status,'DRAFT');assert.equal(lot.documents.length,1);assert.match(lot.documents[0].sha256,/^0x[0-9a-f]{64}$/);
  const registered=await (await as(sSigner).registerLot(lot.chainLotId,lot.restaurant.address,[lot.documents[0].sha256])).wait();
  let synced=await trace.syncLot(supplier,lot.id,{txHash:registered.hash});
  assert.equal(synced.status,'REGISTERED');assert.equal(synced.documents[0].anchored,true);assert.equal(synced.transactions.register.hash,registered.hash);assert.equal(synced.chainMismatch,null);

  // 3. Impossible de recevoir avant l'expedition (contrat), ni de deposer le PV de reception (service).
  await reverts(as(rSigner).confirmReceipt.staticCall(lot.chainLotId,ZeroHash),'Lot pas encore expedie');
  const early=new FormData();early.set('step','RECEIVE');early.set('document',file('pv.pdf','pv'));
  await assert.rejects(()=>trace.addStepDocument(restaurant,lot.id,early),/expédié/);

  // 4. Expedition avec bon de livraison, par le seul fournisseur createur.
  const ship=new FormData();ship.set('step','SHIP');ship.set('document',file('bon-livraison.pdf','bon de livraison'));
  await assert.rejects(()=>trace.addStepDocument(restaurant,lot.id,ship));
  const shipDoc=await trace.addStepDocument(supplier,lot.id,ship);
  await reverts(as(rSigner).markShipped.staticCall(lot.chainLotId,shipDoc.sha256),'Reserve au fournisseur du lot');
  const shipped=await (await as(sSigner).markShipped(lot.chainLotId,shipDoc.sha256)).wait();
  synced=await trace.syncLot(restaurant,lot.id,{txHash:shipped.hash});
  assert.equal(synced.status,'SHIPPED');

  // 5. Un autre restaurant ne peut pas confirmer : ni sur la blockchain, ni dans l'API.
  await reverts(as(oSigner).confirmReceipt.staticCall(lot.chainLotId,ZeroHash),'Reserve au restaurant destinataire');
  await assert.rejects(()=>trace.getLot(otherRestaurant,lot.id),/introuvable|not found/i);
  const other=new FormData();other.set('step','RECEIVE');other.set('document',file('pv.pdf','pv'));
  await assert.rejects(()=>trace.addStepDocument(otherRestaurant,lot.id,other));
  // Le hash d'une transaction d'un autre lot ne fait pas avancer celui-ci.
  const foreignTx=(await (await as(admin).setSupplierAuthorization(sAddr,true)).wait()).hash;
  await assert.rejects(()=>trace.syncLot(restaurant,lot.id,{txHash:foreignTx}),/sans rapport/);

  // 6. Reception confirmee par le restaurant destinataire, avec PV.
  const receive=new FormData();receive.set('step','RECEIVE');receive.set('document',file('pv-reception.pdf','pv de reception'));
  const pv=await trace.addStepDocument(restaurant,lot.id,receive);
  const received=await (await as(rSigner).confirmReceipt(lot.chainLotId,pv.sha256)).wait();
  synced=await trace.syncLot(restaurant,lot.id,{txHash:received.hash});
  assert.equal(synced.status,'RECEIVED');assert.equal(synced.documents.length,3);assert.ok(synced.documents.every(d=>d.anchored));assert.equal(synced.chainMismatch,null);
  assert.ok(synced.transactions.register&&synced.transactions.ship&&synced.transactions.receive);

  // 7. Documents prives, historique public sans notes ni contenu.
  const doc=await trace.downloadDocument(restaurant,synced.documents[0].id);assert.equal(doc.content.toString(),'certificat sanitaire');
  await assert.rejects(()=>trace.downloadDocument(otherRestaurant,synced.documents[0].id));
  const pub=await trace.publicLot(lot.id);
  assert.equal(pub.status,'RECEIVED');assert.equal(pub.contract.address,deployment.address);assert.equal('notes' in pub,false);assert.equal(pub.supplier.name,supplier.organizationName);
  assert.ok(await AuditLogModel.countDocuments({organizationId:{$in:all.map(a=>a.organizationId)},action:/^TRACE_/})>=6);
  console.log('PASS: wallet linking by signature, lot draft + documents in MongoDB, register/ship/receive signed on Ganache and verified from receipts, document hashes anchored, other restaurant refused (contract + API), reception before shipping refused, foreign tx refused, private documents, public history.');
 }finally{
  const ids=all.map(a=>a.organizationId);
  const lots=await TraceLotModel.find({supplierOrganizationId:supplier.organizationId},{_id:1}).lean();
  await TraceDocumentModel.deleteMany({lotId:{$in:lots.map(l=>l._id)}});
  await TraceLotModel.deleteMany({supplierOrganizationId:supplier.organizationId});
  await TraceWalletModel.deleteMany({_id:{$in:ids}});
  await AuditLogModel.deleteMany({organizationId:{$in:ids}});
  await OrganizationModel.deleteMany({_id:{$in:ids}});
  await (await as(admin).setSupplierAuthorization(sAddr,false)).wait().catch(()=>{});
  await mongoose.disconnect();provider.destroy();
 }
})().catch(e=>{console.error(e.name,e.message);process.exitCode=1;});
