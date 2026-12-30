// Fixed loopback mutual TLS between the Studio process and the private Account connector.
// Exact non-wildcard DNS SANs distinguish the two roles; never trust an HTTP identity header.
import {createServer,request} from 'node:https';
import {once} from 'node:events';
import {TextDecoder} from 'node:util';
import {X509Certificate} from 'node:crypto';

export const names=Object.freeze({account:'account-authority.veyrost.internal',studio:'studio-authority.veyrost.internal'});
const verbs=Object.freeze({account:new Set(['registration','readiness','receipt','eligibility']),studio:new Set(['attached','revoke'])});
const ct='application/json',limit=2048;
const json=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
async function bytes(stream){
 let size=0;const chunks=[];
 for await(const chunk of stream){size+=chunk.length;if(size>limit)throw Error('Oversize control frame');chunks.push(chunk);}
 return Buffer.concat(chunks,size);
}
function hasRole(socket,name){
 return socket.authorized===true&&socket.getPeerX509Certificate()?.checkHost(name,{subject:'never',wildcards:false})===name;
}
function options(credential){
 if(!credential?.ca||!credential?.key||!credential?.cert)throw Error('Private service PKI required');
 return {ca:credential.ca,key:credential.key,cert:credential.cert,rejectUnauthorized:true,minVersion:'TLSv1.3'};
}
const loopback='127.0.0.1';
const validPort=p=>Number.isSafeInteger(p)&&p>=1024&&p<=65535;
const mime=r=>r.headersDistinct['content-type']?.length===1&&r.headers['content-type']===ct;
// No redirects, generic URL, caller-supplied headers, cookie forwarding, retries or positive cache.
export function controlClient(target,port,credentials){
 if(!Object.hasOwn(verbs,target)||!validPort(port))throw Error('Invalid private endpoint');
 const cfg=options(credentials),peer=names[target];
 return async function call(op,body,{signal}={}){
  if(!verbs[target].has(op))throw Error('Unexpected control operation');
  const frame=Buffer.from(JSON.stringify(body));if(frame.length>limit)throw Error('Oversize control frame');
  const stop=signal?AbortSignal.any([signal,AbortSignal.timeout(2400)]):AbortSignal.timeout(2400);
  return new Promise((resolve,reject)=>{
   const r=request({...cfg,hostname:loopback,servername:peer,port,path:'/studio/v1/'+op,method:'POST',agent:false,signal:stop,
    checkServerIdentity:(name,cert)=>{if(name!==peer||!cert.raw)return Error('Unexpected control peer');
     // Called only after standard chain and validity verification.
     if(!new X509Certificate(cert.raw).checkHost(name,{subject:'never',wildcards:false}))return Error('Unexpected control SAN');},
    headers:{Host:peer,'Content-Type':ct,'Content-Length':frame.length,Connection:'close'}},async resp=>{
     try{
      if(resp.statusCode!==200||!mime(resp)||resp.headers['content-encoding'])throw Error('Control operation unavailable');
      const result=json(await bytes(resp));if(!result||typeof result!=='object'||Array.isArray(result))throw Error('Invalid control reply');
      resolve(result);
     }catch(e){resp.destroy();reject(e);}
    });
   r.on('error',reject);r.end(frame);
  });
 };
}
export async function listenControl(role,port,credentials,handle){
 if(!Object.hasOwn(verbs,role)||!validPort(port)||typeof handle!=='function')throw Error('Invalid private listener');
 const peer=names[role==='studio'?'account':'studio'];let closing=false;const pending=new Set();
 const headers={'Cache-Control':'no-store','Connection':'close','Content-Type':ct,'X-Content-Type-Options':'nosniff'};
 const server=createServer({...options(credentials),requestCert:true,honorCipherOrder:true,maxHeaderSize:1024,
  headersTimeout:2200,requestTimeout:2500,handshakeTimeout:2400},async(req,res)=>{
  const fail=code=>{if(!res.headersSent&&!res.destroyed)res.writeHead(code,headers).end('{}');};
  const op=req.url?.startsWith('/studio/v1/')?req.url.slice(11):'';
  if(req.method!=='POST'||req.headers.host!==names[role]||req.headersDistinct.host?.length!==1||!verbs[role].has(op)||
     !hasRole(req.socket,peer)||req.headers.authorization||req.headers.cookie)return fail(404);
  const len=req.headers['content-length'];
  if(!mime(req)||req.headers['transfer-encoding']||req.headers['content-encoding']||!/^\d{1,4}$/.test(len||'')||Number(len)>limit)return fail(400);
  if(closing||pending.size>=6)return fail(503);
  const ctrl=new AbortController();const abort=()=>ctrl.abort();
  res.once('close',abort);const timer=setTimeout(()=>{abort();fail(503);req.destroy();},2500);timer.unref();
  const run=async()=>{
   const data=json(await bytes(req));if(ctrl.signal.aborted)throw Error('cancelled');
   if(!data||typeof data!=='object'||Array.isArray(data))return fail(400);
   const result=await handle(op,data,{signal:ctrl.signal});
   if(!result||typeof result!=='object'||Array.isArray(result)||ctrl.signal.aborted)return fail(503);
   const body=JSON.stringify(result);if(Buffer.byteLength(body)>limit)return fail(503);
   if(!res.destroyed)res.writeHead(200,headers).end(body);
  };
  const task=run();pending.add(task);
  try{await task;}catch{fail(503);}finally{clearTimeout(timer);res.off('close',abort);pending.delete(task);}
 });
 server.keepAliveTimeout=800;server.maxRequestsPerSocket=1;server.maxConnections=12;
 server.on('clientError',(_e,s)=>s.destroy());server.on('tlsClientError',(_e,s)=>s.destroy());
 server.listen(port,loopback);await once(server,'listening');
 let drain;
 return ()=>drain??=(async()=>{closing=true;
  const ended=once(server,'close');server.close();server.closeIdleConnections();await ended;
  // Never acknowledge detach if operator work remains outstanding.
  let timer;try{await Promise.race([Promise.allSettled([...pending]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Private control did not drain')),4000);})]);}
  finally{clearTimeout(timer);}
 })();
}
