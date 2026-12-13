// Isolated Node service. Only trusted code may issue a one-use write grant.
// The HTTP handler can append a text snapshot to an existing review branch.
// It cannot create branches, approve a pull, execute Git or serve a checkout.
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {cloudIdentity,validCloudAction} from './cloud-repository-store.mjs';
import {cloudPortabilityReport} from './cloud-repository-paths.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const branch=name=>typeof name==='string'&&name!=='main'&&/^[a-z0-9][a-z0-9._-]{0,47}$/.test(name);
async function read(req,maxBytes=512*1024){
 if(req.headers.get('content-type')!=='application/json'||req.headers.has('content-encoding'))throw Error();
 const result=await readBoundedUtf8Body(req,{maxBytes,deadlineMs:5000});
 if(!result.ok)throw Error();
 return JSON.parse(result.value);
}

export function createReviewPush({origin,store,admit,isolated}){
 if(isolated!==true||new URL(origin).origin!==origin||!origin.startsWith('https://')||
    ['account.veyrost.com','studio.veyrost.com','veyrost.com','www.veyrost.com'].includes(new URL(origin).hostname.replace(/\.$/,''))||
    typeof store?.execute!=='function'||typeof admit!=='function')throw Error('Dedicated review service required');
 const grants=new Map();
 const pending=new Set();
 const cleanup=()=>{for(const [id,g] of grants)if(g.expiresAt<=Date.now())grants.delete(id)};
 function revoke(ownerId,repositoryId){
  for(const [id,g] of grants)if(g.session.ownerId===ownerId&&g.repositoryId===repositoryId)grants.delete(id);
  for(const ticket of pending)if(ticket.ownerId===ownerId&&ticket.repositoryId===repositoryId)pending.delete(ticket);
 }
 async function issue(identity,repositoryId,name){
  const session=cloudIdentity(identity,Date.now());
  if(!session||!branch(name)||!validCloudAction({action:'get',repositoryId})||
     session.mfaAt+300000<=Date.now()||pending.size>=16)throw Error('Access denied');
  const ticket={ownerId:session.ownerId,repositoryId};
  pending.add(ticket);
  try{
   const repo=await store.execute(session,{action:'get',repositoryId});
   const ref=repo.ok&&repo.refs.find(r=>r.name===name);
   if(!ref||ref.protected!==false)throw Error('Review branch required');
   const base=await store.execute(session,{action:'snapshot',repositoryId,commitId:ref.head});
   const expiresAt=Math.min(session.expiresAt,session.mfaAt+300000,Date.now()+120000);
   if(!pending.has(ticket)||expiresAt<=Date.now()||!base.ok||!cloudPortabilityReport(base.workspace).portable)throw Error('Access denied');
   cleanup();
   revoke(session.ownerId,repositoryId);
   if(grants.size>=64)throw Error('Capacity');
   const secret=randomBytes(32).toString('base64url');
   grants.set(hash(secret),{session,repositoryId,name,expectedRevision:repo.revision,expectedHead:ref.head,
    title:base.workspace.name,active:base.workspace.active,expiresAt});
   return {secret,expiresAt,expectedHead:ref.head};
  }finally{pending.delete(ticket)}
 }
 let busy=0;
 async function receive(req){
  const reply=status=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  const url=new URL(req.url);
  if(url.origin!==origin||url.pathname!=='/review-push'||url.search||req.method!=='POST'||
     req.headers.has('cookie')||req.headers.has('origin'))return reply(404);
  if(busy>=4)return reply(503);
  busy++;
  try{
   if(await admit(req)!==true)return reply(429);
   const credential=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization')||'');
   if(!credential)return reply(401);
   cleanup();
   const id=hash(credential[1]),grant=grants.get(id);
   if(!grant)return reply(401);
   let input;
   try{input=await read(req)}catch{return reply(400)}
   if(grants.get(id)!==grant||grant.expiresAt<=Date.now()||req.signal.aborted)return reply(401);
   grants.delete(id);
   const {session,repositoryId,name,expectedHead,expectedRevision,title,active}=grant;
   if(!input||Object.keys(input).sort().join(',')!=='files,message,name,parent,repositoryId'||
      input.repositoryId!==repositoryId||input.name!==name||input.parent!==expectedHead)return reply(403);
   const {files,message}=input;
   if(!Array.isArray(files)||files.length<1||files.length>30||typeof message!=='string'||message.length>120)return reply(400);
   const workspace={name:title,files,active:files.some(f=>f?.path===active)?active:files[0]?.path};
   const action={action:'commit',name,expectedRevision,expectedHead,repositoryId,message,workspace};
   if(!validCloudAction(action)||!cloudPortabilityReport(workspace).portable)return reply(400);
   // append_commit verifies ownership, protection, revision and head under lock.
   const result=await store.execute(session,action);
   return reply(result.ok===true?204:result.code==='REVISION_CONFLICT'?409:403);
  }catch{return reply(503)}finally{busy--}
 }
 return Object.freeze({issue,revoke,receive});
}

// Mount only on Studio. Production must supply the same private grant broker
// as the isolated receiver, plus the gateway's cookie verifier and admission.
export function reviewGrantEndpoint({verifyBrowserSession,admit,broker}){
 if([verifyBrowserSession,admit,broker?.issue,broker?.revoke].some(f=>typeof f!=='function'))throw Error('Review controls required');
 const site='https://studio.veyrost.com';
 return async req=>{
  const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
  const reply=status=>new Response(null,{status,headers});
  if(req.url!==site+'/api/review-grant'||req.method!=='POST')return reply(404);
  if(req.headers.get('origin')!==site||req.headers.has('authorization')||
    (req.headers.has('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'))return reply(403);
  try{
   if(await admit(req)!==true)return reply(429);
   const session=cloudIdentity(await verifyBrowserSession(req.headers.get('cookie')),Date.now());
   if(!session)return reply(401);
   let data;
   try{data=await read(req,1024)}catch{return reply(400)}
   if(!data||!validCloudAction({action:'get',repositoryId:data.repositoryId}))return reply(400);
   const keys=Object.keys(data).sort().join(',');
   if(data.action==='revoke'&&keys==='action,repositoryId'){
    await broker.revoke(session.ownerId,data.repositoryId);
    return reply(204);
   }
   if(data.action!=='issue'||keys!=='action,name,repositoryId'||!branch(data.name))return reply(400);
   const grant=await broker.issue(session,data.repositoryId,data.name);
   return Response.json(grant,{headers});
  }catch{return reply(403)}
 };
}
