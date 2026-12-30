import {createServer} from 'node:https';
import {once} from 'node:events';
import {createStudioTeamRuntime,ownsStudioTeamPath,studioOrigin} from './team-runtime.mjs';

const common={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const bodyLimit=32768;
const close=(res,code)=>{if(!res.headersSent){res.writeHead(code,{...common,Connection:'close'});res.end();}};
// HTTPS behind a trusted edge: the private upstream must not be exposed to untrusted ingress.
// Does not trust forwarded origin, proto, user, tenant, role, or client IP as identity.
export function createStudioTeamHttpsServer({runtime,tls}={}){
 if(typeof runtime?.fetch!=='function'||typeof runtime?.stop!=='function'||!tls?.key||!tls?.cert)throw Error('Private team runtime and TLS keypair required');
 let closing=false,pending=0;
 const server=createServer({key:tls.key,cert:tls.cert,minVersion:'TLSv1.2',maxHeaderSize:16*1024,requestTimeout:10000,headersTimeout:8000},
  async(req,res)=>{
   if(closing||pending>=8)return close(res,503);
   pending++;
   const abort=new AbortController();const drop=()=>abort.abort();req.once('aborted',drop);res.once('close',drop);
   let timer;
   try{
    const raw=req.url||'';if(!raw.startsWith('/')||raw.startsWith('//')||raw.length>4096||/[\\#\x00-\x20]/.test(raw))return close(res,400);
    const url=new URL(raw,studioOrigin);
    const path=raw.split('?')[0];
    if(url.pathname!==path||url.origin!==studioOrigin||!ownsStudioTeamPath(path))return close(res,404);
    if(req.headers.host!=='studio.veyrost.com')return close(res,421);
    if(!['GET','HEAD','POST'].includes(req.method))return close(res,405);
    const incoming=new Headers();
    // No request can supply the private gateway's revocation binding or trusted ingress metadata.
    for(const key of ['cookie','origin','content-type','content-encoding','authorization','sec-fetch-site','x-studio-onboarding','x-studio-personal','content-length']){
     const values=req.headersDistinct[key];if(!values)continue;
     if(values.length!==1)return close(res,400);incoming.set(key,values[0]);
    }
    if(req.headers['content-length']!==undefined&&(!/^\d+$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>bodyLimit))return close(res,413);
    if(req.method!=='POST'&&(Number(req.headers['content-length']||0)!==0||req.headers['transfer-encoding']))return close(res,400);
    incoming.delete('content-length');
    let body;
    if(req.method==='POST'){
     const parts=[];let size=0;
     timer=setTimeout(()=>{abort.abort();close(res,408);req.destroy();},3500);
     for await(const chunk of req){size+=chunk.length;if(size>bodyLimit)return close(res,413);parts.push(chunk);}
     clearTimeout(timer);body=Buffer.concat(parts,size);
    }
    if(abort.signal.aborted)return;
    const result=await runtime.fetch(new Request(url,{method:req.method,headers:incoming,signal:abort.signal,...(body?{body}:{})}));
    if(abort.signal.aborted)return;
    const out={};for(const [k,v] of result.headers){if(k!=='set-cookie'&&!['connection','content-length','transfer-encoding'].includes(k))out[k]=v}
    const cookies=result.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
    res.writeHead(result.status,out);if(req.method==='HEAD'||!result.body)return res.end();
    // The underlying private modules cap response body sizes; enforce a final transport cap too.
    let bytes=0;for await(const chunk of result.body){if((bytes+=chunk.byteLength)>1024*1024){res.destroy();return}if(!res.write(chunk))await once(res,'drain',{signal:abort.signal});}
    res.end();
   }catch{close(res,503);if(res.headersSent&&!res.writableEnded)res.destroy();}
   finally{clearTimeout(timer);req.off('aborted',drop);res.off('close',drop);pending--;}
  });
 server.keepAliveTimeout=3000;server.maxRequestsPerSocket=32;server.maxConnections=32;
 server.on('clientError',(_err,socket)=>socket.destroy());
 return Object.freeze({server,drain(){closing=true;runtime.stop();server.closeIdleConnections();},get activeTransportRequests(){return pending;}});
}
export function composeStudioTeamHttps({enabled=false,pool,gateway,admit,tls,personalProjects=false,createPersonalProjectsBackend}={}){
 const runtime=createStudioTeamRuntime({enabled,pool,gateway,admit,personalProjects,createPersonalProjectsBackend});return {runtime,...createStudioTeamHttpsServer({runtime,tls})};
}
