import {routes} from './routes.js';

import {createHmac,timingSafeEqual} from 'node:crypto';
function id(s){
 if(typeof s!=='string'||!/^([a-f0-9]{24})$/.test(s))throw Error('Use a 24-character Veylo ID.');
 return s;
}
function match(etag){
 if(typeof etag!=='string'||!/^"[a-f0-9-]+"$/.test(etag))throw Error('Use the current quoted ETag.');
 return {'If-Match':etag};
}
function verify(h,path,raw,key){
 const at=h.get('x-veylo-timestamp'),version=h.get('x-veylo-signing-version'),mac=h.get('x-veylo-signature');
 if(!/^\d{10}$/.test(at)||Math.abs(Date.now()/1000-Number(at))>300||!(/^[a-f0-9]{24}$/).test(version)||!/^sha256=[a-f0-9]{64}$/.test(mac))return false;
 const expected=createHmac('sha256',key).update([at,version,path,''].join('\n')).update(raw).digest();
 return timingSafeEqual(expected,Buffer.from(mac.slice(7),'hex'));
}
function meta(response){
 const h=response.headers;
 const num=k=>h.has(k)?Number(h.get(k)):null;
 return {requestId:h.get('x-request-id'),remaining:num('x-ratelimit-remaining'),reset:num('x-ratelimit-reset'),
  dailyRemaining:num('x-daily-remaining'),dailyReset:num('x-daily-reset'),retryAfter:num('retry-after')};
}
export class VeyloError extends Error{
 constructor(message,status,metadata){
  super(message);this.name='VeyloError';this.status=status;this.meta=metadata;
 }
}
const paths=new Set(Object.values(routes));
export class Veylo{
 #key;#origin;#timeout;#signing;
 constructor({apiKey=process.env.VEYLO_API_KEY,baseURL=process.env.VEYLO_BASE_URL||'http://127.0.0.1:5173',signingSecret,timeout=45000}={}){
  if(!/^vy_[a-f0-9]{64}$/.test(apiKey||''))throw Error('Set VEYLO_API_KEY to a Veylo key.');
  const url=new URL(baseURL);
  if(url.username||url.password||url.origin+'/'!==url.href||!(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Enter an HTTPS origin or a local server.');
  if(signingSecret!==undefined&&(typeof signingSecret!=='string'||Buffer.byteLength(signingSecret)<32))throw Error('Supply a signing secret of at least 32 bytes.');
  this.#signing=signingSecret;this.#key=apiKey;this.#origin=url.origin;this.#timeout=timeout;
 }
 async #read(path,params,options={},method="GET",input,headers={}){
  const url=new URL(path,this.#origin);
  for(const [name,value] of Object.entries(params||{}))if(value!=null)url.searchParams.set(name,String(value));
  const body=input===undefined?undefined:JSON.stringify(input);
  const response=await fetch(url,{method,body,headers:{...headers,...(body?{'Content-Type':'application/json'}:{}),Authorization:'Bearer '+this.#key,Accept:'application/json'},signal:options.signal||AbortSignal.timeout(this.#timeout),redirect:'error'});
  const info=meta(response);
  const raw=Buffer.from(await response.arrayBuffer());
  if(response.ok&&this.#signing&&/^\/(built|run)\//.test(path)&&!path.endsWith('/openapi.json')){
   if(!verify(response.headers,url.pathname+url.search,raw,this.#signing))throw new VeyloError('Missing, stale or invalid response signature.',response.status,info);
   info.verified=true;
  }
  let data=null;
  if(response.status!==204)try{data=JSON.parse(raw)}catch{throw new VeyloError('Invalid API response.',response.status,info)}
  if(!response.ok)throw new VeyloError(data?.error||'Request failed.',response.status,info);
  return {data,meta:info};
 }
 templates(){return this.#read('/v1/deployments/templates')}
 deployments(){return this.#read('/v1/deployments')}
 deployment(project){return this.#read('/v1/deployments/'+id(project))}
 preview(input){return this.#read('/v1/deployments/preview',null,{},'POST',input)}
 deploy(input){return this.#read('/v1/deployments',null,{},'POST',input)}
 replaceDeployment(project,input,etag){return this.#read('/v1/deployments/'+id(project),null,{},'PUT',input,match(etag))}
 release(project,action,etag){
  if(!['stop','restart','retry','rollback'].includes(action))throw Error('Unknown release action.');
  return this.#read('/v1/deployments/'+id(project)+'/'+action,null,{},'POST',undefined,match(etag));
 }
 deleteDeployment(project,confirm,etag){
  if(!confirm)throw Error('Confirm the project name.');
  return this.#read('/v1/deployments/'+id(project),null,{},'DELETE',undefined,{...match(etag),'X-Confirm-Delete':confirm});
 }
 async wait(project,attempts=20){
  if(!Number.isInteger(attempts)||attempts<1||attempts>40)throw Error('Use 1–40 attempts.');
  for(let i=0;i<attempts;i++){
   if(i)await new Promise(resolve=>setTimeout(resolve,3000));
   const r=await this.deployment(project);
   if(!r.data.busy)return r;
  }
  throw Error('Still busy. Check status before retrying.');
 }
 records(collection,params){return this.#read('/data/'+id(collection),params)}
 record(collection,item){return this.#read('/data/'+id(collection)+'/'+id(item))}
 createRecord(collection,data,key){return this.#read('/data/'+id(collection),null,{},'POST',data,key?{'Idempotency-Key':key}:{})}
 replaceRecord(collection,item,data,etag){return this.#read('/data/'+id(collection)+'/'+id(item),null,{},'PUT',data,match(etag))}
 patchRecord(collection,item,data,etag){return this.#read('/data/'+id(collection)+'/'+id(item),null,{},'PATCH',data,match(etag))}
 deleteRecord(collection,item,etag){return this.#read('/data/'+id(collection)+'/'+id(item),null,{},'DELETE',undefined,match(etag))}
 secrets(){return this.#read('/v1/secrets')}
 createSecret(input){return this.#read('/v1/secrets',null,{},'POST',input)}
 rotateSecret(secret,version,value){return this.#read('/v1/secrets/'+id(secret)+'/rotate',null,{},'POST',{version:id(version),value})}
 bindSecret(secret,version,target){return this.#read('/v1/secrets/'+id(secret)+'/bind',null,{},'POST',{version:id(version),target})}
 removeSecret(secret,version,confirm){return this.#read('/v1/secrets/'+id(secret)+'/remove',null,{},'POST',{version:id(version),confirm})}
 secretValue(secret){return this.#read('/v1/secrets/'+id(secret)+'/value',null,{},'POST')}
 async get(path,params,options){
  if(!paths.has(path))throw Error('Unknown Veylo operation.');
  return this.#read(path,params,options);
 }
 async project(id,route,params,options){
  if(typeof id!=='string'||typeof route!=='string'||!/^[a-f0-9]{24}$/.test(id)||!/^\/(?:health|v1\/[a-z/-]+)$/.test(route))throw Error('Invalid deployment or route.');
  return this.#read('/run/'+id+route,params,options);
 }
 async custom(id,params,options){
  if(typeof id!=='string'||!/^([a-f0-9]{24})$/.test(id))throw Error('Invalid Builder API ID.');
  return this.#read('/built/'+id,params,options);
 }
 async customSchema(id,options){
  if(typeof id!=='string'||!/^([a-f0-9]{24})$/.test(id))throw Error('Invalid Builder API ID.');
  return this.#read('/built/'+id+'/openapi.json',{},options);
 }
 async *pages(path,params={},maxPages=10){
  const creator=path==='/v1/creator';
  if(!(creator||/^\/v1\/(?:mainnet\/(?:blocks|usdg\/transfers)|testnet\/blocks)$/.test(path)))throw Error('Choose a paginated operation.');
  if(!Number.isInteger(maxPages)||maxPages<1)throw Error('Use a positive page count.');
  const seen=new Set();
  for(let i=0;i<maxPages;i++){
   const page=await this.get(path,params);
   const cursor=creator?page.data.next:page.data.nextBefore;
   yield page;
   if(cursor==null||cursor==='')break;
   if(seen.has(cursor))throw Error('Repeated API cursor.');
   seen.add(cursor);params={...params,[creator?'cursor':'before']:cursor};
  }
 }
}
for(const [name,route] of Object.entries(routes)){
 Object.defineProperty(Veylo.prototype,name,{value:function(params,options){return this.get(route,params,options)}});
}
