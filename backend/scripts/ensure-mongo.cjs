// Lance avant `npm run dev` (script predev) : demarre l'instance MongoDB locale
// du projet (port 27018, dossier .local-mongo) si elle ne tourne pas, par
// exemple apres un redemarrage du Mac. Ne fait rien pour une autre base.
const {execFileSync}=require('node:child_process');
const {existsSync}=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const backend=path.resolve(__dirname,'..');
require('@next/env').loadEnvConfig(backend);
const mongoose=require('mongoose');
const occupied=port=>new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port});socket.setTimeout(1500);socket.once('connect',()=>{socket.destroy();resolve(true)});socket.once('error',()=>resolve(false));socket.once('timeout',()=>{socket.destroy();resolve(false)});});

(async()=>{
 const uri=process.env.MONGODB_URI;
 if(!uri)return;
 const target=new URL(uri);
 const dataDir=path.join(backend,'.local-mongo','data');
 const local=target.hostname==='127.0.0.1'&&target.port==='27018'&&target.searchParams.get('replicaSet')==='rs0'&&existsSync(path.join(dataDir,'WiredTiger'));
 if(!local)return;
 if(!(await occupied(27018))){
  console.log('MongoDB local arrêté : démarrage sur le port 27018…');
  execFileSync('mongod',['--replSet','rs0','--port','27018','--bind_ip','127.0.0.1','--nounixsocket','--dbpath',dataDir,'--logpath',path.join(backend,'.local-mongo','mongo.log'),'--logappend','--fork'],{stdio:'inherit'});
 }
 await mongoose.connect(uri,{serverSelectionTimeoutMS:15000});
 const h=await mongoose.connection.db.admin().command({hello:1});
 await mongoose.disconnect();
 if(!h.isWritablePrimary)throw Error('MongoDB répond mais n’est pas PRIMARY : attendez quelques secondes puis relancez.');
 console.log(`MongoDB prêt (${h.setName}, port 27018).`);
})().catch(async error=>{console.error(`MongoDB indisponible : ${error.message}`);await mongoose.disconnect().catch(()=>{});process.exitCode=1;});
