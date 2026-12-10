import {checkWorkspace} from "./mcp-connector.mjs";

// Candidate PostgreSQL adapter. Supply an independently provisioned restricted
// pg-compatible pool, never the company admin or service-role credentials.
// All SQL is fixed, parameterized, and uses a transaction-local owner boundary.
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_.:-]{1,200}$/.test(x);
const scopeOk=s=>Array.isArray(s)&&s.length>=1&&s.length<=2&&new Set(s).size===s.length&&s.every(x=>["studio:project:read","studio:project:propose"].includes(x));
const ms=x=>x===null?null:new Date(x).getTime();
const revision=x=>{const n=Number(x);return Number.isSafeInteger(n)&&n>0?n:null};
const one=r=>r.rows.length===1?r.rows[0]:null;
function identityOk(i,now){return !!i&&uuid(i.ownerId)&&uuid(i.sessionId)&&uuid(i.grantId)&&opaque(i.clientId)&&opaque(i.tokenId)&&scopeOk(i.scopes)&&Number.isSafeInteger(i.expiresAt)&&i.expiresAt>now&&(i.projectId===undefined||uuid(i.projectId))}
function projectFrom(row){
 if(!row||!uuid(row.owner_id)||!uuid(row.project_id)||!revision(row.revision)||!row.workspace||row.workspace.name!==row.name||!Array.isArray(row.workspace.files))return null;
 return {ownerId:row.owner_id,projectId:row.project_id,name:row.name,revision:revision(row.revision),files:row.workspace.files};
}
export function createPostgresMcpStore({pool,runtimeLogin}={}){
 if(typeof pool?.connect!=="function"||typeof runtimeLogin!=="string"||!/^studio_mcp_[a-z0-9_]{1,40}$/.test(runtimeLogin)||runtimeLogin==="studio_mcp_runtime")throw Error("Restricted MCP pool required");
 async function transaction(fn){
  const client=await pool.connect();let begun=false,broken=false,active=true,owner=null;const lockedProjects=new Map();
  const q=(sql,params=[])=>{if(!active)throw Error("Closed transaction");return client.query(sql,params)};
  async function bind(ownerId){
   if(!uuid(ownerId)||owner!==null&&owner!==ownerId)throw Error("Owner boundary");
   if(owner!==null)return;
   await q("select set_config('studio_mcp.owner_id',$1,true)",[ownerId]);
   // Every grant mutation and cleanup worker must use this same per-owner
   // lock. It also serializes quotas across that owner's projects.
   await q("select pg_advisory_xact_lock(hashtextextended($1,824031))",[ownerId]);owner=ownerId;
  }
  async function liveSession(ownerId,sessionId,expiresAt,now){
   if(!uuid(sessionId)||!Number.isSafeInteger(expiresAt)||expiresAt<=now)return null;
   await bind(ownerId);
   const row=one(await q("select session_id,owner_id,aal,anonymous,not_after from studio_mcp_private.live_session($1::uuid,$2::uuid)",[ownerId,sessionId]));
   if(!row||row.owner_id!==ownerId||row.session_id!==sessionId||row.aal!=="aal2"||row.anonymous!==false)return null;
   const until=row.not_after===null?expiresAt:Math.min(expiresAt,ms(row.not_after));
   if(!Number.isSafeInteger(until)||until<=now)return null;
   return {ownerId,sessionId,aal:"aal2",anonymous:false,revoked:false,expiresAt:until};
  }
  async function readConsent(i,now,withToken=true){
   if(!i||!uuid(i.ownerId)||!uuid(i.grantId)||!uuid(i.sessionId)||!opaque(i.clientId))return null;
   await bind(i.ownerId);
   const row=one(await q("select grant_id,owner_id,project_id,session_id,client_id,scopes,expires_at,revoked from studio_mcp_private.consents where owner_id=$1::uuid and grant_id=$2::uuid",[i.ownerId,i.grantId]));
   if(!row||row.owner_id!==i.ownerId||row.grant_id!==i.grantId||row.session_id!==i.sessionId||row.client_id!==i.clientId||!uuid(row.project_id)||i.projectId!==undefined&&row.project_id!==i.projectId||row.revoked!==false||!scopeOk(row.scopes)||!Number.isSafeInteger(ms(row.expires_at))||ms(row.expires_at)<=now)return null;
   if(withToken){
    if(!identityOk(i,now)||!i.scopes.every(s=>row.scopes.includes(s)))return null;
    const revoked=await q("select 1 from studio_mcp_private.revoked_tokens where owner_id=$1::uuid and grant_id=$2::uuid and token_id=$3 and expires_at>clock_timestamp()",[i.ownerId,i.grantId,i.tokenId]);
    if(revoked.rows.length)return null;
   }
   return {grantId:row.grant_id,ownerId:row.owner_id,projectId:row.project_id,sessionId:row.session_id,clientId:row.client_id,scopes:row.scopes,expiresAt:ms(row.expires_at),revoked:false};
  }
  async function lockProject(ownerId,projectId,includeFiles){
   if(!uuid(projectId))return null;await bind(ownerId);
   const row=one(await q(includeFiles?"select owner_id,project_id,name,workspace,revision from public.studio_projects where owner_id=$1::uuid and project_id=$2::uuid for update":"select owner_id,project_id from public.studio_projects where owner_id=$1::uuid and project_id=$2::uuid for share",[ownerId,projectId]));
   if(!row||row.owner_id!==ownerId||row.project_id!==projectId)return null;
   if(!includeFiles)return {ownerId,projectId,deleted:false};
   const p=projectFrom(row);if(!p||!checkWorkspace(p,p))return null;
   lockedProjects.set(projectId,{workspace:structuredClone(row.workspace),revision:p.revision});
   return p;
  }
  async function authorization(i,now,includeFiles){
   if(!identityOk(i,now))return null;
   const consent=await readConsent(i,now);if(!consent)return null;
   const session=await liveSession(i.ownerId,i.sessionId,Math.min(i.expiresAt,consent.expiresAt),now);
   if(!session)return null;
   const project=await lockProject(i.ownerId,consent.projectId,includeFiles);
   if(!project)return null;
   const auth={consent,session,project:{ownerId:i.ownerId,projectId:consent.projectId,deleted:false},tokenRevoked:false};
   return {authorization:auth,project:includeFiles?project:null};
  }
  const tx=Object.freeze({
   authorizationSnapshot:async i=>(await authorization(i,i.now,false))?.authorization??null,
   readAuthorizedProject:async i=>authorization(i,i.now,true),
   lockAuthorizedProject:async(i,now,scope)=>identityOk(i,now)&&i.scopes.includes(scope)?(await authorization(i,now,true))?.project??null:null,
   countPending:async(ownerId,now)=>{await bind(ownerId);const row=one(await q("select count(*)::integer as count from studio_mcp_private.proposals where owner_id=$1::uuid and state='pending' and expires_at>to_timestamp($2/1000.0)",[ownerId,now]));if(!row||!Number.isSafeInteger(row.count)||row.count<0)throw Error("Quota");return row.count},
   insertProposal:async(p,origin)=>{
    await bind(p.ownerId);if(!lockedProjects.has(p.projectId)||!uuid(origin.grantId)||!uuid(origin.sessionId)||!opaque(origin.clientId))throw Error("Missing project lock");
    await q("insert into studio_mcp_private.proposals(proposal_id,owner_id,project_id,grant_id,session_id,client_id,base_revision,digest,envelope,state,created_at,expires_at) values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6,$7,$8,$9::jsonb,'pending',to_timestamp($10/1000.0),to_timestamp($11/1000.0))",[p.id,p.ownerId,p.projectId,origin.grantId,origin.sessionId,origin.clientId,p.baseRevision,p.digest,JSON.stringify(p),p.createdAt,p.expiresAt]);
   },
   lockProposal:async(id,ownerId,projectId)=>{
    if(!uuid(id)||!uuid(projectId))return null;await bind(ownerId);
    const r=one(await q("select proposal_id,owner_id,project_id,grant_id,session_id,client_id,base_revision,digest,envelope,state from studio_mcp_private.proposals where proposal_id=$1::uuid and owner_id=$2::uuid and project_id=$3::uuid for update",[id,ownerId,projectId]));
    if(!r||r.proposal_id!==id||r.owner_id!==ownerId||r.project_id!==projectId||r.envelope?.id!==id||r.envelope?.ownerId!==ownerId||r.envelope?.projectId!==projectId||r.envelope?.baseRevision!==revision(r.base_revision)||r.envelope?.digest!==r.digest)return null;
    return {proposal:{...r.envelope,state:r.state},origin:{grantId:r.grant_id,sessionId:r.session_id,clientId:r.client_id}};
   },
   lockOwnerSession:async(r,now)=>{const s=await liveSession(r.ownerId,r.sessionId,r.expiresAt,now);return s?{...s,authenticatedAt:r.authenticatedAt}:null},
   lockOwnerProject:(ownerId,id)=>lockProject(ownerId,id,true),
   lockProposalConsent:async(origin,p,now)=>{
    const c=await readConsent({...origin,ownerId:p.ownerId,projectId:p.projectId},now,false);
    return !!c&&c.scopes.includes("studio:project:propose")&&!!await liveSession(c.ownerId,c.sessionId,c.expiresAt,now);
   },
   replaceProjectFiles:async({ownerId,projectId,expectedRevision,nextRevision,files})=>{
    await bind(ownerId);const current=lockedProjects.get(projectId);
    if(!current||current.revision!==expectedRevision||nextRevision!==expectedRevision+1||!checkWorkspace({ownerId,projectId,name:current.workspace.name,revision:nextRevision,files},{ownerId,projectId}))return false;
    const workspace={...current.workspace,files,active:files.some(f=>f.path===current.workspace.active)?current.workspace.active:files[0]?.path??null};
    const r=await q("update public.studio_projects set workspace=$1::jsonb,revision=$2,updated_at=clock_timestamp() where owner_id=$3::uuid and project_id=$4::uuid and revision=$5",[JSON.stringify(workspace),nextRevision,ownerId,projectId,expectedRevision]);return r.rowCount===1;
   },
   decideProposal:async({id,ownerId,projectId,expectedDigest,state,at})=>{
    await bind(ownerId);if(!["approved","rejected"].includes(state)||!uuid(id)||!uuid(projectId)||!lockedProjects.has(projectId)||!/^[0-9a-f]{64}$/.test(expectedDigest))return false;
    const r=await q("update studio_mcp_private.proposals set state=$1,decided_at=to_timestamp($2/1000.0) where proposal_id=$3::uuid and owner_id=$4::uuid and project_id=$5::uuid and digest=$6 and state='pending' and expires_at>clock_timestamp()",[state,at,id,ownerId,projectId,expectedDigest]);return r.rowCount===1;
   },
   audit:async(e)=>{await bind(e.ownerId);if(!["proposal_created","proposal_approved","proposal_rejected"].includes(e.event)||!uuid(e.projectId)||!uuid(e.proposalId)||!revision(e.revision)||!Number.isSafeInteger(e.at)||Object.keys(e).some(k=>!["event","ownerId","projectId","proposalId","revision","at"].includes(k)))throw Error("Audit policy");await q("insert into studio_mcp_private.audit_events(owner_id,project_id,proposal_id,event,revision,occurred_at) values($1::uuid,$2::uuid,$3::uuid,$4,$5,to_timestamp($6/1000.0))",[e.ownerId,e.projectId,e.proposalId,e.event,e.revision,e.at])}
  });
  try{
   await q("begin");begun=true;
   await q("set local role studio_mcp_runtime");
   await q("set local statement_timeout='5s'");await q("set local lock_timeout='2s'");await q("set local idle_in_transaction_session_timeout='10s'");
   const role=one(await q("select current_user as role,session_user as login,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolinherit,pg_has_role(session_user,'studio_mcp_issuer','MEMBER') as other_member,pg_has_role(session_user,'studio_mcp_limiter','MEMBER') as limiter_member from pg_catalog.pg_roles r where r.rolname=session_user"));
   if(!role||role.role!=="studio_mcp_runtime"||role.login!==runtimeLogin||['rolsuper','rolbypassrls','rolcreaterole','rolcreatedb','rolreplication','rolinherit','other_member','limiter_member'].some(k=>role[k]!==false))throw Error("Unsafe database role");
   const result=await fn(tx);await q("commit");begun=false;return result;
  }catch(error){if(begun){try{await q("rollback")}catch{broken=true}}throw error}
  finally{active=false;client.release(broken?new Error("Transaction reset failed"):undefined)}
 }
 return Object.freeze({transaction,authorizationSnapshot:i=>transaction(tx=>tx.authorizationSnapshot(i)),readAuthorizedProject:i=>transaction(tx=>tx.readAuthorizedProject(i))});
}
