// Explicit integration test for "Sign-In with Ethereum" (MetaMask login). Needs MongoDB only.
// Signs with throwaway keys generated here (ethers Wallet.createRandom). Everything created is removed in finally.
require('reflect-metadata');
require('@next/env').loadEnvConfig(process.cwd());
const ts=require('typescript'),fs=require('node:fs');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),mongoose=require('mongoose');
const {Wallet}=require('ethers');
const {NextRequest}=require('next/server');
const {connectDb}=require('../src/lib/db.ts');
const {loadEnv}=require('../src/lib/env.ts');
const {resolveSession,hashToken}=require('../src/services/session.ts');
const wa=require('../src/services/wallet-auth.ts');
const {UserModel}=require('../src/models/user.ts');
const {MembershipModel}=require('../src/models/membership.ts');
const {OrganizationModel}=require('../src/models/organization.ts');
const {AuthWalletModel}=require('../src/models/auth-wallet.ts');
const {WalletChallengeModel}=require('../src/models/wallet-challenge.ts');
const {SessionModel}=require('../src/models/session.ts');
const {AuditLogModel}=require('../src/models/audit-log.ts');

const origin=loadEnv().frontendOrigin.split(',')[0].trim();
const req=()=>new NextRequest('http://127.0.0.1:4200/api/auth/wallet/login',{method:'POST',headers:{origin,'user-agent':'wallet-auth-test'}});
const orgId=randomUUID(),userId=randomUUID(),otherId=randomUUID();
const auth={userId,email:`wallet-${userId}@restostock.test`,organizationId:orgId,firstName:'Test',lastName:'Wallet',role:'PATRON',permissions:[],isPlatformAdmin:false};
const other={...auth,userId:otherId,email:`wallet-${otherId}@restostock.test`};
const alice=Wallet.createRandom(),mallory=Wallet.createRandom();

async function signIn(signer,purpose='LOGIN',who=null){
 const {nonce,message}=await wa.createChallenge(req(),{address:signer.address,purpose},who);
 return {address:signer.address,nonce,message,signature:await signer.signMessage(message)};
}

(async()=>{await connectDb();await Promise.all([AuthWalletModel.init(),WalletChallengeModel.init()]);try{
 await OrganizationModel.create({_id:orgId,type:'RESTAURANT',name:'Wallet test restaurant',status:'ACTIVE',slug:'wallet-test-'+orgId});
 await UserModel.create([auth,other].map(a=>({_id:a.userId,email:a.email,passwordHash:'x'.repeat(60),firstName:'Test',lastName:'Wallet'})));
 await MembershipModel.create([auth,other].map(a=>({userId:a.userId,organizationId:orgId,role:'PATRON'})));

 // 1. Message EIP-4361 conforme : domaine de la page, adresse, nonce, expiration.
 const sample=await signIn(alice);
 assert.match(sample.message,new RegExp(`^${new URL(origin).host} wants you to sign in with your Ethereum account:\\n${alice.address}\\n`));
 assert.match(sample.message,/Nonce: [0-9a-f]{32}\nIssued At: .+\nExpiration Time: .+$/);

 // 2. Adresse non liee : refus explicite (le nonce est consomme quand meme).
 await assert.rejects(async()=>wa.walletLogin(req(),sample),e=>e.code==='WALLET_NOT_LINKED');
 await assert.rejects(async()=>wa.walletLogin(req(),sample),e=>e.code==='WALLET_SIGNATURE_INVALID');

 // 3. Liaison : il faut etre connecte et signer avec l'adresse ; pas de liaison au nom d'un autre.
 await assert.rejects(async()=>wa.createChallenge(req(),{address:alice.address,purpose:'LINK'},null),e=>e.code==='UNAUTHENTICATED'||e.statusCode===401);
 const forged=await signIn(alice,'LINK',auth);
 await assert.rejects(async()=>wa.linkMyWallet(auth,{...forged,signature:await mallory.signMessage(forged.message)}),e=>e.code==='WALLET_SIGNATURE_INVALID');
 const stolen=await signIn(alice,'LINK',auth);
 await assert.rejects(async()=>wa.linkMyWallet(other,stolen),e=>e.code==='WALLET_SIGNATURE_INVALID');
 assert.equal((await wa.linkMyWallet(auth,await signIn(alice,'LINK',auth))).address,alice.address);
 assert.equal((await wa.getMyWallet(auth)).address,alice.address);
 await assert.rejects(async()=>wa.linkMyWallet(other,await signIn(alice,'LINK',other)),e=>e.code==='WALLET_TAKEN');

 // 4. Connexion : la bonne signature ouvre une session pour l'utilisateur lie, dans son organisation.
 const ok=await signIn(alice);
 const {body,token}=await wa.walletLogin(req(),ok);
 assert.equal(body.user.userId,userId);assert.equal(body.user.organizationId,orgId);
 const resolved=await resolveSession(token);assert.equal(resolved.userId,userId);
 assert.ok(await SessionModel.exists({tokenHash:hashToken(token)}));

 // 5. Rejeu, mauvaise signature, adresse substituee et message expire : tous refuses.
 await assert.rejects(async()=>wa.walletLogin(req(),ok),e=>e.code==='WALLET_SIGNATURE_INVALID');
 const wrong=await signIn(alice);
 await assert.rejects(async()=>wa.walletLogin(req(),{...wrong,signature:await mallory.signMessage(wrong.message)}),e=>e.code==='WALLET_SIGNATURE_INVALID');
 const swap=await signIn(mallory);
 await assert.rejects(async()=>wa.walletLogin(req(),{...swap,address:alice.address}),e=>e.code==='WALLET_SIGNATURE_INVALID');
 const late=await signIn(alice);
 await WalletChallengeModel.updateOne({_id:late.nonce},{$set:{expiresAt:new Date(Date.now()-1000)}});
 await assert.rejects(async()=>wa.walletLogin(req(),late),e=>e.code==='WALLET_SIGNATURE_INVALID');

 // 6. Memes regles qu'un mot de passe : compte desactive refuse.
 await UserModel.updateOne({_id:userId},{$set:{isActive:false}});
 await assert.rejects(async()=>wa.walletLogin(req(),await signIn(alice)),e=>e.code==='ACCESS_SUSPENDED'||e.statusCode===403);
 await UserModel.updateOne({_id:userId},{$set:{isActive:true}});

 // 7. Retrait : plus de connexion possible ; journal d'audit renseigne.
 await wa.unlinkMyWallet(auth);
 await assert.rejects(async()=>wa.walletLogin(req(),await signIn(alice)),e=>e.code==='WALLET_NOT_LINKED');
 const logs=await AuditLogModel.find({organizationId:orgId}).lean();
 assert.ok(logs.some(l=>l.action==='AUTH_WALLET_LINKED')&&logs.some(l=>l.action==='AUTH_WALLET_UNLINKED'));
 assert.ok(logs.some(l=>l.action==='AUTH_LOGIN'&&l.details?.method==='METAMASK'));
 console.log('PASS: EIP-4361 message, link by signature (no forged or foreign link, one user per address), MetaMask login opens a real session, replay / wrong signer / swapped address / expired nonce refused, inactive account refused, unlink, audit.');
}finally{
 const ids=[userId,otherId];
 await AuthWalletModel.deleteMany({userId:{$in:ids}});
 await WalletChallengeModel.deleteMany({address:{$in:[alice.address,mallory.address]}});
 await SessionModel.deleteMany({userId:{$in:ids}});
 await AuditLogModel.deleteMany({organizationId:orgId});
 await MembershipModel.deleteMany({userId:{$in:ids}});
 await UserModel.deleteMany({_id:{$in:ids}});
 await OrganizationModel.deleteMany({_id:orgId});
 await mongoose.disconnect();
}})().catch(e=>{console.error(e.name,e.code??'',e.message);process.exitCode=1;});
