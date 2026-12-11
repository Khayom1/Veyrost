import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import worker from '../studio/ide-worker.mjs';

// A sequential, credential-free sample, never a deployment or load test.
const origin='https://studio.veyrost.com';
export const surfaces=Object.freeze(['/','/studio.js','/studio.css','/boot.js','/about','/studio-policy','/robots.txt','/sitemap.xml']);
const headers=['content-security-policy','x-content-type-options','referrer-policy','permissions-policy','cache-control','x-robots-tag'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const type=value=>(value||'').split(';',1)[0].trim().toLowerCase();
const limit=2*1024*1024;
function discard(body){try{void body?.cancel().catch(()=>{});}catch{}}
async function bodyDigest(response,signal,expires){
 if(!response.body)throw Error('body_unavailable');
 const reader=response.body.getReader(),hash=createHash('sha256');let length=0,done=false;
 const cancel=()=>{try{void reader.cancel().catch(()=>{});}catch{}};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){
   if(signal.aborted||performance.now()>=expires)throw Error('sample_deadline');
   const next=await reader.read();
   if(signal.aborted||performance.now()>=expires)throw Error('sample_deadline');
   if(next.done){done=true;break;}
   if(!(next.value instanceof Uint8Array))throw Error('invalid_sample');
   length+=next.value.byteLength;
   if(length>limit)throw Error('sample_too_large');
   hash.update(next.value);
  }
  return hash.digest('hex');
 }finally{
  signal.removeEventListener('abort',cancel);if(!done)cancel();try{reader.releaseLock();}catch{}
 }
}
async function sample(path,expected,fetcher,timeoutMs){
 const controller=new AbortController(),expires=performance.now()+timeoutMs;
 let timer;
 const timedOut=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('sample_deadline'));},timeoutMs);});
 const work=(async()=>{
  const url=origin+path;
  const actual=await fetcher(url,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',signal:controller.signal});
  const mismatch=reason=>{discard(actual.body);return {path,ok:false,reason};};
  if(controller.signal.aborted||performance.now()>=expires)return mismatch('UNVERIFIED');
  if(actual.status!==200)return mismatch('HTTP_MISMATCH');
  if(actual.redirected||(actual.url&&actual.url!==url))return mismatch('ROUTE_MISMATCH');
  if(actual.headers.has('set-cookie'))return mismatch('UNEXPECTED_COOKIE');
  if(type(actual.headers.get('content-type'))!==type(expected.headers.get('content-type')))return mismatch('MEDIA_TYPE_MISMATCH');
  for(const name of headers)if(actual.headers.get(name)!==expected.headers.get(name))return mismatch('SECURITY_HEADER_MISMATCH');
  const actualHash=await bodyDigest(actual,controller.signal,expires);
  const expectedHash=digest(Buffer.from(await expected.arrayBuffer()));
  if(controller.signal.aborted||performance.now()>=expires)return {path,ok:false,reason:'UNVERIFIED'};
  return actualHash===expectedHash?{path,ok:true}:{path,ok:false,reason:'CONTENT_MISMATCH'};
 })();
 try{return await Promise.race([work,timedOut]);}
 catch{return {path,ok:false,reason:'UNVERIFIED'};}
 finally{clearTimeout(timer);controller.abort();}
}
export async function verifyStudioProduction(fetcher=fetch,{timeoutMs=12000}={}){
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>12000)throw Error('Invalid sample deadline');
 const results=[];
 for(const path of surfaces){
  const expected=await worker.fetch(new Request(origin+path),{});
  if(expected.status!==200||!expected.headers.get('content-type')){discard(expected.body);results.push({path,ok:false,reason:'REFERENCE_UNAVAILABLE'});continue;}
  results.push(await sample(path,expected,fetcher,timeoutMs));
 }
 return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.length!==2)throw Error('Usage: node scripts/studio-production-smoke.mjs');
 const results=await verifyStudioProduction();
 console.log(JSON.stringify({scope:'eight public Studio samples only',results,matched:results.filter(r=>r.ok).length,checked:results.length},null,2));
 if(results.some(r=>!r.ok))process.exitCode=1;
}
