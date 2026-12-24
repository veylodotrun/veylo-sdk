#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {readFile} from 'node:fs/promises';
import {Veylo,VeyloError} from './index.js';

const help=`Veylo 2.0.0  ·  Robinhood Chain
Set VEYLO_API_KEY for the required scope. VEYLO_BASE_URL defaults to https://veylo.run.
  veylo get /v1/mainnet/block [--query "limit=5"]
  veylo custom ID [--query "..."]  |  project ID /v1/block
  veylo templates  |  deployments  |  status ID  |  wait ID
  veylo preview FILE  |  deploy FILE  |  replace ID FILE --etag ETAG
  veylo stop|restart|retry|rollback ID --etag ETAG
  veylo delete ID --etag ETAG --confirm NAME
  veylo records list COLLECTION [--limit N] [--after ID]
  veylo records get COLLECTION ID
  veylo records create COLLECTION FILE [--retry-key KEY]
  veylo records patch|replace COLLECTION ID FILE --etag ETAG
  veylo records delete COLLECTION ID --etag ETAG
  veylo secrets list
  veylo secrets create NAME --kind signing|application [--target PATH] < secret-file
  veylo secrets rotate ID --version VERSION < secret-file
  veylo secrets bind ID --version VERSION --target PATH  (use "none" to detach)
  veylo secrets remove ID --version VERSION --confirm NAME
Use - for JSON stdin. Secret values are accepted only via piped stdin.
For signed responses set VEYLO_SIGNING_SECRET. Preserve the quotes inside ETags.`;
function fail(message='Invalid command. See veylo --help.'){throw Error(message)}
async function stdin(){
 if(process.stdin.isTTY)fail('Pipe the input on stdin.');
 let n=0;const chunks=[];
 for await(const part of process.stdin){
  n+=part.length;if(n>65536)fail('Input too large.');chunks.push(part);
 }
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
async function json(file){
 if(!file)fail();
 const raw=file==='-'?await stdin():await readFile(file,'utf8');
 try{return JSON.parse(raw)}catch{fail('Invalid JSON input.')}
}
const value=async()=> (await stdin()).replace(/\r?\n$/,'');
async function main(){
 if(process.argv.length===3&&process.argv[2]==='--version')return console.log('2.0.0');
 const options=Object.fromEntries(['version','kind','query','confirm','etag','after','limit','target','retry-key'].map(k=>[k,{type:'string'}]));
 let args;
 try{args=parseArgs({options:{...options,help:{type:'boolean',short:'h'}},allowPositionals:true})}catch{fail('Invalid arguments. Never pass a secret or API key on the command line.')}
 const {values:o,positionals:p}=args;
 if(!p.length||o.help)return console.log(help);
 const [cmd,a,b,c,d]=p;
 const client=new Veylo({baseURL:process.env.VEYLO_BASE_URL||'https://veylo.run',signingSecret:process.env.VEYLO_SIGNING_SECRET});
 function call(n,keys,run){
  if(p.length!==n||Object.keys(o).some(k=>!keys.includes(k)))fail();
  return run();
 }
 const query=Object.fromEntries(new URLSearchParams(o.query));
 const request=async()=>{
  if(['templates','deployments'].includes(cmd))return call(1,[],()=>client[cmd]());
  if(['get','custom'].includes(cmd))return call(2,['query'],()=>client[cmd](a,query));
  if(cmd==='project')return call(3,['query'],()=>client.project(a,b,query));
  if(cmd==='status'||cmd==='wait')return call(2,[],()=>cmd==='wait'?client.wait(a):client.deployment(a));
  if(cmd==='deploy'||cmd==='preview')return call(2,[],async()=>client[cmd](await json(a)));
  if(cmd==='replace')return call(3,['etag'],async()=>client.replaceDeployment(a,await json(b),o.etag));
  if(['stop','restart','retry','rollback'].includes(cmd))return call(2,['etag'],()=>client.release(a,cmd,o.etag));
  if(cmd==='delete')return call(2,['confirm','etag'],()=>client.deleteDeployment(a,o.confirm,o.etag));
  if(cmd==='records'){
   if(a==='list')return call(3,['limit','after'],()=>client.records(b,o));
   if(a==='get')return call(4,[],()=>client.record(b,c));
   if(a==='create')return call(4,['retry-key'],async()=>client.createRecord(b,await json(c),o['retry-key']));
   if(a==='patch'||a==='replace')return call(5,['etag'],async()=>client[a+'Record'](b,c,await json(d),o.etag));
   if(a==='delete')return call(4,['etag'],()=>client.deleteRecord(b,c,o.etag));
  }
  if(cmd==='secrets'){
   if(a==='list')return call(2,[],()=>client.secrets());
   if(a==='create')return call(3,['kind','target'],async()=>client.createSecret({name:b,kind:o.kind,target:o.target,value:await value()}));
   if(a==='rotate')return call(3,['version'],async()=>client.rotateSecret(b,o.version,await value()));
   if(a==='bind')return call(3,['version','target'],()=>client.bindSecret(b,o.version,o.target==='none'?null:o.target));
   if(a==='remove')return call(3,['version','confirm'],()=>client.removeSecret(b,o.version,o.confirm));
  }
  fail();
 };
 const {data}=await request();
 console.log(JSON.stringify(data,null,2));
}
main().catch(e=>{
 if(e instanceof VeyloError)console.error('HTTP '+e.status+' '+e.message+(e.meta.retryAfter?' Retry in '+e.meta.retryAfter+'s.':''));
 else console.error(e.message);
 process.exitCode=1;
});
