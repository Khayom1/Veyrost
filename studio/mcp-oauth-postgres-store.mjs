// Candidate issuer-only SQL adapter. Separate restricted login, never the
// runtime login or the owner/admin credential. No query reads project source.
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const opaque=s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,200}$/.test(s);
const hashOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const one=r=>r.rows.length===1?r.rows[0]:null;
const ms=x=>new Date(x).getTime();
const scopeOk=s=>Array.isArray(s)&&s.length>=1&&s.length<=2&&new Set(s).size===s.length&&s.every(x=>["studio:project:read","studio:project:propose"].includes(x));
const hash=async s=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
export function createOAuthPostgresStore({pool,issuerLogin}={}){
 if(typeof pool?.connect!=="function"||typeof issuerLogin!=="string"||!/^studio_mcp_issuer_[a-z0-9_]{1,32}$/.test(issuerLogin))throw Error("Restricted issuer pool required");
 async function transaction(fn){
  const c=await pool.connect();let begun=false,broken=false,active=true,owner=null,requestHash=null,codeHash=null;const projects=new Set(),grants=new Set();
  const q=(sql,params=[])=>{if(!active)throw Error("Closed transaction");return c.query(sql,params)};
  async function bind(id){
   if(!uuid(id)||owner!==null&&id!==owner)throw Error("Owner boundary");
   if(owner!==null)return;
   await q("select set_config('studio_mcp.owner_id',$1,true)",[id]);
   await q("select pg_advisory_xact_lock(hashtextextended($1,824031))",[id]);owner=id;
  }
  async function session(id,sid,expiry,now){
   if(!uuid(sid)||!Number.isSafeInteger(expiry)||expiry<=now)return null;
   await bind(id);
   const row=one(await q("select session_id,owner_id,aal,anonymous,not_after from studio_mcp_private.live_session($1::uuid,$2::uuid)",[id,sid]));
   if(!row||row.owner_id!==id||row.session_id!==sid||row.aal!=="aal2"||row.anonymous!==false)return null;
   const expiresAt=row.not_after===null?expiry:Math.min(expiry,ms(row.not_after));
   return Number.isSafeInteger(expiresAt)&&expiresAt>now?{ownerId:id,sessionId:sid,aal:"aal2",anonymous:false,revoked:false,expiresAt}:null;
  }
  async function project(id,pid){
   if(!uuid(pid))return null;await bind(id);
   const row=one(await q("select owner_id,project_id from public.studio_projects where owner_id=$1::uuid and project_id=$2::uuid",[id,pid]));
   if(row?.owner_id!==id||row.project_id!==pid)return null;
   projects.add(pid);return {ownerId:id,projectId:pid};
  }
  const tx=Object.freeze({
   insertAuthorizationRequest:async r=>{
    if(!hashOk(r.id)||!Number.isSafeInteger(r.createdAt)||r.expiresAt!==r.createdAt+600000)throw Error("Request shape");
    // Serialize admission, cap the live queue, and prune expired request rows.
    await q("select pg_advisory_xact_lock(824032)");
    await q("delete from studio_mcp_private.authorization_requests where expires_at<=clock_timestamp()");
    const count=one(await q("select count(*)::integer as count from studio_mcp_private.authorization_requests"));
    if(!count||!Number.isSafeInteger(count.count)||count.count<0||count.count>=500)throw Error("Request capacity");
    await q("insert into studio_mcp_private.authorization_requests(request_hash,params,created_at,expires_at) values($1,$2::jsonb,to_timestamp($3/1000.0),to_timestamp($4/1000.0))",[await hash(r.id),JSON.stringify(r.params),r.createdAt,r.expiresAt]);
   },
   lockOwnerSession:async(r,now)=>{const s=await session(r.ownerId,r.sessionId,r.expiresAt,now);return s?{...s,authenticatedAt:r.authenticatedAt}:null},
   lockOwnerProject:project,
   lockAuthorizationRequest:async id=>{
    if(!owner||!hashOk(id)||requestHash!==null)throw Error("Request binding");
    requestHash=await hash(id);
    await q("select pg_advisory_xact_lock(hashtextextended($1,824033))",[requestHash]);
    const r=one(await q("select params,created_at,expires_at,review_owner_id,review_session_id from studio_mcp_private.authorization_requests where request_hash=$1 and expires_at>clock_timestamp()",[requestHash]));
    return r?{id,params:r.params,createdAt:ms(r.created_at),expiresAt:ms(r.expires_at),reviewOwnerId:r.review_owner_id??null,reviewSessionId:r.review_session_id??null}:null;
   },
   bindAuthorizationRequest:async(id,reviewer)=>{
    if(!owner||reviewer.ownerId!==owner||!uuid(reviewer.sessionId)||!requestHash||!hashOk(id)||await hash(id)!==requestHash)return false;
    const r=await q("update studio_mcp_private.authorization_requests set review_owner_id=$2::uuid,review_session_id=$3::uuid where request_hash=$1 and expires_at>clock_timestamp() and ((review_owner_id is null and review_session_id is null) or (review_owner_id=$2::uuid and review_session_id=$3::uuid))",[requestHash,owner,reviewer.sessionId]);return r.rowCount===1;
   },
   listOwnerProjects:async id=>{
    await bind(id);
    const r=await q("select project_id,name,revision from public.studio_projects where owner_id=$1::uuid order by name,project_id limit 10",[id]);
    return r.rows.filter(p=>uuid(p.project_id)&&typeof p.name==="string"&&p.name.length<=60&&Number.isSafeInteger(Number(p.revision))&&Number(p.revision)>0).map(p=>({projectId:p.project_id,name:p.name,revision:Number(p.revision)}));
   },
   consumeAuthorizationRequest:async id=>{
    if(!owner||!requestHash||!hashOk(id)||await hash(id)!==requestHash)return false;
    const r=await q("delete from studio_mcp_private.authorization_requests where request_hash=$1 and expires_at>clock_timestamp()",[requestHash]);return r.rowCount===1;
   },
   insertGrant:async g=>{
    await bind(g.ownerId);
    if(!uuid(g.grantId)||!uuid(g.sessionId)||!projects.has(g.projectId)||!opaque(g.clientId)||!scopeOk(g.scopes)||g.revoked!==false||!Number.isSafeInteger(g.expiresAt)||!requestHash)throw Error("Grant binding");
    const count=one(await q("select count(*)::integer as count from studio_mcp_private.consents where owner_id=$1::uuid and not revoked and expires_at>clock_timestamp()",[owner]));
    if(!count||!Number.isSafeInteger(count.count)||count.count<0||count.count>=10)throw Error("Grant capacity");
    await q("insert into studio_mcp_private.consents(grant_id,owner_id,project_id,session_id,client_id,scopes,expires_at,revoked) values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6::text[],to_timestamp($7/1000.0),false)",[g.grantId,g.ownerId,g.projectId,g.sessionId,g.clientId,g.scopes,g.expiresAt]);grants.add(g.grantId);
   },
   insertCode:async e=>{
    if(!owner||e.ownerId!==owner||!grants.has(e.grantId)||!hashOk(e.codeHash)||!hashOk(e.challenge)||!opaque(e.clientId)||e.resource!=="https://studio.veyrost.com/mcp"||!Number.isSafeInteger(e.expiresAt))throw Error("Code binding");
    await q("insert into studio_mcp_private.authorization_codes(code_hash,grant_id,owner_id,client_id,redirect_uri,resource,challenge,expires_at) values($1,$2::uuid,$3::uuid,$4,$5,$6,$7,to_timestamp($8/1000.0))",[e.codeHash,e.grantId,e.ownerId,e.clientId,e.redirectUri,e.resource,e.challenge,e.expiresAt]);
   },
   lockCode:async h=>{
    if(!hashOk(h)||codeHash!==null||owner!==null)return null;
    codeHash=h;await q("select set_config('studio_mcp.code_hash',$1,true)",[h]);
    const initial=one(await q("select owner_id from studio_mcp_private.authorization_codes where code_hash=$1 and expires_at>clock_timestamp()",[h]));
    if(!initial||!uuid(initial.owner_id))return null;
    await bind(initial.owner_id);await q("select pg_advisory_xact_lock(hashtextextended($1,824034))",[h]);
    const r=one(await q("select code_hash,grant_id,owner_id,client_id,redirect_uri,resource,challenge,expires_at from studio_mcp_private.authorization_codes where code_hash=$1 and owner_id=$2::uuid and expires_at>clock_timestamp()",[h,owner]));
    return r?{codeHash:r.code_hash,grantId:r.grant_id,ownerId:r.owner_id,clientId:r.client_id,redirectUri:r.redirect_uri,resource:r.resource,challenge:r.challenge,expiresAt:ms(r.expires_at)}:null;
   },
   lockExchangeGrant:async(e,now)=>{
    if(!codeHash||e.codeHash!==codeHash||e.ownerId!==owner||!uuid(e.grantId))return null;
    const r=one(await q("select grant_id,owner_id,project_id,session_id,client_id,scopes,expires_at,revoked from studio_mcp_private.consents where grant_id=$1::uuid and owner_id=$2::uuid",[e.grantId,owner]));
    if(!r||r.revoked!==false||r.client_id!==e.clientId||!scopeOk(r.scopes))return null;
    const live=await session(owner,r.session_id,ms(r.expires_at),now);
    if(!live||!await project(owner,r.project_id))return null;
    return {grantId:r.grant_id,ownerId:r.owner_id,projectId:r.project_id,sessionId:r.session_id,clientId:r.client_id,scopes:r.scopes,expiresAt:live.expiresAt,revoked:false};
   },
   consumeCode:async h=>{
    if(!owner||!codeHash||h!==codeHash)return false;
    const r=await q("delete from studio_mcp_private.authorization_codes where code_hash=$1 and owner_id=$2::uuid and expires_at>clock_timestamp()",[h,owner]);return r.rowCount===1;
   },
   listOwnerGrants:async(id)=>{
    await bind(id);
    const r=await q("select grant_id,project_id,client_id,scopes,expires_at,revoked from studio_mcp_private.consents where owner_id=$1::uuid order by expires_at desc limit 100",[id]);
    return r.rows.map(x=>({grantId:x.grant_id,projectId:x.project_id,clientId:x.client_id,scopes:x.scopes,expiresAt:ms(x.expires_at),revoked:x.revoked}));
   },
   revokeOwnerGrant:async(id,gid)=>{
    if(!uuid(gid))return false;await bind(id);
    const r=await q("update studio_mcp_private.consents set revoked=true where owner_id=$1::uuid and grant_id=$2::uuid and not revoked",[id,gid]);return r.rowCount===1;
   }
  });
  try{
   await q("begin");begun=true;
   await q("set local role studio_mcp_issuer");
   await q("set local statement_timeout='5s'");await q("set local lock_timeout='2s'");await q("set local idle_in_transaction_session_timeout='10s'");
   const role=one(await q("select current_user as role,session_user as login,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolinherit,pg_has_role(session_user,'studio_mcp_runtime','MEMBER') as other_member,pg_has_role(session_user,'studio_mcp_limiter','MEMBER') as limiter_member from pg_catalog.pg_roles r where r.rolname=session_user"));
   if(!role||role.role!=="studio_mcp_issuer"||role.login!==issuerLogin||['rolsuper','rolbypassrls','rolcreaterole','rolcreatedb','rolreplication','rolinherit','other_member','limiter_member'].some(k=>role[k]!==false))throw Error("Unsafe issuer role");
   const r=await fn(tx);await q("commit");begun=false;return r;
  }catch(e){if(begun){try{await q("rollback")}catch{broken=true}}throw e}
  finally{active=false;c.release(broken?new Error("Transaction reset failed"):undefined)}
 }
 return Object.freeze({transaction});
}
