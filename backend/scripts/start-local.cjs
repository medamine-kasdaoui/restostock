// Starts the two local apps with durable log files, not a closed agent pipe.
const {spawn,execFileSync}=require('node:child_process');
const {openSync,closeSync,mkdirSync,existsSync}=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const mode=process.argv.includes('--preview')?'start':'dev';
const backend=path.resolve(__dirname,'..');
const frontend=path.resolve(backend,'../restostock-frontend');
require('@next/env').loadEnvConfig(backend);
const mongoose=require('mongoose');
const occupied=port=>new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port});socket.setTimeout(1500);socket.once('connect',()=>{socket.destroy();resolve(true)});socket.once('error',()=>resolve(false));socket.once('timeout',()=>{socket.destroy();resolve(false)});});
async function healthy(url){try{return (await fetch(url,{signal:AbortSignal.timeout(4000)})).ok;}catch{return false;}}
async function start(dir,port,health){
 if(await occupied(port)){
  if(await healthy(health)){console.log(`Déjà disponible : ${health}`);return;}
  throw Error(`Le port ${port} est occupé mais le serveur ne répond pas. Arrêtez l'ancien serveur dans son terminal avant de relancer. Aucun processus n'a été supprimé.`);
 }
 const logDir=path.join(dir,'.local-logs');mkdirSync(logDir,{recursive:true});
 const log=path.join(logDir,'dev.log'),fd=openSync(log,'a');
 const child=spawn(process.execPath,[path.join(dir,'node_modules/next/dist/bin/next'),mode,'--hostname','127.0.0.1','--port',String(port)],{cwd:dir,env:{...process.env},detached:true,stdio:['ignore',fd,fd]});
 closeSync(fd);child.unref();
 child.once('error',error=>console.error(error.message));
 for(let n=0;n<30;n++){if(await healthy(health)){console.log(`Prêt : ${health}\nJournal : ${log}`);return;}await new Promise(r=>setTimeout(r,1000));}
 throw Error(`Le serveur ${port} ne répond pas encore. Consultez ${log}`);
}
(async()=>{
 if(!existsSync(path.join(frontend,'package.json')))throw Error('Dossier restostock-frontend introuvable à côté du backend.');
 const target=new URL(process.env.MONGODB_URI);
 const dataDir=path.join(backend,'.local-mongo','data');
 if(target.hostname==='127.0.0.1' && target.port==='27018' && target.searchParams.get('replicaSet')==='rs0' && !(await occupied(27018)) && existsSync(path.join(dataDir,'WiredTiger'))){
   execFileSync('mongod',['--replSet','rs0','--port','27018','--bind_ip','127.0.0.1','--nounixsocket','--dbpath',dataDir,'--logpath',path.join(backend,'.local-mongo','mongo.log'),'--logappend','--fork'],{stdio:'inherit'});
 }
 await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
 const h=await mongoose.connection.db.admin().command({hello:1});await mongoose.disconnect();
 if(!h.setName||!h.isWritablePrimary)throw Error('MongoDB doit être un replica set PRIMARY pour les transactions.');
 console.log(`MongoDB prêt (${h.setName}).`);
 await start(backend,4200,'http://127.0.0.1:4200/api/health');
 await start(frontend,3000,'http://127.0.0.1:3000/connexion');
 console.log('Ouvrez http://localhost:3000');
})().catch(async error=>{console.error(error.message);await mongoose.disconnect();process.exitCode=1;});
