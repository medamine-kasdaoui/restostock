import {MongoClient} from 'mongodb';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {seed,State} from './finance';
const file=path.join(process.cwd(),'.data','finance.json');
let client:MongoClient; let queue:Promise<unknown>=Promise.resolve();
async function collection(){client??=new MongoClient(process.env.MONGODB_URI!);await client.connect();return client.db(process.env.MONGODB_DB||'restostock_demo').collection<{_id:string;state:State;version:number}>('finance_demo');}
export async function readState():Promise<State>{
 if(process.env.MONGODB_URI){const c=await collection();await c.updateOne({_id:'demo'},{ $setOnInsert:{state:seed(),version:0}},{upsert:true});return (await c.findOne({_id:'demo'}))!.state;}
 try{return JSON.parse(await readFile(file,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;return seed();}
}
export async function mutate(fn:(s:State)=>State):Promise<State>{
 const job=queue.then(async()=>{
 if(process.env.MONGODB_URI){const c=await collection();await readState();for(let n=0;n<5;n++){const doc=(await c.findOne({_id:'demo'}))!;const next=fn(doc.state);const r=await c.updateOne({_id:'demo',version:doc.version},{$set:{state:next},$inc:{version:1}});if(r.modifiedCount)return next;}throw new Error('Conflit de mise à jour, réessayez.');}
 const next=fn(await readState());await mkdir(path.dirname(file),{recursive:true});await writeFile(file+'.tmp',JSON.stringify(next));await rename(file+'.tmp',file);return next;
 });queue=job.catch(()=>{});return job;
}
