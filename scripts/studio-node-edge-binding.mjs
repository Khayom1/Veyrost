// No listener or public route is created here. The approved private gateway must share this
// host/network namespace; Worker fetch by itself cannot reach 127.0.0.1 on a separate host.
import {request as https} from 'node:https';
import {request as http} from 'node:http';
import {X509Certificate} from 'node:crypto';
import {privateTeamRequest,readTeamEdgeBody,teamForwardHeaders} from '../studio/team-fixed-edge.mjs';

const loopback='127.0.0.1',canonical='studio.veyrost.com';
const port=v=>Number.isSafeInteger(v)&&v>=1024&&v<=65535;
const cap=1024*1024;
export function createStudioNodeEdgeBinding({appPort,healthPort,ca,serverName,personal=false}={}){
 if(!port(appPort)||!port(healthPort)||appPort===healthPort||typeof personal!=='boolean'||
    (typeof ca!=='string'&&!Buffer.isBuffer(ca))||ca.length<1||ca.length>65536||
    typeof serverName!=='string'||serverName.length>253||!serverName.split('.').every(x=>/^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(x)))
  throw Error('Separate loopback health and independently verified private Studio HTTPS required');
 const tls={hostname:loopback,port:appPort,ca,servername:serverName,rejectUnauthorized:true,minVersion:'TLSv1.2',agent:false,maxHeaderSize:16384,
  checkServerIdentity:(name,cert)=>{
   // Called only after the standard chain/validity verification.
   if(name!==serverName||!cert.raw||new X509Certificate(cert.raw).checkHost(name,{subject:'never',wildcards:false})!==name)
    return Error('Unverified private Studio TLS name');
  }};
 const budget=(signal,ms)=>signal?AbortSignal.any([signal,AbortSignal.timeout(ms)]):AbortSignal.timeout(ms);
 return Object.freeze({
  ready({signal}={}){
   return new Promise(resolve=>{
    const request=http({hostname:loopback,port:healthPort,path:'/readyz',method:'GET',agent:false,maxHeaderSize:1024,
     signal:budget(signal,1200),headers:{host:loopback+':'+healthPort,connection:'close'}},resp=>{
     resp.on('data',data=>{if(data.length){resp.destroy();resolve(false);}});
     resp.on('error',()=>resolve(false));resp.on('aborted',()=>resolve(false));
     resp.on('end',()=>resolve(resp.statusCode===204&&resp.complete&&resp.headers['content-length']==='0'&&!resp.headers['transfer-encoding']&&!resp.headers['set-cookie']));
    });
    request.on('error',()=>resolve(false));request.end();
   });
  },
  async fetch(request){
   const r=privateTeamRequest(request,personal);
   if(!r?.valid||request.headers.has('authorization')||request.headers.has('content-encoding'))throw Error('Unexpected private Studio request');
   const signal=budget(request.signal,12000),body=r.post?await readTeamEdgeBody(request,signal):null;
   const headers={...Object.fromEntries(teamForwardHeaders(request,r.path)),host:canonical,connection:'close'};
   if(body)headers['content-length']=body.length;
   return new Promise((resolve,reject)=>{
    const call=https({...tls,path:r.path+r.url.search,method:request.method,headers,signal},res=>{
     const chunks=[];let size=0;
     res.on('data',chunk=>{
      size+=chunk.byteLength;if(size>cap){res.destroy();reject(Error('Studio response too large'));return;}chunks.push(chunk);
     });
     res.on('error',reject);res.on('aborted',()=>reject(Error('Studio response unavailable')));
     res.on('end',()=>{
      try{
       if(!res.complete)throw Error('Incomplete Studio response');
       const out=new Headers();
       for(const [k,vs] of Object.entries(res.headersDistinct)){
        if(['connection','content-length','transfer-encoding','keep-alive'].includes(k))continue;
        for(const v of vs)out.append(k,v);
       }
       const noBody=request.method==='HEAD'||[204,205,304].includes(res.statusCode);
       resolve(new Response(noBody?null:Buffer.concat(chunks,size),{status:res.statusCode,headers:out}));
      }catch(e){reject(e);}
     });
    });
    call.on('error',reject);call.end(body);
   });
  }
 });
}
