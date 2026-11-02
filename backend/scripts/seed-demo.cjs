// Local demo accounts only. Password resets require an explicit flag and SEED_PASSWORD.
require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
require('@next/env').loadEnvConfig(root);
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, experimentalDecorators: true, emitDecoratorMetadata: true },
}).outputText, file);
const mongoose = require('mongoose');
const { UserModel } = require('../src/models/user.ts');
const { OrganizationModel } = require('../src/models/organization.ts');
const { MembershipModel } = require('../src/models/membership.ts');
const { RestaurantSettingsModel } = require('../src/models/restaurant-settings.ts');
const { hashPassword } = require('../src/services/password.ts');
const { withTransaction } = require('../src/services/transaction.ts');
const { SessionModel } = require('../src/models/session.ts');
const { connectDb } = require('../src/lib/db.ts');
const id = label => { const h = crypto.createHash('sha256').update('restostock-local-demo-v1:'+label).digest('hex'); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`; };
const accounts = [['admin','ADMIN_TECH'],['patron','PATRON'],['chef','CHEF'],['caissier','CAISSIER'],['livreur','LIVREUR'],['fournisseur','FOURNISSEUR'],['marche','FOURNISSEUR'],['boucher','FOURNISSEUR']];
const reset = process.argv.includes('--reset-demo-passwords');
(async () => {
  const uri = new URL(process.env.MONGODB_URI);
  if (process.env.NODE_ENV === 'production' || !['localhost','127.0.0.1','[::1]'].includes(uri.hostname)) throw Error('Ce script est réservé à MongoDB local en développement.');
  await connectDb();
  await Promise.all([UserModel.init(),OrganizationModel.init(),MembershipModel.init(),RestaurantSettingsModel.init()]);
  const credentialPath = path.join(root,'.demo-accounts.json');
  let credentials;
  if (fs.existsSync(credentialPath)) credentials = JSON.parse(fs.readFileSync(credentialPath,'utf8'));
  else {
    credentials = { password: 'Demo!'+crypto.randomBytes(12).toString('base64url'), accounts: accounts.map(([name,role])=>({email:name+'@restostock.test',role})) };
    fs.writeFileSync(credentialPath,JSON.stringify(credentials,null,2)+'\n',{mode:0o600,flag:'wx'});
  }
  if (reset) {
    if (!process.env.SEED_PASSWORD || process.env.SEED_PASSWORD.length < 12) throw Error('SEED_PASSWORD de 12 caractères minimum requis pour une réinitialisation.');
    credentials.password = process.env.SEED_PASSWORD;
  }
  credentials.accounts = accounts.map(([name,role])=>({email:name+'@restostock.test',role}));
  const passwordHash = await hashPassword(credentials.password);
  await withTransaction(async session => {
    for (const [name] of accounts) {
      const found = await UserModel.findOne({email:name+'@restostock.test'}).session(session);
      if (found && found._id !== id(name)) throw Error(`Le compte ${name} existe déjà : aucune modification effectuée.`);
    }
    const organizations = [
      {_id:id('restaurant'),type:'RESTAURANT',name:'RestoStock — Restaurant démo',slug:'restostock-demo',status:'ACTIVE'},
      {_id:id('supplier'),type:'SUPPLIER',name:'RestoStock — Fournisseur démo',status:'ACTIVE',activity:'Produits alimentaires',supplierProfile:{deliveryZones:'Tunis',paymentMethods:['CASH']}},
      {_id:id('wholesaler'),type:'SUPPLIER',name:'Marché — Grossiste démo',slug:'demo-grossiste',status:'ACTIVE',activity:'Grossiste',supplierProfile:{deliveryZones:'Tunis',paymentMethods:['CASH']}},
      {_id:id('butcher'),type:'SUPPLIER',name:'Boucher — En attente',slug:'demo-boucher',status:'PENDING',activity:'Boucherie',supplierProfile:{deliveryZones:'Tunis',paymentMethods:['CASH']}},
    ];
    for (const org of organizations) if (!await OrganizationModel.findById(org._id).session(session)) await OrganizationModel.create([org],{session});
    if (!await RestaurantSettingsModel.findById(id('restaurant')).session(session)) await RestaurantSettingsModel.create([{
      _id:id('restaurant'),timezone:'Africa/Tunis',currency:'TND',currencyDecimals:3,
      openingHours:Array.from({length:7},(_,day)=>({day,closed:false,open:'08:00',close:'23:00'})),
      serviceModes:{onSite:true,takeaway:true,delivery:true},deliveryFee:'3.000',pendingOrderTimeoutMinutes:30,
    }],{session});
    for (const [name,role] of accounts) {
      if (!await UserModel.findById(id(name)).session(session)) await UserModel.create([{
        _id:id(name),email:name+'@restostock.test',passwordHash,firstName:name,lastName:'Démo',isPlatformAdmin:role==='ADMIN_TECH',isActive:true,mustChangePassword:false,
      }],{session});
      if (reset) {
        await UserModel.updateOne({_id:id(name)},{$set:{passwordHash}}, {session});
        await SessionModel.updateMany({userId:id(name),revokedAt:null},{$set:{revokedAt:new Date()}},{session});
      }
      if (role !== 'ADMIN_TECH' && !await MembershipModel.findById(id(name+'-membership')).session(session)) await MembershipModel.create([{
        _id:id(name+'-membership'),userId:id(name),organizationId:id(name==='marche'?'wholesaler':name==='boucher'?'butcher':role==='FOURNISSEUR'?'supplier':'restaurant'),role,status:'ACTIVE',delegations:[],
      }],{session});
    }
  });
  fs.writeFileSync(credentialPath,JSON.stringify(credentials,null,2)+'\n',{mode:0o600});
  console.log(`8 comptes disponibles. Réinitialisation explicite des mots de passe : ${reset}.`);
  console.log('Identifiants enregistrés dans '+credentialPath+' (fichier local non suivi par Git).');
})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());
